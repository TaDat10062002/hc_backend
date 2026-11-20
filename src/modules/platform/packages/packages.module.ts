import { Module } from '@nestjs/common';
import { SuperadminAuthModule } from '../../../common/auth/superadmin-auth.module.js';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import { PackagesController } from './packages.controller.js';
import { PackagesRepository } from './packages.repository.js';
import { PackagesService } from './packages.service.js';

@Module({
  imports: [PrismaModule, RedisModule, SuperadminAuthModule],
  controllers: [PackagesController],
  providers: [PackagesRepository, PackagesService],
})
export class PackagesModule {}
