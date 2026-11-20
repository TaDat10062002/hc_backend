import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'argon2';
import { Prisma } from '../../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import {
  BulkDeleteUsersDto,
  BulkRestoreUsersDto,
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserPasswordDto,
  UserStatusDto,
} from './dto/user.dto.js';
import { UsersRepository, type UserRow } from './users.repository.js';
import { userDateRange } from './user-date-range.js';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  constructor(
    private readonly repository: UsersRepository,
    private readonly auth: SuperadminAuthService,
    private readonly redis: RedisService,
  ) {}

  private detail(row: UserRow) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      avatar_url: row.avatar_url,
      tenant_id: row.tenant_id,
      role: row.roles?.code ?? null,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async list(userId: string | undefined, query: ListUsersQueryDto) {
    await this.auth.authorize(userId, 'users');
    const page = Number(query.page ?? 1),
      limit = Number(query.limit ?? 10);
    const offset = (page - 1) * limit;
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger(offset)
    )
      throw new BadRequestException('Invalid page or limit.');
    const search = query.search?.trim();
    const where: Prisma.usersWhereInput = {
      status: query.status ?? { not: 'DELETED' },
      ...(query.tenant_id ? { tenant_id: query.tenant_id } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.created_from || query.created_to
        ? { created_at: userDateRange(query.created_from, query.created_to) }
        : {}),
      ...(query.updated_from || query.updated_to
        ? { updated_at: userDateRange(query.updated_from, query.updated_to) }
        : {}),
    };
    const [items, total] = await this.repository.list(page, limit, where);
    const totalPages = Math.ceil(total / limit);
    return {
      items: items.map((row) => this.detail(row)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevious: page > 1,
        hasNext: page < totalPages,
      },
    };
  }

  async findOne(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundException('User not found.');
    return this.detail(row);
  }

  private async save(
    action: () => Promise<UserRow>,
    invalidateIdentity = true,
  ) {
    let row: UserRow;
    try {
      row = await action();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const target = JSON.stringify(error.meta?.target ?? error.meta ?? '');
        throw new ConflictException(
          /tenant_id|users_one_active_admin_per_tenant/.test(target)
            ? 'Tenant already has an ACTIVE ADMIN.'
            : 'User email already exists.',
        );
      }
      if (error instanceof HttpException) throw error;
      // Prisma errors can include the write arguments (including password_hash).
      // Do not pass them to the application's logging exception filter.
      throw new InternalServerErrorException('Unable to save user.');
    }
    if (invalidateIdentity) {
      try {
        await this.redis.client.del(`auth:identity:${row.id}`);
      } catch {
        this.logger.warn(
          'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
        );
      }
    }
    return this.detail(row);
  }

  async create(userId: string | undefined, dto: CreateUserDto) {
    await this.auth.authorize(userId, 'users');
    const passwordHash = await hash(dto.password);
    return this.save(() =>
      this.repository.create({
        name: dto.name,
        email: dto.email,
        tenant_id: dto.tenant_id,
        role: dto.role,
        password_hash: passwordHash,
      }),
    );
  }

  async update(userId: string | undefined, id: string, dto: UpdateUserDto) {
    await this.auth.authorize(userId, 'users');
    if (!Object.values(dto).some((v) => v !== undefined))
      throw new BadRequestException('Update body must not be empty.');
    return this.save(() => this.repository.update(id, dto));
  }
  async setStatus(userId: string | undefined, id: string, dto: UserStatusDto) {
    await this.auth.authorize(userId, 'users');
    return this.save(() => this.repository.setStatus(id, dto.status));
  }
  async delete(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    return this.save(() => this.repository.delete(id));
  }
  async bulkDelete(userId: string | undefined, dto: BulkDeleteUsersDto) {
    await this.auth.authorize(userId, 'users');
    let result: { deletedCount: number };
    try {
      result = await this.repository.bulkDelete(dto.ids);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Unable to delete users.');
    }
    for (const id of dto.ids) {
      try {
        await this.redis.client.del(`auth:identity:${id}`);
      } catch {
        this.logger.warn(
          'Users deleted; identity cache invalidation failed. Cached identity expires within 60 seconds.',
        );
      }
    }
    return result;
  }
  async bulkRestore(userId: string | undefined, dto: BulkRestoreUsersDto) {
    await this.auth.authorize(userId, 'users');
    let result: { restoredCount: number };
    try {
      result = await this.repository.bulkRestore(dto.ids);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Tenant already has an ACTIVE ADMIN.');
      throw new InternalServerErrorException('Unable to restore users.');
    }
    for (const id of dto.ids) {
      try {
        await this.redis.client.del(`auth:identity:${id}`);
      } catch {
        this.logger.warn(
          'Users restored; identity cache invalidation failed. Cached identity expires within 60 seconds.',
        );
      }
    }
    return result;
  }

  async restore(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    return this.save(() => this.repository.restore(id));
  }
  async password(userId: string | undefined, id: string, dto: UserPasswordDto) {
    await this.auth.authorize(userId, 'users');
    const passwordHash = await hash(dto.newPassword);
    await this.save(
      () => this.repository.updatePassword(id, passwordHash),
      false,
    );
    return { success: true };
  }
}
