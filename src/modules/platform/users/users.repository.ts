import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { UpdateUserDto } from './dto/user.dto.js';

export const userSelect = {
  id: true,
  name: true,
  email: true,
  avatar_url: true,
  tenant_id: true,
  status: true,
  created_at: true,
  updated_at: true,
  roles: { select: { code: true } },
} as const;

export const tenantUserScope: Prisma.usersWhereInput = {
  tenant_id: { not: null },
  OR: [
    { roles: { is: null } },
    { roles: { is: { code: { not: 'SUPERADMIN' } } } },
  ],
};

export type UserRow = Prisma.usersGetPayload<{ select: typeof userSelect }>;
type UserWrite =
  | {
      kind: 'create';
      name: string;
      email: string;
      tenant_id: string;
      role: 'ADMIN' | 'EDITOR';
      password_hash: string;
    }
  | { kind: 'update'; data: UpdateUserDto }
  | { kind: 'status'; status: 'ACTIVE' | 'INACTIVE' }
  | { kind: 'delete' }
  | { kind: 'restore' }
  | { kind: 'password'; password_hash: string };
class StaleTenantLock extends Error {}

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.users.findFirst({
      where: { AND: [tenantUserScope, { id }] },
      select: userSelect,
    });
  }

  list(page: number, limit: number, filter: Prisma.usersWhereInput) {
    const where = { AND: [tenantUserScope, filter] };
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

  async write(operation: UserWrite, id?: string): Promise<UserRow> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const initial = id
            ? await tx.users.findFirst({
                where: { AND: [tenantUserScope, { id }] },
                select: userSelect,
              })
            : null;
          if (operation.kind !== 'create' && !initial)
            throw new NotFoundException('User not found.');
          const targetId =
            operation.kind === 'create'
              ? operation.tenant_id
              : operation.kind === 'update'
                ? (operation.data.tenant_id ?? initial!.tenant_id!)
                : initial!.tenant_id!;
          const tenantIds = [
            ...new Set(
              [initial?.tenant_id, targetId].filter((v): v is string => !!v),
            ),
          ].sort();
          // Chung điểm tuần tự hóa với changePackage/activate; luôn khóa theo cùng thứ tự.
          await tx.$queryRaw(
            Prisma.sql`SELECT "id" FROM "tenant_registrations" WHERE "tenant_id" IN (${Prisma.join(tenantIds.map((v) => Prisma.sql`${v}::uuid`))}) ORDER BY "tenant_id" FOR UPDATE`,
          );
          await tx.$queryRaw(
            Prisma.sql`SELECT "id" FROM "tenants" WHERE "id" IN (${Prisma.join(tenantIds.map((v) => Prisma.sql`${v}::uuid`))}) ORDER BY "id" FOR UPDATE`,
          );
          if (id)
            await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${id}::uuid FOR UPDATE`;
          const current = id
            ? await tx.users.findFirst({
                where: { AND: [tenantUserScope, { id }] },
                select: userSelect,
              })
            : null;
          if (id && !current) throw new NotFoundException('User not found.');
          if (current && current.tenant_id !== initial!.tenant_id)
            throw new StaleTenantLock();

          const restore = operation.kind === 'restore';
          if (
            current &&
            (restore
              ? current.status !== 'DELETED'
              : current.status === 'DELETED')
          )
            throw new ConflictException(
              'User status does not allow this operation.',
            );
          const transfer = !!current && targetId !== current.tenant_id;
          if (transfer && current.roles?.code === 'ADMIN')
            throw new ConflictException('ADMIN cannot change tenant.');
          const admission = operation.kind === 'create' || transfer || restore;
          if (admission) {
            const tenant = await tx.tenants.findUnique({
              where: { id: targetId },
            });
            if (!tenant) throw new NotFoundException('Tenant not found.');
            const registration = await tx.tenant_registrations.findUnique({
              where: { tenant_id: targetId },
            });
            if (tenant.status !== 'ACTIVE' || registration?.status !== 'ACTIVE')
              throw new ConflictException(
                'Tenant and registration must be ACTIVE.',
              );
            await tx.$queryRaw`SELECT "id" FROM "packages" WHERE "id" = ${registration.package_id}::uuid FOR SHARE`;
            const pkg = await tx.packages.findUnique({
              where: { id: registration.package_id },
            });
            if (!pkg) throw new ConflictException('Tenant package is missing.');
            const count = await tx.users.count({
              where: {
                tenant_id: targetId,
                status: { in: ['ACTIVE', 'INACTIVE'] },
              },
            });
            if (count >= pkg.max_users)
              throw new ConflictException('Tenant user limit reached.');
          }

          const roleCode =
            operation.kind === 'create'
              ? operation.role
              : operation.kind === 'update'
                ? (operation.data.role ?? current!.roles?.code)
                : current!.roles?.code;
          const status =
            operation.kind === 'create' || restore
              ? 'ACTIVE'
              : operation.kind === 'delete'
                ? 'DELETED'
                : operation.kind === 'status'
                  ? operation.status
                  : current!.status;
          let roleId: string | undefined;
          if (
            operation.kind === 'create' ||
            (operation.kind === 'update' && operation.data.role !== undefined)
          ) {
            const role = await tx.roles.findUnique({
              where: { code: roleCode! },
            });
            if (!role)
              throw new ConflictException('Requested role is missing.');
            roleId = role.id;
          }
          if (roleCode === 'ADMIN' && status === 'ACTIVE') {
            const existing = await tx.users.findFirst({
              where: {
                tenant_id: targetId,
                status: 'ACTIVE',
                roles: { is: { code: 'ADMIN' } },
                ...(id ? { id: { not: id } } : {}),
              },
              select: { id: true },
            });
            if (existing)
              throw new ConflictException(
                'Tenant already has an ACTIVE ADMIN.',
              );
          }

          if (operation.kind === 'create')
            return tx.users.create({
              data: {
                name: operation.name,
                email: operation.email,
                password_hash: operation.password_hash,
                tenant_id: targetId,
                role_id: roleId!,
                status: 'ACTIVE',
              },
              select: userSelect,
            });
          const data: Prisma.usersUncheckedUpdateInput = {
            updated_at: new Date(),
          };
          if (operation.kind === 'update') {
            const { role: _role, ...fields } = operation.data;
            Object.assign(
              data,
              Object.fromEntries(
                Object.entries(fields).filter(
                  ([, value]) => value !== undefined,
                ),
              ),
              roleId ? { role_id: roleId } : {},
            );
          } else if (operation.kind === 'password')
            data.password_hash = operation.password_hash;
          else data.status = status;
          return tx.users.update({
            where: { id: id! },
            data,
            select: userSelect,
          });
        });
      } catch (error) {
        if (
          error instanceof StaleTenantLock ||
          (error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2034')
        ) {
          if (attempt < 2) continue;
          throw new ConflictException(
            'User changed concurrently. Please retry.',
          );
        }
        throw error;
      }
    }
    throw new ConflictException('User changed concurrently. Please retry.');
  }
}
