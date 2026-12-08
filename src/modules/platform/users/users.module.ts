import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../../infrastructure/redis/redis.module.js';
import { TenantUsersController, UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [UsersController, TenantUsersController],
  providers: [UsersRepository, UsersService],
})
export class UsersModule {}
