import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../common/auth/superadmin-auth.service.js';
import {
  CreateTenantRegistrationDto,
  ListTenantRegistrationsQueryDto,
  UpdateTenantRegistrationDto,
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
}
