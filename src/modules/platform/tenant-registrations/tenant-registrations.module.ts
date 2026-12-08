import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import { TenantRegistrationsController } from './tenant-registrations.controller.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';
import { TenantRegistrationsService } from './tenant-registrations.service.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [TenantRegistrationsController],
  providers: [TenantRegistrationsRepository, TenantRegistrationsService],
})
export class TenantRegistrationsModule {}
