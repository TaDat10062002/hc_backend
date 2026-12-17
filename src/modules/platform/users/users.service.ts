import { AvatarService } from '../../auth/services/avatar.service.js';
import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { hash } from 'argon2';
import { Prisma } from '../../../generated/prisma/client.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { BulkDeleteUsersDto } from './dto/bulk-delete-users.dto.js';
import { BulkRestoreUsersDto } from './dto/bulk-restore-users.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { RetainUsersDto } from './dto/retain-users.dto.js';
import { UserPasswordDto } from './dto/user-password.dto.js';
import { UserStatusDto } from './dto/user-status.dto.js';
import type { UserScope } from './utils/user-scope.js';
import { UsersRepository, type UserRow } from './users.repository.js';
import { UserErrorCode, userError } from './errors/users-errors.js';

const CACHE_VERSION_KEY = 'users:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

// Tenant EXCEEDED: user ACTIVE không phải ADMIN bị tạm khóa.
function statusWhere(
  status: ListUsersQueryDto['status'],
): Prisma.usersWhereInput {
  if (!status) return { status: { not: 'DELETED' } };
  // Dùng AND để không đè lên OR của ô tìm kiếm.
  if (status === 'LOCKED')
    return {
      status: 'ACTIVE',
      AND: [
        { tenants: { is: { status: 'EXCEEDED' } } },
        {
          OR: [
            { roles: { is: null } },
            { roles: { is: { code: { not: 'ADMIN' } } } },
          ],
        },
      ],
    };
  if (status === 'ACTIVE')
    return {
      status: 'ACTIVE',
      AND: [
        {
          OR: [
            { tenants: { is: { status: { not: 'EXCEEDED' } } } },
            { roles: { is: { code: 'ADMIN' } } },
          ],
        },
      ],
    };
  return { status };
}

// User có thể được gán role: chưa giữ role này và không phải ADMIN.
function assignableWhere(roleId: string): Prisma.usersWhereInput {
  return {
    OR: [
      { role_id: null },
      {
        role_id: { not: roleId },
        roles: { is: { code: { notIn: ['ADMIN', 'SUPERADMIN'] } } },
      },
    ],
  };
}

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
    private readonly redis: RedisService,
    private readonly avatars: AvatarService,
  ) {}

  private detail(row: UserRow) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      avatar_url: this.avatars.toUrl(row.avatar_url),
      tenant_id: row.tenant_id,
      role: row.roles?.code ?? null,
      role_id: row.role_id,
      status: row.status,
      tenantStatus: row.tenants?.status ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async list(
    scope: UserScope,
    query: ListUsersQueryDto,
  ): Promise<UserListResult> {
    const page = Number(query.page ?? 1),
      limit = Number(query.items_per_page ?? 10);
    const offset = (page - 1) * limit;
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      !Number.isSafeInteger(offset)
    )
      throw userError(
        UserErrorCode.INVALID_PAGINATION,
        'Invalid page or limit.',
        400,
      );
    const search = query.search?.trim();
    const version = await this.cacheVersion();
    const key = `users:list:${version}:${this.scopeKey(scope)}:${JSON.stringify([page, limit, query.tenant_id ?? null, query.status ?? null, search ?? null, query.role_id ?? null, query.exclude_role_id ?? null])}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as UserListResult;
    const where: Prisma.usersWhereInput = {
      ...statusWhere(query.status),
      ...(query.tenant_id ? { tenant_id: query.tenant_id } : {}),
      ...(query.role_id ? { role_id: query.role_id } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.repository.list(
      scope,
      page,
      limit,
      // Bọc bằng AND để không đè lên OR/AND của tìm kiếm và status.
      query.exclude_role_id
        ? { AND: [where, assignableWhere(query.exclude_role_id)] }
        : where,
    );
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

  async findOne(scope: UserScope, id: string) {
    const version = await this.cacheVersion();
    const key = `users:detail:${version}:${this.scopeKey(scope)}:${id}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as UserDetail;
    const row = await this.repository.findById(scope, id);
    if (!row) throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
    const result = this.detail(row);
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async create(scope: UserScope, dto: CreateUserDto) {
    const passwordHash = await hash(dto.password);
    let row: UserRow;
    try {
      row = await this.repository.create(scope, {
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
        throw this.uniqueConflict(error);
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

  async update(id: string, dto: UpdateUserDto) {
    if (!Object.values(dto).some((v) => v !== undefined))
      throw userError(
        UserErrorCode.EMPTY_UPDATE,
        'Update body must not be empty.',
        400,
      );
    let row: UserRow;
    try {
      row = await this.repository.update(id, dto);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.uniqueConflict(error);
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
  async setStatus(scope: UserScope, id: string, dto: UserStatusDto) {
    let row: UserRow;
    try {
      row = await this.repository.setStatus(scope, id, dto.status);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.uniqueConflict(error);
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
  async delete(scope: UserScope, id: string) {
    let row: UserRow;
    try {
      row = await this.repository.delete(scope, id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.uniqueConflict(error);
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
  async bulkDelete(scope: UserScope, dto: BulkDeleteUsersDto) {
    let result: { deletedCount: number };
    try {
      result = await this.repository.bulkDelete(scope, dto.ids);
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
  async retain(scope: Exclude<UserScope, 'platform'>, dto: RetainUsersDto) {
    let result: { retainedCount: number };
    try {
      result = await this.repository.retain(scope, dto.user_ids);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new InternalServerErrorException('Unable to save users.');
    }
    // Identity caches expire on their own within 60 seconds.
    await this.invalidateCache();
    return result;
  }

  async bulkRestore(scope: UserScope, dto: BulkRestoreUsersDto) {
    let result: { restoredCount: number };
    try {
      result = await this.repository.bulkRestore(scope, dto.ids);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw userError(
          UserErrorCode.ACTIVE_ADMIN_ALREADY_EXISTS,
          'Tenant already has an ACTIVE ADMIN.',
          409,
        );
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

  private uniqueConflict(error: Prisma.PrismaClientKnownRequestError) {
    const target = JSON.stringify(error.meta?.target ?? error.meta ?? '');
    return /tenant_id|users_one_active_admin_per_tenant/.test(target)
      ? userError(
          UserErrorCode.ACTIVE_ADMIN_ALREADY_EXISTS,
          'Tenant already has an ACTIVE ADMIN.',
          409,
        )
      : userError(
          UserErrorCode.EMAIL_ALREADY_EXISTS,
          'User email already exists.',
          409,
        );
  }

  // Cached reads must never cross scopes.
  private scopeKey(scope: UserScope): string {
    return scope === 'platform' ? scope : scope.tenantId;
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

  async restore(scope: UserScope, id: string) {
    let row: UserRow;
    try {
      row = await this.repository.restore(scope, id);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.uniqueConflict(error);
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
  async password(scope: UserScope, id: string, dto: UserPasswordDto) {
    const passwordHash = await hash(dto.newPassword);
    try {
      await this.repository.updatePassword(scope, id, passwordHash);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw this.uniqueConflict(error);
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
