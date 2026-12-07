import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { RoleCursor } from './utils/role-cursor.js';

export type Tx = Prisma.TransactionClient;

export const roleSelect = {
  id: true,
  tenant_id: true,
  code: true,
  name: true,
  description: true,
  created_at: true,
  updated_at: true,
} as const;

export type RoleRow = Prisma.rolesGetPayload<{ select: typeof roleSelect }>;
export type TenantPermissionRow = Prisma.rolesGetPayload<{
  select: typeof roleSelect;
}>;
@Injectable()
export class TenantRbacRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(callback: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(callback);
  }

  repeatableReadTransaction<T>(callback: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(callback, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  findActor(actorId: string, db: Tx = this.prisma) {
    return db.users.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        status: true,
        tenant_id: true,
        roles: { select: { code: true, tenant_id: true } },
      },
    });
  }

  findTenantById(tenantId: string) {
    return this.prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
  }

  findTenantPermissions(tenantId: string, db: Tx = this.prisma) {
    return db.tenant_permissions.findMany({
      where: { tenant_id: tenantId },
      orderBy: [{ display_order: 'asc' }, { permission_code: 'asc' }],
    });
  }

  listRolesPage(tenantId: string, search: string, page: number, limit: number) {
    const where: Prisma.rolesWhereInput = {
      tenant_id: tenantId,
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
      this.prisma.roles.findMany({
        where,
        select: roleSelect,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.roles.count({ where }),
    ]);
  }

  listRolesCursor(
    tenantId: string,
    search: string,
    limit: number,
    cursor?: RoleCursor,
  ) {
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    return this.prisma.$queryRaw<(RoleRow & { timestamp: string })[]>(
      Prisma.sql`
      SELECT id, tenant_id, code, name, description, created_at, updated_at,
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS timestamp
      FROM roles WHERE (tenant_id = ${tenantId}::uuid OR (tenant_id IS NULL AND code = 'ADMIN'))
      AND (code ILIKE ${pattern} OR name ILIKE ${pattern})
      ${cursor ? Prisma.sql`AND (created_at, id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)` : Prisma.empty}
      ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`,
    );
  }

  findRole(tx: Tx, tenantId: string, id: string) {
    return tx.roles.findFirst({
      where: { id, tenant_id: tenantId },
      select: roleSelect,
    });
  }

  findRolePermissions(tx: Tx, roleId: string) {
    return tx.role_permissions.findMany({
      where: { role_id: roleId },
      orderBy: { code: 'asc' },
    });
  }

  lockTenantRegistration(tx: Tx, tenantId: string) {
    return tx.$queryRaw`SELECT id FROM tenant_registrations WHERE tenant_id = ${tenantId}::uuid FOR UPDATE`;
  }

  lockTenant(tx: Tx, tenantId: string) {
    return tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  lockRoles(tx: Tx, tenantId: string, roleIds: string[]) {
    return tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM roles WHERE tenant_id = ${tenantId}::uuid AND id IN (${Prisma.join(roleIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
  }

  lockUsers(tx: Tx, userIds: string[]) {
    return tx.$queryRaw(
      Prisma.sql`SELECT id FROM users WHERE id IN (${Prisma.join(userIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
  }

  createRole(
    tx: Tx,
    data: {
      tenantId: string;
      code: string;
      name: string;
      description?: string | null;
    },
  ) {
    return tx.roles.create({
      data: {
        tenant_id: data.tenantId,
        code: data.code,
        name: data.name,
        description: data.description,
      },
    });
  }

  createRolePermissions(tx: Tx, roleId: string, codes: string[]) {
    return tx.role_permissions.createMany({
      data: codes.map((code) => ({ role_id: roleId, code })),
    });
  }

  deleteRolePermissions(tx: Tx, roleId: string) {
    return tx.role_permissions.deleteMany({ where: { role_id: roleId } });
  }

  updateRole(
    tx: Tx,
    id: string,
    data: { code?: string; name?: string; description?: string | null },
  ) {
    return tx.roles.update({
      where: { id },
      data: {
        code: data.code,
        name: data.name,
        description: data.description,
        updated_at: new Date(),
      },
    });
  }

  findUserIdsByRole(tx: Tx, roleId: string) {
    return tx.users.findMany({
      where: { role_id: roleId },
      select: { id: true },
    });
  }

  findUserByRoles(tx: Tx, roleIds: string[]) {
    return tx.users.findFirst({
      where: { role_id: { in: roleIds } },
      select: { id: true },
    });
  }

  deleteRoles(tx: Tx, tenantId: string, ids: string[]) {
    return tx.roles.deleteMany({
      where: { tenant_id: tenantId, id: { in: ids } },
    });
  }

  findUsersWithRole(tx: Tx, userIds: string[]) {
    return tx.users.findMany({
      where: { id: { in: userIds } },
      select: {
        id: true,
        tenant_id: true,
        role_id: true,
        roles: { select: { code: true } },
      },
    });
  }

  setUsersRole(tx: Tx, userIds: string[], roleId: string | null) {
    return tx.users.updateMany({
      where: { id: { in: userIds } },
      data: { role_id: roleId, updated_at: new Date() },
    });
  }
}
