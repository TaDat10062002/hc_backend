import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type tenant_registration_status,
} from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import {
  TenantRegistrationErrorCode,
  tenantRegistrationError,
} from './errors/tenant-registrations-errors.js';

const detailInclude = {
  tenants: { select: { email: true } },
  packages: {
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      max_users: true,
    },
  },
} as const;

const EXPIRED_BATCH_SIZE = 100;

@Injectable()
export class TenantRegistrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Viết SQL với 'ACTIVE' là hằng số: nếu truyền tham số, Postgres không dùng được
  // partial index tenant_registrations_expiry_idx và sẽ quét toàn bảng.
  async findExpiredProIds(now: Date) {
    const pro = await this.prisma.packages.findUnique({
      where: { code: 'HC_PRO' },
      select: { id: true },
    });
    if (!pro) return [];
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "tenant_registrations"
      WHERE "package_id" = ${pro.id}::uuid
        AND "status" = 'ACTIVE'
        AND "downgrade_failed_at" IS NULL
        AND "ended_at" < ${now}
      ORDER BY "ended_at" ASC
      LIMIT ${EXPIRED_BATCH_SIZE}
    `;
    return rows.map((row) => row.id);
  }

  markDowngradeFailed(id: string, now: Date) {
    return this.prisma.tenant_registrations.updateMany({
      where: {
        id,
        status: 'ACTIVE',
        ended_at: { lt: now },
        packages: { is: { code: 'HC_PRO' } },
      },
      data: { downgrade_failed_at: now },
    });
  }

  // Có expiredBefore (tác vụ tự động): trả null nếu đăng ký không còn quá hạn.
  changePackage(
    id: string,
    code: 'HC_FREE' | 'HC_PRO',
    period?: { startedAt: Date; endedAt: Date },
    expiredBefore?: Date,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "tenant_registrations" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.tenant_registrations.findUnique({
        where: { id },
        include: detailInclude,
      });
      if (
        expiredBefore &&
        !(
          row?.status === 'ACTIVE' &&
          row.packages.code === 'HC_PRO' &&
          row.ended_at &&
          row.ended_at < expiredBefore
        )
      )
        return null;
      if (!row)
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.NOT_FOUND,
          'Tenant registration not found.',
          404,
        );

      if (
        row.status !== 'ACTIVE' ||
        row.packages.code !== (code === 'HC_FREE' ? 'HC_PRO' : 'HC_FREE')
      )
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.PACKAGE_CHANGE_NOT_ALLOWED,
          'Invalid source package or registration status.',
          409,
        );

      const target = await tx.packages.findUnique({
        where: { code },
        include: {
          package_permissions: { include: { system_permissions: true } },
        },
      });
      if (!target)
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.PACKAGE_NOT_FOUND,
          `Package ${code} not found.`,
          404,
        );
      if (code === 'HC_PRO' && !period)
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.UPGRADE_DATES_REQUIRED,
          'started_at and ended_at are required for upgrade.',
          400,
        );
      await tx.tenant_permissions.deleteMany({
        where: { tenant_id: row.tenant_id },
      });
      const permissions = target.package_permissions.map(
        ({ system_permissions: p }) => ({
          tenant_id: row.tenant_id,
          permission_code: p.code,
          name: p.name,
          description: p.description,
          group_code: p.group_code,
          display_order: p.display_order,
        }),
      );
      if (permissions.length)
        await tx.tenant_permissions.createMany({ data: permissions });
      const now = new Date();
      // Cùng thứ tự khóa với các thao tác user: đăng ký trước, tenant sau.
      await tx.$queryRaw`SELECT "id" FROM "tenants" WHERE "id" = ${row.tenant_id}::uuid FOR UPDATE`;
      const userCount = await tx.users.count({
        where: {
          tenant_id: row.tenant_id,
          status: { in: ['ACTIVE', 'INACTIVE', 'RETAINED'] },
        },
      });
      const exceeded = userCount > target.max_users;
      // Chỉ hạ gói mới đặt cờ, chỉ nâng gói mới gỡ cờ.
      if (exceeded === (code === 'HC_FREE')) {
        const changed = await tx.tenants.updateMany({
          where: {
            id: row.tenant_id,
            status: exceeded ? 'ACTIVE' : 'EXCEEDED',
          },
          data: {
            status: exceeded ? 'EXCEEDED' : 'ACTIVE',
            updated_at: now,
          },
        });
        if (!exceeded && changed.count > 0)
          await tx.users.updateMany({
            where: { tenant_id: row.tenant_id, status: 'RETAINED' },
            data: { status: 'ACTIVE', updated_at: now },
          });
      }
      return tx.tenant_registrations.update({
        where: { id },
        data: {
          package_id: target.id,
          started_at: code === 'HC_FREE' ? now : period!.startedAt,
          ended_at: code === 'HC_FREE' ? null : period!.endedAt,
          downgrade_failed_at: null,
          updated_at: now,
        },
        include: detailInclude,
      });
    });
  }

  create(tenantId: string, packageId: string) {
    return this.prisma.tenant_registrations.create({
      data: { tenant_id: tenantId, package_id: packageId },
      include: detailInclude,
    });
  }

  findById(id: string) {
    return this.prisma.tenant_registrations.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  list(
    page: number,
    limit: number,
    tenantId?: string,
    status?: tenant_registration_status,
    search?: string,
  ) {
    const where: Prisma.tenant_registrationsWhereInput = {
      ...(tenantId ? { tenant_id: tenantId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              {
                tenants: {
                  is: { email: { contains: search, mode: 'insensitive' } },
                },
              },
              {
                packages: {
                  is: { code: { contains: search, mode: 'insensitive' } },
                },
              },
              {
                packages: {
                  is: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.tenant_registrations.findMany({
        where,
        include: detailInclude,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.tenant_registrations.count({ where }),
    ]);
  }

  updatePending(id: string, packageId: string) {
    return this.prisma.tenant_registrations.update({
      where: { id, status: 'PENDING' },
      data: { package_id: packageId, updated_at: new Date() },
      include: detailInclude,
    });
  }

  deletePending(id: string) {
    return this.prisma.tenant_registrations.deleteMany({
      where: { id, status: 'PENDING' },
    });
  }

  deletePendingMany(ids: string[]) {
    return this.prisma.tenant_registrations.deleteMany({
      where: { id: { in: ids }, status: 'PENDING' },
    });
  }

  activate(
    id: string,
    startedAt: Date | null,
    endedAt: Date | null,
    passwordHash: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "tenant_registrations" WHERE "id" = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return { kind: 'missing' } as const;

      const registration = await tx.tenant_registrations.findUnique({
        where: { id },
        include: {
          tenants: { select: { name: true, email: true } },
          packages: {
            include: {
              package_permissions: {
                include: { system_permissions: true },
                orderBy: { permission_code: 'asc' },
              },
            },
          },
        },
      });
      if (!registration) return { kind: 'missing' } as const;
      if (registration.status !== 'PENDING') return { kind: 'active' } as const;
      const isFree = registration.packages.code === 'HC_FREE';
      if (!isFree && (!startedAt || !endedAt))
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.PACKAGE_DATES_REQUIRED,
          'startedAt and endedAt are required for this package.',
          400,
        );
      const role = await tx.roles.findFirst({
        where: { code: 'ADMIN', tenant_id: null },
        select: { id: true },
      });

      if (!role) throw new Error('ADMIN role is missing.');

      const admin = await tx.users.create({
        data: {
          email: registration.tenants.email,
          name: registration.tenants.name,
          password_hash: passwordHash,
          tenant_id: registration.tenant_id,
          role_id: role.id,
          status: 'ACTIVE',
        },
        select: {
          id: true,
          name: true,
          email: true,
          tenant_id: true,
          status: true,
          created_at: true,
          updated_at: true,
        },
      });

      const permissions = registration.packages.package_permissions.map(
        ({ system_permissions: permission }) => ({
          tenant_id: registration.tenant_id,
          permission_code: permission.code,
          name: permission.name,
          description: permission.description,
          group_code: permission.group_code,
          display_order: permission.display_order,
        }),
      );
      if (permissions.length > 0) {
        await tx.tenant_permissions.createMany({ data: permissions });
      }

      const updated = await tx.tenant_registrations.update({
        where: { id, status: 'PENDING' },
        data: {
          status: 'ACTIVE',
          started_at: isFree ? null : startedAt,
          ended_at: isFree ? null : endedAt,
          updated_at: new Date(),
        },
        include: detailInclude,
      });
      return {
        kind: 'activated',
        registration: updated,
        admin,
        permissions,
      } as const;
    });
  }
}
