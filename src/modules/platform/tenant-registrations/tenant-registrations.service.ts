import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { hash } from 'argon2';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import {
  ActivateTenantRegistrationDto,
  CreateTenantRegistrationDto,
  ListTenantRegistrationsQueryDto,
  UpdateTenantRegistrationDto,
  UpgradeTenantRegistrationDto,
} from './dto/tenant-registration.dto.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';

type DetailRow = NonNullable<
  Awaited<ReturnType<TenantRegistrationsRepository['findById']>>
>;

@Injectable()
export class TenantRegistrationsService {
  constructor(
    private readonly repository: TenantRegistrationsRepository,
    private readonly auth: SuperadminAuthService,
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

  private authorize(userId?: string) {
    return this.auth.authorize(userId, 'tenant registrations');
  }

  async changePackage(
    userId: string | undefined,
    id: string,
    code: 'HC_FREE' | 'HC_PRO',
    dto?: UpgradeTenantRegistrationDto,
  ) {
    await this.authorize(userId);
    let period: { startedAt: Date; endedAt: Date } | undefined;
    if (code === 'HC_PRO') {
      const startedAt = new Date(dto?.started_at ?? '');
      const endedAt = new Date(dto?.ended_at ?? '');
      if (!Number.isFinite(startedAt.getTime()) || !Number.isFinite(endedAt.getTime()) || startedAt > endedAt)
        throw new BadRequestException('started_at and ended_at are required; started_at must be before or equal to ended_at.');
      period = { startedAt, endedAt };
    }
    return this.detail(await this.repository.changePackage(id, code, period));
  }

  async create(userId: string | undefined, dto: CreateTenantRegistrationDto) {
    await this.authorize(userId);
    try {
      return this.detail(
        await this.repository.create(dto.tenantId, dto.packageId),
      );
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw new ConflictException('Tenant already has a registration.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException('Tenant or package not found.');
      throw error;
    }
  }

  async list(
    userId: string | undefined,
    query: ListTenantRegistrationsQueryDto,
  ) {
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
    const [rows, total] = await this.repository.list(
      page,
      limit,
      query.tenantId,
      query.status,
      query.search?.trim(),
    );
    const totalPages = Math.ceil(total / limit);
    return {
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
  }

  async findOne(userId: string | undefined, id: string) {
    await this.authorize(userId);
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundException('Tenant registration not found.');
    return this.detail(row);
  }

  async update(
    userId: string | undefined,
    id: string,
    dto: UpdateTenantRegistrationDto,
  ) {
    await this.authorize(userId);
    try {
      return this.detail(
        await this.repository.updatePending(id, dto.packageId),
      );
    } catch (error) {
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException('Package not found.');
      if (this.isPrismaError(error, 'P2025')) {
        if (!(await this.repository.findById(id)))
          throw new NotFoundException('Tenant registration not found.');
        throw new ConflictException(
          'Only pending registrations can be updated.',
        );
      }
      throw error;
    }
  }

  async delete(userId: string | undefined, id: string) {
    await this.authorize(userId);
    const result = await this.repository.deletePending(id);
    if (result.count === 1) return { id };
    if (!(await this.repository.findById(id)))
      throw new NotFoundException('Tenant registration not found.');
    throw new ConflictException('Only pending registrations can be deleted.');
  }

  async deleteMany(userId: string | undefined, selectedIds: string[]) {
    await this.authorize(userId);
    return this.repository.deletePendingMany(selectedIds);
  }

  async activate(
    userId: string | undefined,
    id: string,
    dto: ActivateTenantRegistrationDto,
  ) {
    await this.authorize(userId);
    const startedAt = dto.startedAt ? new Date(dto.startedAt) : null;
    const endedAt = dto.endedAt ? new Date(dto.endedAt) : null;
    if (!startedAt || !endedAt) {
      const registration = await this.repository.findById(id);
      if (!registration)
        throw new NotFoundException('Tenant registration not found.');
      if (registration.packages.code !== 'HC_FREE')
        throw new BadRequestException('startedAt and endedAt are required for this package.');
    }
    if (
      (startedAt && !Number.isFinite(startedAt.getTime())) ||
      (endedAt && !Number.isFinite(endedAt.getTime())) ||
      (startedAt && endedAt && startedAt > endedAt)
    )
      throw new BadRequestException(
        'startedAt must be before or equal to endedAt.',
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
        throw new NotFoundException('Tenant registration not found.');
      if (result.kind === 'active')
        throw new ConflictException(
          'Only pending registrations can be activated.',
        );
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
        throw new ConflictException(
          'Admin email, ACTIVE tenant ADMIN or tenant permission already exists.',
        );
      throw error;
    }
  }
}
