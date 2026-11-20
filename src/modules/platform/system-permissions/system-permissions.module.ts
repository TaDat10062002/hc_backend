import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import { SystemPermissionsController } from './system-permissions.controller.js';
import { SystemPermissionsService } from './system-permissions.service.js';
import { SystemPermissionsRepository } from './system-permissions.repository.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [SystemPermissionsController],
  providers: [SystemPermissionsService, SystemPermissionsRepository],
})
export class SystemPermissionsModule {}
