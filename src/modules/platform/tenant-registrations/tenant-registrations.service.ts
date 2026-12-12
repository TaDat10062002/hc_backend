import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { hash } from 'argon2';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { ActivateTenantRegistrationDto } from './dto/activate-tenant-registration.dto.js';
import { CreateTenantRegistrationDto } from './dto/create-tenant-registration.dto.js';
import { ListTenantRegistrationsQueryDto } from './dto/list-tenant-registrations-query.dto.js';
import { UpdateTenantRegistrationDto } from './dto/update-tenant-registration.dto.js';
import { UpgradeTenantRegistrationDto } from './dto/upgrade-tenant-registration.dto.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';
import {
  TenantRegistrationErrorCode,
  tenantRegistrationError,
} from './errors/tenant-registrations-errors.js';

type DetailRow = NonNullable<
  Awaited<ReturnType<TenantRegistrationsRepository['findById']>>
>;

const CACHE_VERSION_KEY = 'tenant-registrations:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

type RegistrationDetail = ReturnType<TenantRegistrationsService['detail']>;
type RegistrationListResult = {
  items: RegistrationDetail[];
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
export class TenantRegistrationsService {
  constructor(
    private readonly repository: TenantRegistrationsRepository,
    private readonly redis: RedisService,
  ) {}

  private detail(row: DetailRow) {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      tenantEmail: row.tenants.email,
      packageId: row.package_id,
      status: row.status,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      package: {
        id: row.packages.id,
        code: row.packages.code,
        name: row.packages.name,
        description: row.packages.description,
        maxUsers: row.packages.max_users,
      },
    };
  }

  private isPrismaError(error: unknown, code: string) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === code
    );
  }

  async changePackage(
    id: string,
    code: 'HC_FREE' | 'HC_PRO',
    dto?: UpgradeTenantRegistrationDto,
  ) {
    let period: { startedAt: Date; endedAt: Date } | undefined;
    if (code === 'HC_PRO') {
      const startedAt = new Date(dto?.started_at ?? '');
      const endedAt = new Date(dto?.ended_at ?? '');
      if (
        !Number.isFinite(startedAt.getTime()) ||
        !Number.isFinite(endedAt.getTime()) ||
        startedAt > endedAt
      )
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.INVALID_DATES,
          'started_at and ended_at are required; started_at must be before or equal to ended_at.',
          400,
        );
      period = { startedAt, endedAt };
    }
    const row = await this.repository.changePackage(id, code, period);
    await this.invalidatePackageChangeCaches();
    // Không truyền expiredBefore nên luôn có dòng trả về.
    return this.detail(row!);
  }

  findExpiredIds() {
    return this.repository.findExpiredProIds(new Date());
  }

  async downgradeExpired(id: string) {
    const row = await this.repository.changePackage(
      id,
      'HC_FREE',
      undefined,
      new Date(),
    );
    if (row) await this.invalidatePackageChangeCaches();
  }

  async markDowngradeFailed(id: string) {
    await this.repository.markDowngradeFailed(id, new Date());
  }

  async create(dto: CreateTenantRegistrationDto) {
    try {
      const row = await this.repository.create(dto.tenantId, dto.packageId);
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.ALREADY_EXISTS,
          'Tenant already has a registration.',
          409,
        );
      if (this.isPrismaError(error, 'P2003'))
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.TENANT_OR_PACKAGE_NOT_FOUND,
          'Tenant or package not found.',
          400,
        );
      throw error;
    }
  }

  async list(
    query: ListTenantRegistrationsQueryDto,
  ): Promise<RegistrationListResult> {
    const page = Number(query.page ?? 1);
    const limit = Number(query.items_per_page ?? 10);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > Number.MAX_SAFE_INTEGER
    )
      throw tenantRegistrationError(
        TenantRegistrationErrorCode.INVALID_PAGINATION,
        'Invalid page or limit.',
        400,
      );
    const search = query.search?.trim();
    const version = await this.cacheVersion();
    const key = `tenant-registrations:list:${version}:${JSON.stringify([page, limit, query.tenantId ?? null, query.status ?? null, search ?? null])}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as RegistrationListResult;
    const [rows, total] = await this.repository.list(
      page,
      limit,
      query.tenantId,
      query.status,
      search,
    );
    const totalPages = Math.ceil(total / limit);
    const result = {
      items: rows.map((row) => this.detail(row)),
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

  async findOne(id: string) {
    const version = await this.cacheVersion();
    const key = `tenant-registrations:detail:${version}:${id}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as RegistrationDetail;
    const row = await this.repository.findById(id);
    if (!row)
      throw tenantRegistrationError(
        TenantRegistrationErrorCode.NOT_FOUND,
        'Tenant registration not found.',
        404,
      );
    const result = this.detail(row);
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async update(id: string, dto: UpdateTenantRegistrationDto) {
    try {
      const row = await this.repository.updatePending(id, dto.packageId);
      await this.invalidateCache();
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2003'))
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.PACKAGE_NOT_FOUND,
          'Package not found.',
          400,
        );
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw tenantRegistrationError(
            TenantRegistrationErrorCode.NOT_FOUND,
            'Tenant registration not found.',
            404,
          );
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.UPDATE_NOT_ALLOWED,
          'Only pending registrations can be updated.',
          409,
        );
      }
      throw error;
    }
  }

  async delete(id: string) {
    const result = await this.repository.deletePending(id);
    if (result.count === 1) {
      await this.invalidateCache();
      return { id };
    }
    if (!(await this.repository.findById(id)))
      throw tenantRegistrationError(
        TenantRegistrationErrorCode.NOT_FOUND,
        'Tenant registration not found.',
        404,
      );
    throw tenantRegistrationError(
      TenantRegistrationErrorCode.DELETE_NOT_ALLOWED,
      'Only pending registrations can be deleted.',
      409,
    );
  }

  async deleteMany(selectedIds: string[]) {
    const result = await this.repository.deletePendingMany(selectedIds);
    if (result.count > 0) await this.invalidateCache();
    return result;
  }

  async activate(id: string, dto: ActivateTenantRegistrationDto) {
    const startedAt = dto.startedAt ? new Date(dto.startedAt) : null;
    const endedAt = dto.endedAt ? new Date(dto.endedAt) : null;
    if (!startedAt || !endedAt) {
      const registration = await this.repository.findById(id);
      if (!registration)
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.NOT_FOUND,
          'Tenant registration not found.',
          404,
        );
      if (registration.packages.code !== 'HC_FREE')
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.PACKAGE_DATES_REQUIRED,
          'startedAt and endedAt are required for this package.',
          400,
        );
    }
    if (
      (startedAt && !Number.isFinite(startedAt.getTime())) ||
      (endedAt && !Number.isFinite(endedAt.getTime())) ||
      (startedAt && endedAt && startedAt > endedAt)
    )
      throw tenantRegistrationError(
        TenantRegistrationErrorCode.INVALID_DATE_RANGE,
        'startedAt must be before or equal to endedAt.',
        400,
      );

    const initialPassword = '123456789';
    try {
      const result = await this.repository.activate(
        id,
        startedAt,
        endedAt,
        await hash(initialPassword),
      );
      if (result.kind === 'missing')
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.NOT_FOUND,
          'Tenant registration not found.',
          404,
        );
      if (result.kind === 'active')
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.ACTIVATION_NOT_ALLOWED,
          'Only pending registrations can be activated.',
          409,
        );
      await this.invalidateCache();
      await this.redis.client.incr('users:cache:version');
      // Kích hoạt tạo snapshot quyền của tenant.
      await this.redis.client.incr('tenant-rbac:cache:version');
      return {
        registration: this.detail(result.registration),
        admin: {
          id: result.admin.id,
          name: result.admin.name,
          email: result.admin.email,
          tenantId: result.admin.tenant_id,
          role: 'ADMIN',
          status: result.admin.status,
          createdAt: result.admin.created_at,
          updatedAt: result.admin.updated_at,
          initialPassword,
        },
        permissions: result.permissions.map((permission) => ({
          code: permission.permission_code,
          name: permission.name,
          description: permission.description,
          groupCode: permission.group_code,
          displayOrder: permission.display_order,
        })),
      };
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.ACTIVATION_CONFLICT,
          'Admin email, ACTIVE tenant ADMIN or tenant permission already exists.',
          409,
        );
      throw error;
    }
  }

  private async cacheVersion(): Promise<string> {
    return (await this.redis.client.get(CACHE_VERSION_KEY)) ?? '0';
  }

  private async invalidatePackageChangeCaches(): Promise<void> {
    await this.invalidateCache();
    // Chuyển gói có thể đổi trạng thái tenant.
    await this.redis.client.incr('tenants:cache:version');
    // Nâng gói có thể đưa user RETAINED về ACTIVE.
    await this.redis.client.incr('users:cache:version');
    // Chuyển gói thay snapshot quyền của tenant.
    await this.redis.client.incr('tenant-rbac:cache:version');
  }

  private async invalidateCache(): Promise<void> {
    await this.redis.client.incr(CACHE_VERSION_KEY);
  }
}
