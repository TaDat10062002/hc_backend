import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import { UserErrorCode, userError } from './errors/users-errors.js';
import type { UserScope } from './utils/user-scope.js';

export const userSelect = {
  id: true,
  name: true,
  email: true,
  avatar_url: true,
  tenant_id: true,
  status: true,
  created_at: true,
  updated_at: true,
  role_id: true,
  roles: { select: { code: true } },
  tenants: { select: { status: true } },
} as const;

export const tenantUserScope: Prisma.usersWhereInput = {
  tenant_id: { not: null },
  OR: [
    { roles: { is: null } },
    { roles: { is: { code: { not: 'SUPERADMIN' } } } },
  ],
};

const notAdmin: Prisma.usersWhereInput = {
  OR: [{ roles: { is: null } }, { roles: { is: { code: { not: 'ADMIN' } } } }],
};

// A tenant caller is pinned to its tenant and cannot reach other ADMIN
// accounts. Its own account stays reachable so checkNotSelf can answer 409.
export function scopeWhere(scope: UserScope): Prisma.usersWhereInput {
  return scope === 'platform'
    ? tenantUserScope
    : {
        AND: [
          tenantUserScope,
          { tenant_id: scope.tenantId },
          { OR: [notAdmin, { id: scope.actorId }] },
        ],
      };
}

// Tenant reads leave out every ADMIN account, the caller's included.
function readWhere(scope: UserScope): Prisma.usersWhereInput {
  return scope === 'platform'
    ? scopeWhere(scope)
    : { AND: [scopeWhere(scope), notAdmin] };
}

export type UserRow = Prisma.usersGetPayload<{ select: typeof userSelect }>;
type CreateUserData = {
  name: string;
  email: string;
  tenant_id: string;
  role_id: string;
  password_hash: string;
};
type Transaction = Prisma.TransactionClient;
class StaleTenantLock extends Error {}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(scope: UserScope, id: string) {
    return this.prisma.users.findFirst({
      where: { AND: [readWhere(scope), { id }] },
      select: userSelect,
    });
  }

  list(
    scope: UserScope,
    page: number,
    limit: number,
    filter: Prisma.usersWhereInput,
  ) {
    const where = { AND: [readWhere(scope), filter] };
    return this.prisma.$transaction([
      this.prisma.users.findMany({
        where,
        select: userSelect,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.users.count({ where }),
    ]);
  }

  create(scope: UserScope, data: CreateUserData): Promise<UserRow> {
    const tenantId = scope === 'platform' ? data.tenant_id : scope.tenantId;
    return this.transaction(async (tx) => {
      await this.lockTenants(tx, [tenantId]);
      await this.checkAdmission(tx, tenantId);
      const role = await this.findAssignableRole(tx, tenantId, data.role_id);
      if (scope !== 'platform' && role.code === 'ADMIN')
        throw userError(
          UserErrorCode.ADMIN_ROLE_NOT_ALLOWED,
          'ADMIN cannot create another ADMIN.',
          400,
        );
      await this.checkActiveAdmin(tx, tenantId, role.code, 'ACTIVE');
      return tx.users.create({
        data: {
          name: data.name,
          email: data.email,
          password_hash: data.password_hash,
          tenant_id: tenantId,
          role_id: role.id,
          status: 'ACTIVE',
        },
        select: userSelect,
      });
    });
  }

  update(scope: UserScope, id: string, data: UpdateUserDto): Promise<UserRow> {
    return this.transaction(async (tx) => {
      const current = await this.lockUser(tx, scope, id);
      this.checkNotSelf(scope, [id]);
      // ADMIN đã xóa vẫn được đổi sang quyền khác, nhưng không được đổi tên.
      const deletedAdminRoleChange =
        current.status === 'DELETED' &&
        current.roles?.code === 'ADMIN' &&
        data.role_id !== undefined &&
        data.name === undefined &&
        data.email === undefined;
      if (!deletedAdminRoleChange) this.checkStatus(current, false);
      if (data.email !== undefined && data.email !== current.email) {
        // DELETED users do not hold their email.
        const taken = await tx.users.findFirst({
          where: {
            email: data.email,
            status: { not: 'DELETED' },
            id: { not: id },
          },
          select: { id: true },
        });
        if (taken)
          throw userError(
            UserErrorCode.EMAIL_ALREADY_EXISTS,
            'User email already exists.',
            409,
          );
      }
      const role =
        data.role_id !== undefined
          ? await this.findAssignableRole(tx, current.tenant_id!, data.role_id)
          : undefined;
      if (scope !== 'platform' && role?.code === 'ADMIN')
        throw userError(
          UserErrorCode.ADMIN_ROLE_NOT_ALLOWED,
          'ADMIN cannot assign the ADMIN role.',
          400,
        );
      await this.checkActiveAdmin(
        tx,
        current.tenant_id!,
        role ? role.code : current.roles?.code,
        current.status,
        id,
      );
      return tx.users.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.email !== undefined ? { email: data.email } : {}),
          ...(role ? { role_id: role.id } : {}),
          updated_at: new Date(),
        },
        select: userSelect,
      });
    });
  }

  setStatus(
    scope: UserScope,
    id: string,
    status: 'ACTIVE' | 'INACTIVE',
  ): Promise<UserRow> {
    return this.transaction(async (tx) => {
      const current = await this.lockUser(tx, scope, id);
      if (status === 'INACTIVE') this.checkNotSelf(scope, [id]);
      this.checkStatus(current, false);
      await this.checkActiveAdmin(
        tx,
        current.tenant_id!,
        current.roles?.code,
        status,
        id,
      );
      return tx.users.update({
        where: { id },
        data: { status, updated_at: new Date() },
        select: userSelect,
      });
    });
  }

  delete(scope: UserScope, id: string): Promise<UserRow> {
    return this.transaction(async (tx) => {
      const current = await this.lockUser(tx, scope, id);
      this.checkNotSelf(scope, [id]);
      this.checkStatus(current, false);
      return tx.users.update({
        where: { id },
        data: { status: 'DELETED', updated_at: new Date() },
        select: userSelect,
      });
    });
  }

  restore(scope: UserScope, id: string): Promise<UserRow> {
    return this.transaction(async (tx) => {
      const current = await this.lockUser(tx, scope, id);
      this.checkStatus(current, true);
      await this.checkAdmission(tx, current.tenant_id!);
      await this.checkActiveAdmin(
        tx,
        current.tenant_id!,
        current.roles?.code,
        'ACTIVE',
        id,
      );
      return tx.users.update({
        where: { id },
        data: { status: 'ACTIVE', updated_at: new Date() },
        select: userSelect,
      });
    });
  }

  bulkDelete(scope: UserScope, ids: string[]) {
    return this.transaction(async (tx) => {
      const current = await this.lockBulkUsers(tx, scope, ids);
      this.checkNotSelf(scope, ids);
      const where = { AND: [scopeWhere(scope), { id: { in: ids } }] };
      for (const row of current) this.checkStatus(row, false);
      const result = await tx.users.updateMany({
        where,
        data: { status: 'DELETED', updated_at: new Date() },
      });
      if (result.count !== ids.length) throw new StaleTenantLock();
      return { deletedCount: result.count };
    });
  }

  bulkRestore(scope: UserScope, ids: string[]) {
    return this.transaction(async (tx) => {
      const current = await this.lockBulkUsers(tx, scope, ids);
      for (const row of current) this.checkStatus(row, true);
      // Each write is visible to the next check in this transaction, so users
      // in the same batch compete for capacity and the ACTIVE ADMIN slot too.
      for (const row of current) {
        await this.checkAdmission(tx, row.tenant_id!);
        await this.checkActiveAdmin(
          tx,
          row.tenant_id!,
          row.roles?.code,
          'ACTIVE',
          row.id,
        );
        await tx.users.update({
          where: { id: row.id },
          data: { status: 'ACTIVE', updated_at: new Date() },
          select: userSelect,
        });
      }
      return { restoredCount: current.length };
    });
  }

  // Thay toàn bộ lựa chọn; ADMIN luôn chiếm một chỗ và giữ ACTIVE.
  retain(scope: Exclude<UserScope, 'platform'>, userIds: string[]) {
    const { tenantId, actorId } = scope;
    const ids = [...new Set(userIds)].filter(
      (id) => id !== actorId.toLowerCase(),
    );
    return this.transaction(async (tx) => {
      await this.lockTenants(tx, [tenantId]);
      const tenant = await tx.tenants.findUnique({ where: { id: tenantId } });
      if (tenant?.status !== 'EXCEEDED')
        throw userError(
          UserErrorCode.TENANT_NOT_EXCEEDED,
          'Tenant is not over its user limit.',
          409,
        );
      const selected = await tx.users.findMany({
        where: { AND: [scopeWhere(scope), { id: { in: ids } }] },
        select: userSelect,
      });
      if (selected.length !== ids.length)
        throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
      if (
        selected.some((u) => u.status !== 'ACTIVE' && u.status !== 'RETAINED')
      )
        throw userError(
          UserErrorCode.STATUS_NOT_ALLOWED,
          'User status does not allow this operation.',
          409,
        );
      const registration = await tx.tenant_registrations.findUnique({
        where: { tenant_id: tenantId },
        include: { packages: { select: { max_users: true } } },
      });
      if (!registration)
        throw userError(
          UserErrorCode.TENANT_PACKAGE_MISSING,
          'Tenant package is missing.',
          409,
        );
      if (ids.length + 1 > registration.packages.max_users)
        throw userError(
          UserErrorCode.RETAINED_LIMIT_EXCEEDED,
          'Selected users exceed the package limit.',
          409,
        );
      const now = new Date();
      await tx.users.updateMany({
        where: { tenant_id: tenantId, status: 'RETAINED', id: { notIn: ids } },
        data: { status: 'ACTIVE', updated_at: now },
      });
      await tx.users.updateMany({
        where: { tenant_id: tenantId, status: 'ACTIVE', id: { in: ids } },
        data: { status: 'RETAINED', updated_at: now },
      });
      return { retainedCount: ids.length };
    });
  }

  private async lockBulkUsers(
    tx: Transaction,
    scope: UserScope,
    ids: string[],
  ) {
    const where = { AND: [scopeWhere(scope), { id: { in: ids } }] };
    const initial = await tx.users.findMany({ where, select: userSelect });
    if (initial.length !== ids.length)
      throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
    const tenantIds = [...new Set(initial.map((row) => row.tenant_id!))].sort();
    await this.lockTenants(tx, tenantIds);
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "users" WHERE "id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY "id" FOR UPDATE`,
    );
    const current = await tx.users.findMany({ where, select: userSelect });
    if (current.length !== ids.length)
      throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
    const initialTenants = new Map(
      initial.map((row) => [row.id, row.tenant_id]),
    );
    if (current.some((row) => row.tenant_id !== initialTenants.get(row.id)))
      throw new StaleTenantLock();
    return current;
  }

  updatePassword(
    scope: UserScope,
    id: string,
    passwordHash: string,
  ): Promise<UserRow> {
    return this.transaction(async (tx) => {
      const current = await this.lockUser(tx, scope, id);
      this.checkNotSelf(scope, [id]);
      this.checkStatus(current, false);
      await this.checkActiveAdmin(
        tx,
        current.tenant_id!,
        current.roles?.code,
        current.status,
        id,
      );
      return tx.users.update({
        where: { id },
        data: { password_hash: passwordHash, updated_at: new Date() },
        select: userSelect,
      });
    });
  }

  private async lockTenants(tx: Transaction, tenantIds: string[]) {
    // Chung điểm tuần tự hóa với changePackage/activate; luôn khóa theo cùng thứ tự.
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "tenant_registrations" WHERE "tenant_id" IN (${Prisma.join(tenantIds.map((v) => Prisma.sql`${v}::uuid`))}) ORDER BY "tenant_id" FOR UPDATE`,
    );
    await tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "tenants" WHERE "id" IN (${Prisma.join(tenantIds.map((v) => Prisma.sql`${v}::uuid`))}) ORDER BY "id" FOR UPDATE`,
    );
  }

  private async lockUser(
    tx: Transaction,
    scope: UserScope,
    id: string,
    targetId?: string,
  ): Promise<UserRow> {
    const initial = await tx.users.findFirst({
      where: { AND: [scopeWhere(scope), { id }] },
      select: userSelect,
    });
    if (!initial)
      throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
    const tenantIds = [
      ...new Set([initial.tenant_id!, targetId ?? initial.tenant_id!]),
    ].sort();
    await this.lockTenants(tx, tenantIds);
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const current = await tx.users.findFirst({
      where: { AND: [scopeWhere(scope), { id }] },
      select: userSelect,
    });
    if (!current)
      throw userError(UserErrorCode.NOT_FOUND, 'User not found.', 404);
    if (current.tenant_id !== initial.tenant_id) throw new StaleTenantLock();
    return current;
  }

  // A tenant admin may not lock, delete or reset the password of itself.
  private checkNotSelf(scope: UserScope, ids: string[]) {
    if (
      scope !== 'platform' &&
      ids.some((id) => id.toLowerCase() === scope.actorId.toLowerCase())
    )
      throw userError(
        UserErrorCode.SELF_ACTION_NOT_ALLOWED,
        'You cannot perform this action on your own account.',
        409,
      );
  }

  private checkStatus(user: UserRow, restore: boolean) {
    if (restore ? user.status !== 'DELETED' : user.status === 'DELETED')
      throw userError(
        UserErrorCode.STATUS_NOT_ALLOWED,
        'User status does not allow this operation.',
        409,
      );
  }

  private async checkAdmission(tx: Transaction, targetId: string) {
    const tenant = await tx.tenants.findUnique({
      where: { id: targetId },
    });
    if (!tenant)
      throw userError(UserErrorCode.TENANT_NOT_FOUND, 'Tenant not found.', 404);
    const registration = await tx.tenant_registrations.findUnique({
      where: { tenant_id: targetId },
    });
    if (tenant.status !== 'ACTIVE' || registration?.status !== 'ACTIVE')
      throw userError(
        UserErrorCode.TENANT_NOT_ACTIVE,
        'Tenant and registration must be ACTIVE.',
        409,
      );
    await tx.$queryRaw`SELECT "id" FROM "packages" WHERE "id" = ${registration.package_id}::uuid FOR SHARE`;
    const pkg = await tx.packages.findUnique({
      where: { id: registration.package_id },
    });
    if (!pkg)
      throw userError(
        UserErrorCode.TENANT_PACKAGE_MISSING,
        'Tenant package is missing.',
        409,
      );
    const count = await tx.users.count({
      where: {
        tenant_id: targetId,
        status: { in: ['ACTIVE', 'INACTIVE', 'RETAINED'] },
      },
    });
    if (count >= pkg.max_users)
      throw userError(
        UserErrorCode.LIMIT_REACHED,
        'Tenant user limit reached.',
        409,
      );
  }

  private async findAssignableRole(
    tx: Transaction,
    tenantId: string,
    roleId: string,
  ) {
    const role = await tx.roles.findFirst({
      where: {
        id: roleId,
        OR: [{ tenant_id: tenantId }, { tenant_id: null }],
      },
      select: { id: true, code: true },
    });
    if (!role)
      throw userError(UserErrorCode.ROLE_NOT_FOUND, 'Role not found.', 404);
    if (role.code === 'SUPERADMIN')
      throw userError(
        UserErrorCode.SUPERADMIN_NOT_ALLOWED,
        'SUPERADMIN cannot be assigned to a tenant user.',
        400,
      );
    return role;
  }

  private async checkActiveAdmin(
    tx: Transaction,
    tenantId: string,
    role: string | undefined,
    status: string,
    id?: string,
  ) {
    if (role !== 'ADMIN' || status !== 'ACTIVE') return;
    const existing = await tx.users.findFirst({
      where: {
        tenant_id: tenantId,
        status: 'ACTIVE',
        roles: { is: { code: 'ADMIN' } },
        ...(id ? { id: { not: id } } : {}),
      },
      select: { id: true },
    });
    if (existing)
      throw userError(
        UserErrorCode.ACTIVE_ADMIN_ALREADY_EXISTS,
        'Tenant already has an ACTIVE ADMIN.',
        409,
      );
  }

  private async transaction<T>(
    callback: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(callback);
      } catch (error) {
        if (
          error instanceof StaleTenantLock ||
          (error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2034')
        ) {
          if (attempt < 2) continue;
          throw userError(
            UserErrorCode.CONCURRENT_MODIFICATION,
            'User changed concurrently. Please retry.',
            409,
          );
        }
        throw error;
      }
    }
    throw userError(
      UserErrorCode.CONCURRENT_MODIFICATION,
      'User changed concurrently. Please retry.',
      409,
    );
  }
}
