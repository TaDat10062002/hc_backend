import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { Prisma, type package_status } from '../../../generated/prisma/client.js';

const detailInclude = {
  package_permissions: {
    select: { permission_code: true },
    orderBy: { permission_code: 'asc' },
  },
} as const;

@Injectable()
export class PackagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPermissionCodes(codes: string[]) {
    return this.prisma.system_permissions.findMany({
      where: { code: { in: codes } },
      select: { code: true },
    });
  }

  create(data: {
    code: string;
    name: string;
    description?: string | null;
    maxUsers: number;
    permissionCodes: string[];
  }) {
    return this.prisma.$transaction(async (tx) =>
      tx.packages.create({
        data: {
          code: data.code,
          name: data.name,
          description: data.description,
          max_users: data.maxUsers,
          package_permissions: {
            create: data.permissionCodes.map((permission_code) => ({
              permission_code,
            })),
          },
        },
        include: detailInclude,
      }),
    );
  }

  findById(id: string) {
    return this.prisma.packages.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  async list(
    page: number,
    limit: number,
    status?: package_status,
    search?: string,
  ) {
    const where: Prisma.packagesWhereInput = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.packages.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.packages.count({ where }),
    ]);
  }

  updateStatus(id: string, status: package_status) {
    return this.prisma.packages.update({
      where: { id },
      data: { status, updated_at: new Date() },
      include: detailInclude,
    });
  }

  deactivateUnused(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "packages" WHERE "id" = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return { kind: 'missing' } as const;

      const registration = await tx.tenant_registrations.findFirst({
        where: { package_id: id },
        select: { id: true },
      });
      if (registration) return { kind: 'in_use' } as const;

      const item = await tx.packages.update({
        where: { id },
        data: { status: 'INACTIVE', updated_at: new Date() },
        include: detailInclude,
      });
      return { kind: 'updated', item } as const;
    });
  }

  updateInactive(
    id: string,
    data: {
      code: string;
      name: string;
      description?: string | null;
      maxUsers: number;
      permissionCodes: string[];
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // FOR UPDATE conflicts with status updates and registration FK checks.
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "packages" WHERE "id" = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) return { kind: 'missing' } as const;

      const current = await tx.packages.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) return { kind: 'missing' } as const;
      const registration = await tx.tenant_registrations.findFirst({
        where: { package_id: id },
        select: { id: true },
      });
      if (current.status !== 'INACTIVE' || registration)
        return { kind: 'conflict' } as const;

      const updated = await tx.packages.update({
        where: { id },
        data: {
          code: data.code,
          name: data.name,
          description: data.description ?? null,
          max_users: data.maxUsers,
          updated_at: new Date(),
          package_permissions: {
            deleteMany: {},
            create: data.permissionCodes.map((permission_code) => ({
              permission_code,
            })),
          },
        },
        include: detailInclude,
      });
      return { kind: 'updated', package: updated } as const;
    });
  }

  deleteInactive(id: string) {
    return this.prisma.packages.deleteMany({
      where: { id, status: 'INACTIVE', tenant_registrations: { none: {} } },
    });
  }

  deleteInactiveMany(ids: string[]) {
    return this.prisma.packages.deleteMany({
      where: {
        id: { in: ids },
        status: 'INACTIVE',
        tenant_registrations: { none: {} },
      },
    });
  }
}
