import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type tenant_status,
} from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { TenantCursor } from './utils/tenant-cursor.js';
import { TenantErrorCode, tenantError } from './errors/tenants-errors.js';

@Injectable()
export class TenantsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listActive(limit: number, cursor?: TenantCursor) {
    return this.prisma.tenants.findMany({
      where: { status: { in: ['ACTIVE', 'EXCEEDED'] } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      // Resolve the timestamp in the database to preserve microsecond precision.
      ...(cursor ? { cursor: { id: cursor.id }, skip: 1 } : {}),
      take: limit + 1,
    });
  }

  create(data: { name: string; email: string; slug: string }) {
    return this.prisma.tenants.create({
      data: {
        name: data.name,
        email: data.email,
        slug: data.slug,
      },
    });
  }

  findById(id: string) {
    return this.prisma.tenants.findUnique({ where: { id } });
  }

  list(page: number, limit: number, status?: tenant_status, search?: string) {
    const where: Prisma.tenantsWhereInput = {
      status: status ?? { not: 'DELETED' },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { slug: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.tenants.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.tenants.count({ where }),
    ]);
  }

  update(
    id: string,
    data: {
      name: string;
      email: string;
      slug: string;
    },
  ) {
    return this.prisma.tenants.update({
      where: { id, status: { not: 'DELETED' } },
      data: {
        name: data.name,
        email: data.email,
        slug: data.slug,
        updated_at: new Date(),
      },
    });
  }

  setStatus(
    id: string,
    current: tenant_status | { not: 'DELETED' },
    status: tenant_status,
  ) {
    return this.prisma.tenants.update({
      where: { id, status: current },
      data: { status, updated_at: new Date() },
    });
  }

  // Bật tenant: còn vượt giới hạn thì thành EXCEEDED, không thì trả RETAINED về ACTIVE.
  activate(id: string) {
    return this.prisma.$transaction(async (tx) => {
      // Cùng thứ tự khóa với các thao tác user: đăng ký trước, tenant sau.
      await tx.$queryRaw`SELECT "id" FROM "tenant_registrations" WHERE "tenant_id" = ${id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "tenants" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const tenant = await tx.tenants.findUnique({ where: { id } });
      if (!tenant)
        throw tenantError(TenantErrorCode.NOT_FOUND, 'Tenant not found.', 404);
      if (tenant.status === 'DELETED')
        throw tenantError(
          TenantErrorCode.STATUS_NOT_ALLOWED,
          'Tenant status does not allow this operation.',
          409,
        );
      if (tenant.status === 'EXCEEDED')
        throw tenantError(
          TenantErrorCode.EXCEEDED_ACTIVATION_NOT_ALLOWED,
          'Tenant over its user limit can only be activated by upgrading.',
          409,
        );
      const registration = await tx.tenant_registrations.findUnique({
        where: { tenant_id: id },
        include: { packages: { select: { max_users: true } } },
      });
      const exceeded =
        !!registration &&
        (await tx.users.count({
          where: {
            tenant_id: id,
            status: { in: ['ACTIVE', 'INACTIVE', 'RETAINED'] },
          },
        })) > registration.packages.max_users;
      const now = new Date();
      if (!exceeded)
        await tx.users.updateMany({
          where: { tenant_id: id, status: 'RETAINED' },
          data: { status: 'ACTIVE', updated_at: now },
        });
      return tx.tenants.update({
        where: { id },
        data: { status: exceeded ? 'EXCEEDED' : 'ACTIVE', updated_at: now },
      });
    });
  }

  markDeletedMany(ids: string[]) {
    return this.prisma.tenants.updateMany({
      where: { id: { in: ids }, status: { not: 'DELETED' } },
      data: { status: 'DELETED', updated_at: new Date() },
    });
  }
}
