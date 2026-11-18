import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../common/auth/superadmin-auth.service.js';
import {
  CreateTenantDto,
  ListTenantsQueryDto,
  UpdateTenantDto,
  UpdateTenantStatusDto,
} from './dto/tenant.dto.js';
import { TenantsRepository } from './tenants.repository.js';

@Injectable()
export class TenantsService {
  constructor(
    private readonly repository: TenantsRepository,
    private readonly auth: SuperadminAuthService,
  ) {}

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
      return this.detail(await this.repository.create(dto));
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw new ConflictException('Tenant email or slug already exists.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException('Package not found.');
      throw error;
    }
  }

  async list(userId: string | undefined, query: ListTenantsQueryDto) {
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
    const [items, total] = await this.repository.list(
      page,
      limit,
      query.status,
      query.search?.trim(),
    );
    const totalPages = Math.ceil(total / limit);
    return {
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
  }

  async findOne(userId: string | undefined, id: string) {
    await this.authorize(userId);
    const row = await this.repository.findById(id);
    if (!row) throw new NotFoundException('Tenant not found.');
    return this.detail(row);
  }

  async update(userId: string | undefined, id: string, dto: UpdateTenantDto) {
    await this.authorize(userId);
    try {
      return this.detail(await this.repository.update(id, dto));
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
      return this.detail(
        await this.repository.setStatus(id, { not: 'DELETED' }, dto.status),
      );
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
      return this.detail(
        await this.repository.setStatus(id, { not: 'DELETED' }, 'DELETED'),
      );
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
    return this.repository.markDeletedMany(selectedIds);
  }

  async restore(userId: string | undefined, id: string) {
    await this.authorize(userId);
    try {
      return this.detail(
        await this.repository.setStatus(id, 'DELETED', 'INACTIVE'),
      );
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
