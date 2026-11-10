import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthRepository } from './auth.repository.js';
import { SessionService } from './session.service.js';
import { PasswordResetService } from './password-reset.service.js';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [AuthController],
  providers: [
    AuthRepository,
    AuthService,
    SessionService,
    PasswordResetService,
  ],
  exports: [AuthService, SessionService],
})
export class AuthModule {}
