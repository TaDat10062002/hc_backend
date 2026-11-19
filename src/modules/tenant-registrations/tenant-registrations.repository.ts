import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type tenant_registration_status,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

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

@Injectable()
export class TenantRegistrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  reactivate(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "tenant_registrations" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.tenant_registrations.findUnique({ where: { id }, include: detailInclude });
      if (!row) throw new NotFoundException('Tenant registration not found.');
      if (row.status !== 'CANCELLED') throw new ConflictException('Only cancelled registrations can be reactivated.');
      return tx.tenant_registrations.update({
        where: { id },
        data: { status: row.started_at ? 'ACTIVE' : 'PENDING', cancelled_at: null },
        include: detailInclude,
      });
    });
  }

  cancel(id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "tenant_registrations" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.tenant_registrations.findUnique({
        where: { id },
        include: detailInclude,
      });
      if (!row) throw new NotFoundException('Tenant registration not found.');
      if (row.status === 'CANCELLED') return row;
      return tx.tenant_registrations.update({
        where: { id },
        data: { status: 'CANCELLED', cancelled_at: new Date() },
        include: detailInclude,
      });
    });
  }

  changePackage(id: string, code: 'HC_FREE' | 'HC_PRO') {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "tenant_registrations" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const row = await tx.tenant_registrations.findUnique({
        where: { id },
        include: detailInclude,
      });
      if (!row) throw new NotFoundException('Tenant registration not found.');

      if (
        row.status !== 'ACTIVE' ||
        row.packages.code !== (code === 'HC_FREE' ? 'HC_PRO' : 'HC_FREE')
      )
        throw new ConflictException(
          'Invalid source package or registration status.',
        );

      const target = await tx.packages.findUnique({
        where: { code },
        include: {
          package_permissions: { include: { system_permissions: true } },
        },
      });
      if (!target) throw new NotFoundException(`Package ${code} not found.`);
      if (code === 'HC_FREE') {
        const count = await tx.users.count({
          where: {
            tenant_id: row.tenant_id,
            status: { in: ['ACTIVE', 'INACTIVE'] },
          },
        });
        if (count > target.max_users)
          throw new ConflictException(
            `Tenant có ${count} user, vượt giới hạn ${target.max_users} của gói HC_FREE. Hãy xóa bớt user trước khi hạ gói.`,
          );
      }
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
      return tx.tenant_registrations.update({
        where: { id },
        data: { package_id: target.id, updated_at: new Date() },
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

  activate(id: string, startedAt: Date, endedAt: Date, passwordHash: string) {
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
      const role = await tx.roles.findUnique({
        where: { code: 'ADMIN' },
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
          started_at: startedAt,
          ended_at: endedAt,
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
