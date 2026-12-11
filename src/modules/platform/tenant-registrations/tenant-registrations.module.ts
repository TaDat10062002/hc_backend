import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import {
  EXPIRED_DOWNGRADE_QUEUE,
  ExpiredDowngradeProcessor,
} from './processors/expired-downgrade.processor.js';
import { TenantRegistrationsController } from './tenant-registrations.controller.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';
import { TenantRegistrationsService } from './tenant-registrations.service.js';

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    BullModule.registerQueue({ name: EXPIRED_DOWNGRADE_QUEUE }),
  ],
  controllers: [TenantRegistrationsController],
  providers: [
    TenantRegistrationsRepository,
    TenantRegistrationsService,
    ExpiredDowngradeProcessor,
  ],
})
export class TenantRegistrationsModule {}
