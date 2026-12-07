import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
import { ListTenantsQueryDto } from './dto/list-tenants-query.dto.js';
import { ListActiveTenantsQueryDto } from './dto/list-active-tenants-query.dto.js';
import { UpdateTenantDto } from './dto/update-tenant.dto.js';
import { UpdateTenantStatusDto } from './dto/update-tenant-status.dto.js';
import { TenantsRepository } from './tenants.repository.js';
import {
  decodeTenantCursor,
  encodeTenantCursor,
} from './utils/tenant-cursor.js';
import { TenantErrorCode, tenantError } from './errors/tenants-errors.js';

const CACHE_VERSION_KEY = 'tenants:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

export interface TenantListResult {
  items: ReturnType<TenantsService['detail']>[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrevious: boolean;
    hasNext: boolean;
  };
}

@Injectable()
export class TenantsService {
  constructor(
    private readonly repository: TenantsRepository,
    private readonly redis: RedisService,
    private readonly auth: SuperadminAuthService,
  ) {}

  async listActive(
    userId: string | undefined,
    query: ListActiveTenantsQueryDto,
  ) {
    await this.authorize(userId);
    const limit = Number(query.limit ?? 100);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
      throw tenantError(TenantErrorCode.INVALID_LIMIT, 'Invalid limit.', 400);
    const cursor =
      query.cursor === undefined ? undefined : decodeTenantCursor(query.cursor);
    const rows = await this.repository.listActive(limit, cursor);
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
      items: items.map((row) => this.detail(row)),
      hasMore,
      nextCursor:
        hasMore && last
          ? encodeTenantCursor(
              last.created_at.toISOString().replace(/Z$/, '000Z'),
              last.id,
            )
          : null,
    };
  }

  private async cacheVersion(): Promise<string> {
    return (await this.redis.client.get(CACHE_VERSION_KEY)) ?? '0';
  }

  private async invalidateCache(): Promise<void> {
    await this.redis.client.incr(CACHE_VERSION_KEY);
  }

  private async authorize(userId?: string) {
    await this.auth.authorize(userId, 'tenants');
  }

  private detail(row: {
    id: string;
    name: string;
    email: string;
    slug: string;
    status: string;
    created_at: Date;
    updated_at: Date;
  }) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      slug: row.slug,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private isPrismaError(error: unknown, code: string) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === code
    );
  }

  async create(userId: string | undefined, dto: CreateTenantDto) {
    await this.authorize(userId);
    try {
      const row = await this.repository.create(dto);
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw tenantError(
          TenantErrorCode.EMAIL_OR_SLUG_ALREADY_EXISTS,
          'Tenant email or slug already exists.',
          409,
        );
      throw error;
    }
  }

  async list(
    userId: string | undefined,
    query: ListTenantsQueryDto,
  ): Promise<TenantListResult> {
    await this.authorize(userId);
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 10);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > Number.MAX_SAFE_INTEGER
    )
      throw tenantError(
        TenantErrorCode.INVALID_PAGINATION,
        'Invalid page or limit.',
        400,
      );
    const search = query.search?.trim();
    const version = await this.cacheVersion();
    const key = `tenants:list:${version}:${JSON.stringify([page, limit, query.status ?? null, search ?? null])}`;
    const cached = await this.redis.client.get(key);

    if (cached) return JSON.parse(cached) as TenantListResult;
    const [items, total] = await this.repository.list(
      page,
      limit,
      query.status,
      search,
    );
    const totalPages = Math.ceil(total / limit);
    const result = {
      items: items.map((item) => this.detail(item)),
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
    await this.authorize(userId);
    const version = await this.cacheVersion();
    const key = `tenants:detail:${version}:${id}`;
    const cached = await this.redis.client.get(key);
    if (cached)
      return JSON.parse(cached) as ReturnType<TenantsService['detail']>;
    const row = await this.repository.findById(id);
    if (!row)
      throw tenantError(TenantErrorCode.NOT_FOUND, 'Tenant not found.', 404);
    const result = this.detail(row);
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async update(userId: string | undefined, id: string, dto: UpdateTenantDto) {
    await this.authorize(userId);
    try {
      const row = await this.repository.update(id, dto);
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw tenantError(
            TenantErrorCode.NOT_FOUND,
            'Tenant not found.',
            404,
          );
        throw tenantError(
          TenantErrorCode.STATUS_NOT_ALLOWED,
          'Tenant status does not allow this operation.',
          409,
        );
      }
      if (this.isPrismaError(error, 'P2002'))
        throw tenantError(
          TenantErrorCode.EMAIL_OR_SLUG_ALREADY_EXISTS,
          'Tenant email or slug already exists.',
          409,
        );
      throw error;
    }
  }

  async updateStatus(
    userId: string | undefined,
    id: string,
    dto: UpdateTenantStatusDto,
  ) {
    await this.authorize(userId);
    try {
      const row = await this.repository.setStatus(
        id,
        { not: 'DELETED' },
        dto.status,
      );
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw tenantError(
            TenantErrorCode.NOT_FOUND,
            'Tenant not found.',
            404,
          );
        throw tenantError(
          TenantErrorCode.STATUS_NOT_ALLOWED,
          'Tenant status does not allow this operation.',
          409,
        );
      }
      throw error;
    }
  }

  async delete(userId: string | undefined, id: string) {
    await this.authorize(userId);
    try {
      const row = await this.repository.setStatus(
        id,
        { not: 'DELETED' },
        'DELETED',
      );
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw tenantError(
            TenantErrorCode.NOT_FOUND,
            'Tenant not found.',
            404,
          );
        throw tenantError(
          TenantErrorCode.STATUS_NOT_ALLOWED,
          'Tenant status does not allow this operation.',
          409,
        );
      }
      throw error;
    }
  }

  async deleteMany(userId: string | undefined, selectedIds: string[]) {
    await this.authorize(userId);
    const result = await this.repository.markDeletedMany(selectedIds);
    if (result.count > 0) await this.invalidateCache();
    return result;
  }

  async restore(userId: string | undefined, id: string) {
    await this.authorize(userId);
    try {
      const row = await this.repository.setStatus(id, 'DELETED', 'INACTIVE');
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw tenantError(
            TenantErrorCode.NOT_FOUND,
            'Tenant not found.',
            404,
          );
        throw tenantError(
          TenantErrorCode.STATUS_NOT_ALLOWED,
          'Tenant status does not allow this operation.',
          409,
        );
      }
      throw error;
    }
  }
}
