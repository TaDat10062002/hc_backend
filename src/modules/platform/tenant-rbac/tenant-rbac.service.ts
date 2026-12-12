import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import type { BulkRoleDto } from './dto/bulk-role.dto.js';
import type { CreateRoleDto } from './dto/create-role.dto.js';
import type { ListRolesCursorDto } from './dto/list-roles-cursor.dto.js';
import type { ListQueryRolesDto } from './dto/list-roles-query.dto.js';
import type { UpdateRoleDto } from './dto/update-role.dto.js';
import {
  TenantRbacRepository,
  type RoleRow,
  type Tx,
} from './tenant-rbac.repository.js';
import { decodeRoleCursor, encodeRoleCursor } from './utils/role-cursor.js';
import {
  TenantRbacErrorCode,
  tenantRbacError,
} from './errors/tenant-rbac-errors.js';

const MAX_WRITE_ATTEMPTS = 3;
const CACHE_VERSION_KEY = 'tenant-rbac:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

export interface RbacContext {
  actorId: string;
  resolvedTenantId: string;
  platform: boolean;
}

@Injectable()
export class TenantRbacService {
  private readonly logger = new Logger(TenantRbacService.name);

  constructor(
    private readonly repository: TenantRbacRepository,
    private readonly redis: RedisService,
  ) {}

  async resolve(
    actorId: string | undefined,
    platform: boolean,
    tenantId?: string,
  ): Promise<RbacContext> {
    const actor = await this.actor(actorId, platform);
    const resolvedTenantId = (
      platform ? tenantId! : actor.tenant_id!
    ).toLowerCase();
    if (!(await this.repository.findTenantById(resolvedTenantId)))
      throw tenantRbacError(
        TenantRbacErrorCode.TENANT_NOT_FOUND,
        'Tenant not found.',
        404,
      );
    return { actorId: actor.id, platform, resolvedTenantId };
  }

  permissions(ctx: RbacContext) {
    return this.cached(['permissions', ctx.resolvedTenantId], () =>
      this.assignable(ctx.resolvedTenantId),
    );
  }

  async list(ctx: RbacContext, query: ListQueryRolesDto) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.items_per_page ?? 20);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > Number.MAX_SAFE_INTEGER
    )
      throw tenantRbacError(
        TenantRbacErrorCode.INVALID_PAGINATION,
        'Invalid page or limit.',
        400,
      );
    const search = query.search ?? '';
    const tenant = ctx.resolvedTenantId;
    return this.cached(['list', tenant, search, page, limit], async () => {
      const [rows, total] = await this.repository.listRolesPage(
        tenant,
        search,
        page,
        limit,
      );
      const totalPages = Math.ceil(total / limit);
      return {
        items: rows.map((row) => this.serialize(row)),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasPrevious: page > 1,
          hasNext: page < totalPages,
        },
      };
    });
  }

  async listCursor(ctx: RbacContext, dto: ListRolesCursorDto) {
    const tenant = ctx.resolvedTenantId;
    const search = dto.search ?? '';
    const limit = Number(dto.items_per_page ?? 20);
    const cursor = decodeRoleCursor(dto.cursor, tenant, search);
    return this.cached(
      ['cursor', tenant, search, limit, dto.cursor ?? null],
      async () => {
        const rows = await this.repository.listRolesCursor(
          tenant,
          search,
          limit,
          cursor,
        );
        const hasMore = rows.length > limit;
        const items = rows.slice(0, limit);
        const last = items.at(-1);
        return {
          items: items.map((row) => this.serialize(row)),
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
      },
    );
  }

  async findOne(ctx: RbacContext, id: string) {
    return this.cached(['detail', ctx.resolvedTenantId, id], () =>
      this.repository.repeatableReadTransaction((tx) =>
        this.detail(tx, ctx.resolvedTenantId, id),
      ),
    );
  }

  async create(ctx: RbacContext, dto: CreateRoleDto) {
    const result = await this.write(ctx, [], [], async (tx) => {
      await this.validatePermissions(
        tx,
        ctx.resolvedTenantId,
        dto.permissionCodes,
      );
      const role = await this.repository.createRole(tx, {
        tenantId: ctx.resolvedTenantId,
        code: dto.code,
        name: dto.name,
        description: dto.description,
      });
      if (dto.permissionCodes.length)
        await this.repository.createRolePermissions(
          tx,
          role.id,
          dto.permissionCodes,
        );
      return this.detail(tx, ctx.resolvedTenantId, role.id);
    });
    await this.invalidateRoleCache();
    return result;
  }

  async update(ctx: RbacContext, id: string, dto: UpdateRoleDto) {
    const result = await this.write(ctx, [id], [], async (tx) => {
      if (!Object.values(dto).some((v) => v !== undefined))
        throw tenantRbacError(
          TenantRbacErrorCode.EMPTY_UPDATE,
          'At least one field is required.',
          400,
        );
      const previous = await this.role(tx, ctx.resolvedTenantId, id);
      if (dto.permissionCodes !== undefined) {
        await this.validatePermissions(
          tx,
          ctx.resolvedTenantId,
          dto.permissionCodes,
        );
        await this.repository.deleteRolePermissions(tx, id);
        if (dto.permissionCodes.length)
          await this.repository.createRolePermissions(
            tx,
            id,
            dto.permissionCodes,
          );
      }
      await this.repository.updateRole(tx, id, {
        code: dto.code,
        name: dto.name,
        description: dto.description,
      });
      const codeChanged = dto.code !== undefined && previous.code !== dto.code;
      // Đổi mã role hoặc quyền đều làm cache danh tính của user bị cũ.
      const identityChanged = codeChanged || dto.permissionCodes !== undefined;
      const affected = identityChanged
        ? await this.repository.findUserIdsByRole(tx, id)
        : [];
      return {
        data: await this.detail(tx, ctx.resolvedTenantId, id),
        affected: affected.map((u) => u.id),
        identityChanged,
      };
    });
    await this.invalidateRoleCache();
    if (result.identityChanged) await this.invalidate(result.affected);
    return result.data;
  }

  async deleteMany(ctx: RbacContext, ids: string[]) {
    const result = await this.write(ctx, ids, [], async (tx) => {
      if (await this.repository.findUserByRoles(tx, ids))
        throw tenantRbacError(
          TenantRbacErrorCode.ROLE_IN_USE,
          'Role is referenced by a user.',
          409,
        );
      const result = await this.repository.deleteRoles(
        tx,
        ctx.resolvedTenantId,
        ids,
      );
      return { deletedCount: result.count };
    });
    await this.invalidateRoleCache();
    return result;
  }

  async bulk(ctx: RbacContext, dto: BulkRoleDto, unassign: boolean) {
    const result = await this.write(
      ctx,
      [dto.role_id],
      dto.user_ids,
      async (tx) => {
        const users = await this.repository.findUsersWithRole(tx, dto.user_ids);

        if (
          users.length !== dto.user_ids.length ||
          users.some(
            (u) =>
              u.tenant_id !== ctx.resolvedTenantId ||
              ['ADMIN', 'SUPERADMIN'].includes(u.roles?.code ?? ''),
          )
        )
          throw tenantRbacError(
            TenantRbacErrorCode.USER_NOT_FOUND,
            'User not found.',
            404,
          );
        if (
          unassign &&
          users.some((u) => u.role_id !== null && u.role_id !== dto.role_id)
        )
          throw tenantRbacError(
            TenantRbacErrorCode.USER_HAS_DIFFERENT_ROLE,
            'User has a different role.',
            409,
          );
        const affected = users
          .filter((u) =>
            unassign ? u.role_id === dto.role_id : u.role_id !== dto.role_id,
          )
          .map((u) => u.id);

        if (affected.length)
          await this.repository.setUsersRole(
            tx,
            affected,
            unassign ? null : dto.role_id,
          );
        return {
          data: unassign
            ? { unassignedCount: affected.length }
            : { assignedCount: affected.length },
          affected,
        };
      },
    );
    await this.invalidate(dto.user_ids);
    return result.data;
  }

  // Redis lỗi thì đọc thẳng database. Version được lấy trước khi đọc database
  // để dữ liệu cũ không bị lưu vào version mới.
  private async cached<T>(
    parts: unknown[],
    load: () => Promise<T>,
  ): Promise<T> {
    let key: string | undefined;
    try {
      const version = (await this.redis.client.get(CACHE_VERSION_KEY)) ?? '0';
      key = `tenant-rbac:${version}:${JSON.stringify(parts)}`;
      const value = await this.redis.client.get(key);
      if (value) return JSON.parse(value) as T;
    } catch {
      this.logger.warn('Unable to read the RBAC cache.');
    }
    const result = await load();
    if (key) {
      try {
        await this.redis.client.set(key, JSON.stringify(result), {
          EX: CACHE_TTL_SECONDS,
        });
      } catch {
        this.logger.warn('Unable to write the RBAC cache.');
      }
    }
    return result;
  }

  private async invalidateRoleCache() {
    try {
      await this.redis.client.incr(CACHE_VERSION_KEY);
    } catch {
      this.logger.warn('Unable to invalidate the RBAC cache after commit.');
    }
  }

  private serialize(row: RoleRow) {
    return {
      id: row.id,
      tenant_id: row.tenant_id,
      code: row.code,
      name: row.name,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private async actor(actorId: string | undefined, platform: boolean, db?: Tx) {
    if (!actorId) throw new UnauthorizedException('Session is invalid.');
    const user = await this.repository.findActor(actorId, db);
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

  private async snapshot(
    tenantId: string,
    db?: Tx,
  ): Promise<{
    items: {
      code: string;
      name: string;
      description: string;
      groupCode: string;
      displayOrder: number;
    }[];
    totalPermissions: number;
  }> {
    const rows = await this.repository.findTenantPermissions(tenantId, db);

    return {
      items: rows.map((r) => ({
        code: r.permission_code,
        name: r.name,
        description: r.description,
        groupCode: r.group_code,
        displayOrder: r.display_order,
      })),
      totalPermissions: rows.length,
    };
  }

  // Tenant roles can never be given user or role permissions.
  private isAssignable(groupCode: string) {
    return !['user', 'role'].includes(groupCode);
  }

  private async assignable(tenantId: string) {
    const items = (await this.snapshot(tenantId)).items.filter((p) =>
      this.isAssignable(p.groupCode),
    );
    return { items, totalPermissions: items.length };
  }

  private async role(tx: Tx, tenantId: string, id: string) {
    const role = await this.repository.findRole(tx, tenantId, id);
    if (!role)
      throw tenantRbacError(
        TenantRbacErrorCode.ROLE_NOT_FOUND,
        'Role not found.',
        404,
      );
    return role;
  }

  private async detail(tx: Tx, tenantId: string, id: string) {
    // mục đích trả về quyền tenant_permissions giao với quyền role_permissions
    const role = await this.role(tx, tenantId, id);
    const rolePermissions = await this.repository.findRolePermissions(tx, id);
    const tenantPermissions = (await this.snapshot(tenantId, tx)).items;
    //quyền tenant
    const allowed = new Set(tenantPermissions.map((p) => p.code));

    // quyền theo role hiện có
    const permissionCodes = rolePermissions.map((p) => p.code);
    return {
      ...this.serialize(role),
      permissionCodes,
      effectivePermissionCodes: permissionCodes.filter((c) => allowed.has(c)),
    };
  }

  private async validatePermissions(tx: Tx, tenantId: string, codes: string[]) {
    const tenantPermissions = (await this.snapshot(tenantId, tx)).items;
    if (
      tenantPermissions.some(
        (p) => codes.includes(p.code) && !this.isAssignable(p.groupCode),
      )
    )
      throw tenantRbacError(
        TenantRbacErrorCode.PERMISSION_NOT_ASSIGNABLE,
        'User and role permissions cannot be assigned.',
        400,
      );
    const allowed = new Set(tenantPermissions.map((p) => p.code));
    if (codes.some((c) => !allowed.has(c)))
      throw tenantRbacError(
        TenantRbacErrorCode.PERMISSION_OUTSIDE_SNAPSHOT,
        'Permission is outside the tenant snapshot.',
        400,
      );
  }

  private async write<T>(
    ctx: RbacContext,
    roleIds: string[],
    userIds: string[],
    callback: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
      try {
        return await this.repository.transaction(async (tx) => {
          const tenant = ctx.resolvedTenantId;
          await this.repository.lockTenantRegistration(tx, tenant);
          const tenants = await this.repository.lockTenant(tx, tenant);
          if (!tenants.length)
            throw tenantRbacError(
              TenantRbacErrorCode.TENANT_NOT_FOUND,
              'Tenant not found.',
              404,
            );
          if (roleIds.length) {
            const found = await this.repository.lockRoles(tx, tenant, roleIds);
            if (found.length !== roleIds.length)
              throw tenantRbacError(
                TenantRbacErrorCode.ROLE_NOT_FOUND,
                'Role not found.',
                404,
              );
          }
          const allUsers = [...new Set([ctx.actorId, ...userIds])].sort();
          await this.repository.lockUsers(tx, allUsers);
          const actor = await this.actor(ctx.actorId, ctx.platform, tx);
          if (!ctx.platform && actor.tenant_id !== tenant)
            throw new ForbiddenException('Administrator tenant changed.');
          return callback(tx);
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
          const dbCode =
            typeof error.meta?.code === 'string' ? error.meta.code : '';
          if (error.code === 'P2034' || ['40001', '40P01'].includes(dbCode)) {
            if (attempt < MAX_WRITE_ATTEMPTS - 1) continue;
            throw tenantRbacError(
              TenantRbacErrorCode.CONCURRENT_MODIFICATION,
              'Concurrent change. Please retry.',
              409,
            );
          }
          if (error.code === 'P2002')
            throw tenantRbacError(
              TenantRbacErrorCode.ROLE_CODE_ALREADY_EXISTS,
              'Role code already exists.',
              409,
            );
          if (error.code === 'P2003' || ['23503', '23001'].includes(dbCode))
            throw tenantRbacError(
              TenantRbacErrorCode.ROLE_IN_USE,
              'Role is referenced by a user.',
              409,
            );
        }
        throw error;
      }
    }
    throw tenantRbacError(
      TenantRbacErrorCode.CONCURRENT_MODIFICATION,
      'Concurrent change. Please retry.',
      409,
    );
  }

  private async invalidate(ids: string[]) {
    for (const id of ids) {
      try {
        await this.redis.client.del(`auth:identity:${id}`);
      } catch {
        this.logger.warn(
          'Unable to invalidate auth identity after RBAC commit.',
        );
      }
    }
    try {
      await this.redis.client.incr('users:cache:version');
    } catch {
      this.logger.warn('Unable to invalidate user cache after RBAC commit.');
    }
  }
}
