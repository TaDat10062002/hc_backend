import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import {
  TenantRbacController,
  PlatformTenantRbacController,
} from './tenant-rbac.controller.js';
import { TenantRbacRepository } from './tenant-rbac.repository.js';
import { TenantRbacService } from './tenant-rbac.service.js';
@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [TenantRbacController, PlatformTenantRbacController],
  providers: [TenantRbacRepository, TenantRbacService],
})
export class TenantRbacModule {}
