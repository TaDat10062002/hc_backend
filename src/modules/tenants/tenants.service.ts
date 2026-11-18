import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../common/auth/superadmin-auth.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  CreateTenantDto,
  ListTenantsQueryDto,
  UpdateTenantDto,
  UpdateTenantStatusDto,
} from './dto/tenant.dto.js';
import { TenantsRepository } from './tenants.repository.js';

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
    package_id: string | null;
    created_at: Date;
    updated_at: Date;
  }) {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      slug: row.slug,
      status: row.status,
      packageId: row.package_id,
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
        throw new ConflictException('Tenant email or slug already exists.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException('Package not found.');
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
      throw new BadRequestException('Invalid page or limit.');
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
    if (!row) throw new NotFoundException('Tenant not found.');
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
          throw new NotFoundException('Tenant not found.');
        throw new ConflictException(
          'Tenant status does not allow this operation.',
        );
      }
      if (this.isPrismaError(error, 'P2002'))
        throw new ConflictException('Tenant email or slug already exists.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException('Package not found.');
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
          throw new NotFoundException('Tenant not found.');
        throw new ConflictException(
          'Tenant status does not allow this operation.',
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
          throw new NotFoundException('Tenant not found.');
        throw new ConflictException(
          'Tenant status does not allow this operation.',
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
          throw new NotFoundException('Tenant not found.');
        throw new ConflictException(
          'Tenant status does not allow this operation.',
        );
      }
      throw error;
    }
  }
}
