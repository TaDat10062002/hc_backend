import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import {
  TenantRbacRepository,
  type RbacContext,
} from './tenant-rbac.repository.js';
import type { BulkRoleDto } from './dto/bulk-role.dto.js';
import type { CreateRoleDto } from './dto/create-role.dto.js';
import type { ListRolesDto } from './dto/list-roles.dto.js';
import type { UpdateRoleDto } from './dto/update-role.dto.js';
@Injectable()
export class TenantRbacService {
  private readonly logger = new Logger(TenantRbacService.name);
  constructor(
    private readonly repository: TenantRbacRepository,
    private readonly redis: RedisService,
  ) {}
  resolve(actor: string | undefined, platform: boolean, tenant?: string) {
    return this.repository.resolve(actor, platform, tenant);
  }
  permissions(ctx: RbacContext) {
    return this.repository.permissions(ctx);
  }
  list(ctx: RbacContext, dto: ListRolesDto) {
    return this.repository.list(ctx, dto);
  }
  findOne(ctx: RbacContext, id: string) {
    return this.repository.findOne(ctx, id);
  }
  create(ctx: RbacContext, dto: CreateRoleDto) {
    return this.repository.create(ctx, dto);
  }
  deleteMany(ctx: RbacContext, ids: string[]) {
    return this.repository.deleteMany(ctx, ids);
  }
  async update(ctx: RbacContext, id: string, dto: UpdateRoleDto) {
    const result = await this.repository.update(ctx, id, dto);
    if (result.codeChanged) await this.invalidate(result.affected);
    return result.data;
  }
  async bulk(ctx: RbacContext, dto: BulkRoleDto, unassign: boolean) {
    const result = await this.repository.bulk(ctx, dto, unassign);
    await this.invalidate(dto.user_ids);
    return result.data;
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
