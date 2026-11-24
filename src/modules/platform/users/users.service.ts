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
import { BulkDeleteUsersDto } from './dto/bulk-delete-users.dto.js';
import { BulkRestoreUsersDto } from './dto/bulk-restore-users.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserPasswordDto } from './dto/user-password.dto.js';
import { UserStatusDto } from './dto/user-status.dto.js';
import { UsersRepository, type UserRow } from './users.repository.js';

const CACHE_VERSION_KEY = 'users:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

type UserDetail = ReturnType<UsersService['detail']>;
type UserListResult = {
  items: UserDetail[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrevious: boolean;
    hasNext: boolean;
  };
};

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

  async list(
    userId: string | undefined,
    query: ListUsersQueryDto,
  ): Promise<UserListResult> {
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
    const version = await this.cacheVersion();
    const key = `users:list:${version}:${JSON.stringify([page, limit, query.tenant_id ?? null, query.status ?? null, search ?? null])}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as UserListResult;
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
    };
    const [items, total] = await this.repository.list(page, limit, where);
    const totalPages = Math.ceil(total / limit);
    const result = {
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
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async findOne(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    const version = await this.cacheVersion();
    const key = `users:detail:${version}:${id}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as UserDetail;
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundException('User not found.');
    const result = this.detail(row);
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async create(userId: string | undefined, dto: CreateUserDto) {
    await this.auth.authorize(userId, 'users');
    const passwordHash = await hash(dto.password);
    let row: UserRow;
    try {
      row = await this.repository.create({
        name: dto.name,
        email: dto.email,
        tenant_id: dto.tenant_id,
        role_id: dto.role_id,
        password_hash: passwordHash,
      });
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
    try {
      await this.redis.client.del(`auth:identity:${row.id}`);
    } catch {
      this.logger.warn(
        'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
      );
    }
    await this.invalidateCache();
    return this.detail(row);
  }

  async update(userId: string | undefined, id: string, dto: UpdateUserDto) {
    await this.auth.authorize(userId, 'users');
    if (!Object.values(dto).some((v) => v !== undefined))
      throw new BadRequestException('Update body must not be empty.');
    let row: UserRow;
    try {
      row = await this.repository.update(id, dto);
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
    try {
      await this.redis.client.del(`auth:identity:${row.id}`);
    } catch {
      this.logger.warn(
        'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
      );
    }
    await this.invalidateCache();
    return this.detail(row);
  }
  async setStatus(userId: string | undefined, id: string, dto: UserStatusDto) {
    await this.auth.authorize(userId, 'users');
    let row: UserRow;
    try {
      row = await this.repository.setStatus(id, dto.status);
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
    try {
      await this.redis.client.del(`auth:identity:${row.id}`);
    } catch {
      this.logger.warn(
        'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
      );
    }
    await this.invalidateCache();
    return this.detail(row);
  }
  async delete(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    let row: UserRow;
    try {
      row = await this.repository.delete(id);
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
    try {
      await this.redis.client.del(`auth:identity:${row.id}`);
    } catch {
      this.logger.warn(
        'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
      );
    }
    await this.invalidateCache();
    return this.detail(row);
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
    if (result.deletedCount > 0) await this.invalidateCache();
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
    if (result.restoredCount > 0) await this.invalidateCache();
    return result;
  }

  private async cacheVersion(): Promise<string> {
    return (await this.redis.client.get(CACHE_VERSION_KEY)) ?? '0';
  }

  private async invalidateCache(): Promise<void> {
    try {
      await this.redis.client.incr(CACHE_VERSION_KEY);
    } catch {
      this.logger.warn(
        'Users saved; read cache invalidation failed. Cached data expires within one hour.',
      );
    }
  }

  async restore(userId: string | undefined, id: string) {
    await this.auth.authorize(userId, 'users');
    let row: UserRow;
    try {
      row = await this.repository.restore(id);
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
    try {
      await this.redis.client.del(`auth:identity:${row.id}`);
    } catch {
      this.logger.warn(
        'User saved; identity cache invalidation failed. Cached identity expires within 60 seconds.',
      );
    }
    await this.invalidateCache();
    return this.detail(row);
  }
  async password(userId: string | undefined, id: string, dto: UserPasswordDto) {
    await this.auth.authorize(userId, 'users');
    const passwordHash = await hash(dto.newPassword);
    try {
      await this.repository.updatePassword(id, passwordHash);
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
    await this.invalidateCache();
    return { success: true };
  }
}
