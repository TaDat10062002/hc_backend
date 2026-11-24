import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { BulkRoleDto } from './dto/bulk-role.dto.js';
import type { CreateRoleDto } from './dto/create-role.dto.js';
import type { ListRolesDto } from './dto/list-roles.dto.js';
import type { UpdateRoleDto } from './dto/update-role.dto.js';
import { decodeRoleCursor, encodeRoleCursor } from './utils/role-cursor.js';
type Tx = Prisma.TransactionClient;
export interface RbacContext {
  actorId: string;
  resolvedTenantId: string;
  platform: boolean;
}
const roleSelect = {
  id: true,
  tenant_id: true,
  code: true,
  name: true,
  description: true,
  created_at: true,
  updated_at: true,
} as const;
type Role = Prisma.rolesGetPayload<{ select: typeof roleSelect }>;
const serialize = (r: Role) => ({
  id: r.id,
  tenant_id: r.tenant_id,
  code: r.code,
  name: r.name,
  description: r.description,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});
@Injectable()
export class TenantRbacRepository {
  constructor(private readonly prisma: PrismaService) {}
  private async actor(db: Tx, actorId: string | undefined, platform: boolean) {
    if (!actorId) throw new UnauthorizedException('Session is invalid.');
    const user = await db.users.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        status: true,
        tenant_id: true,
        roles: { select: { code: true, tenant_id: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE')
      throw new UnauthorizedException('Session is invalid.');
    if (
      !user.roles ||
      user.roles.tenant_id !== null ||
      user.roles.code !== (platform ? 'SUPERADMIN' : 'ADMIN') ||
      (!platform && !user.tenant_id)
    )
      throw new ForbiddenException('RBAC administrator required.');
    return user;
  }
  async resolve(
    actorId: string | undefined,
    platform: boolean,
    tenantId?: string,
  ): Promise<RbacContext> {
    const actor = await this.actor(this.prisma, actorId, platform);
    const resolvedTenantId = (
      platform ? tenantId! : actor.tenant_id!
    ).toLowerCase();
    if (
      !(await this.prisma.tenants.findUnique({
        where: { id: resolvedTenantId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Tenant not found.');
    return { actorId: actor.id, platform, resolvedTenantId };
  }
  permissions(ctx: RbacContext) {
    return this.snapshot(this.prisma, ctx.resolvedTenantId);
  }
  private async snapshot(tx: Tx, tenantId: string) {
    const rows = await tx.tenant_permissions.findMany({
      where: { tenant_id: tenantId },
      orderBy: [{ display_order: 'asc' }, { permission_code: 'asc' }],
    });
    return rows.map((r) => ({
      code: r.permission_code,
      name: r.name,
      description: r.description,
      groupCode: r.group_code,
      displayOrder: r.display_order,
    }));
  }
  async list(ctx: RbacContext, dto: ListRolesDto) {
    const tenant = ctx.resolvedTenantId,
      search = dto.search ?? '',
      limit = Number(dto.limit ?? 20);
    const cursor = decodeRoleCursor(dto.cursor, tenant, search);
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await this.prisma.$queryRaw<
      (Role & { timestamp: string })[]
    >(Prisma.sql`
      SELECT id, tenant_id, code, name, description, created_at, updated_at,
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS timestamp
      FROM roles WHERE tenant_id = ${tenant}::uuid
      AND (code ILIKE ${pattern} OR name ILIKE ${pattern})
      ${cursor ? Prisma.sql`AND (created_at, id) < (${cursor.timestamp}::timestamptz, ${cursor.id}::uuid)` : Prisma.empty}
      ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`);
    const hasMore = rows.length > limit,
      page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      items: page.map(serialize),
      hasMore,
      nextCursor:
        hasMore && last
          ? encodeRoleCursor({
              v: 1,
              tenantId: tenant,
              search,
              timestamp: last.timestamp,
              id: last.id,
            })
          : null,
    };
  }
  private async role(tx: Tx, tenant: string, id: string) {
    const role = await tx.roles.findFirst({
      where: { id, tenant_id: tenant },
      select: roleSelect,
    });
    if (!role) throw new NotFoundException('Role not found.');
    return role;
  }
  private async detail(tx: Tx, tenant: string, id: string) {
    const role = await this.role(tx, tenant, id);
    const configured = await tx.role_permissions.findMany({
      where: { role_id: id },
      orderBy: { code: 'asc' },
    });
    const allowed = new Set(
      (await this.snapshot(tx, tenant)).map((p) => p.code),
    );
    const permissionCodes = configured.map((p) => p.code);
    return {
      ...serialize(role),
      permissionCodes,
      effectivePermissionCodes: permissionCodes.filter((c) => allowed.has(c)),
    };
  }
  findOne(ctx: RbacContext, id: string) {
    return this.prisma.$transaction(
      (tx) => this.detail(tx, ctx.resolvedTenantId, id),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  private async validatePermissions(tx: Tx, tenant: string, codes: string[]) {
    const allowed = new Set(
      (await this.snapshot(tx, tenant)).map((p) => p.code),
    );
    if (codes.some((c) => !allowed.has(c)))
      throw new BadRequestException(
        'Permission is outside the tenant snapshot.',
      );
  }
  private async write<T>(
    ctx: RbacContext,
    roleIds: string[],
    userIds: string[],
    callback: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const tenant = ctx.resolvedTenantId;
          await tx.$queryRaw`SELECT id FROM tenant_registrations WHERE tenant_id = ${tenant}::uuid FOR UPDATE`;
          const tenants = await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM tenants WHERE id = ${tenant}::uuid FOR UPDATE`;
          if (!tenants.length) throw new NotFoundException('Tenant not found.');
          if (roleIds.length) {
            const found = await tx.$queryRaw<{ id: string }[]>(
              Prisma.sql`SELECT id FROM roles WHERE tenant_id = ${tenant}::uuid AND id IN (${Prisma.join(roleIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
            );
            if (found.length !== roleIds.length)
              throw new NotFoundException('Role not found.');
          }
          const allUsers = [...new Set([ctx.actorId, ...userIds])].sort();
          await tx.$queryRaw(
            Prisma.sql`SELECT id FROM users WHERE id IN (${Prisma.join(allUsers.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
          );
          const actor = await this.actor(tx, ctx.actorId, ctx.platform);
          if (!ctx.platform && actor.tenant_id !== tenant)
            throw new ForbiddenException('Administrator tenant changed.');
          return callback(tx);
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          const dbCode =
            typeof error.meta?.code === 'string' ? error.meta.code : '';
          if (error.code === 'P2034' || ['40001', '40P01'].includes(dbCode)) {
            if (attempt < 2) continue;
            throw new ConflictException('Concurrent change. Please retry.');
          }
          if (error.code === 'P2002')
            throw new ConflictException('Role code already exists.');
          if (error.code === 'P2003' || ['23503', '23001'].includes(dbCode))
            throw new ConflictException('Role is referenced by a user.');
        }
        throw error;
      }
    }
    throw new ConflictException('Concurrent change. Please retry.');
  }
  create(ctx: RbacContext, dto: CreateRoleDto) {
    return this.write(ctx, [], [], async (tx) => {
      await this.validatePermissions(
        tx,
        ctx.resolvedTenantId,
        dto.permissionCodes,
      );
      const role = await tx.roles.create({
        data: {
          tenant_id: ctx.resolvedTenantId,
          code: dto.code,
          name: dto.name,
          description: dto.description,
        },
      });
      if (dto.permissionCodes.length)
        await tx.role_permissions.createMany({
          data: dto.permissionCodes.map((code) => ({ role_id: role.id, code })),
        });
      return this.detail(tx, ctx.resolvedTenantId, role.id);
    });
  }
  update(ctx: RbacContext, id: string, dto: UpdateRoleDto) {
    return this.write(ctx, [id], [], async (tx) => {
      if (!Object.values(dto).some((v) => v !== undefined))
        throw new BadRequestException('At least one field is required.');
      const previous = await this.role(tx, ctx.resolvedTenantId, id);
      if (dto.permissionCodes !== undefined) {
        await this.validatePermissions(
          tx,
          ctx.resolvedTenantId,
          dto.permissionCodes,
        );
        await tx.role_permissions.deleteMany({ where: { role_id: id } });
        if (dto.permissionCodes.length)
          await tx.role_permissions.createMany({
            data: dto.permissionCodes.map((code) => ({ role_id: id, code })),
          });
      }
      await tx.roles.update({
        where: { id },
        data: {
          code: dto.code,
          name: dto.name,
          description: dto.description,
          updated_at: new Date(),
        },
      });
      const affected =
        dto.code !== undefined && previous.code !== dto.code
          ? await tx.users.findMany({
              where: { role_id: id },
              select: { id: true },
            })
          : [];
      return {
        data: await this.detail(tx, ctx.resolvedTenantId, id),
        affected: affected.map((u) => u.id),
        codeChanged: dto.code !== undefined && previous.code !== dto.code,
      };
    });
  }
  deleteMany(ctx: RbacContext, ids: string[]) {
    return this.write(ctx, ids, [], async (tx) => {
      if (
        await tx.users.findFirst({
          where: { role_id: { in: ids } },
          select: { id: true },
        })
      )
        throw new ConflictException('Role is referenced by a user.');
      const result = await tx.roles.deleteMany({
        where: { tenant_id: ctx.resolvedTenantId, id: { in: ids } },
      });
      return { deletedCount: result.count };
    });
  }
  bulk(ctx: RbacContext, dto: BulkRoleDto, unassign: boolean) {
    return this.write(ctx, [dto.role_id], dto.user_ids, async (tx) => {
      const users = await tx.users.findMany({
        where: { id: { in: dto.user_ids } },
        select: {
          id: true,
          tenant_id: true,
          role_id: true,
          roles: { select: { code: true } },
        },
      });
      if (
        users.length !== dto.user_ids.length ||
        users.some(
          (u) =>
            u.tenant_id !== ctx.resolvedTenantId ||
            ['ADMIN', 'SUPERADMIN'].includes(u.roles?.code ?? ''),
        )
      )
        throw new NotFoundException('User not found.');
      if (
        unassign &&
        users.some((u) => u.role_id !== null && u.role_id !== dto.role_id)
      )
        throw new ConflictException('User has a different role.');
      const affected = users
        .filter((u) =>
          unassign ? u.role_id === dto.role_id : u.role_id !== dto.role_id,
        )
        .map((u) => u.id);
      if (affected.length)
        await tx.users.updateMany({
          where: { id: { in: affected } },
          data: {
            role_id: unassign ? null : dto.role_id,
            updated_at: new Date(),
          },
        });
      return {
        data: unassign
          ? { unassignedCount: affected.length }
          : { assignedCount: affected.length },
        affected,
      };
    });
  }
}
