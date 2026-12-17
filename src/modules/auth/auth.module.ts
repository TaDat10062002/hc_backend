import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthorizationGuard } from './guards/authorization.guard.js';
import { PrismaModule } from '../../infrastructure/database/prisma/prisma.module.js';
import { RedisModule } from '../../infrastructure/redis/redis.module.js';
import { EmailModule } from '../../infrastructure/email/email.module.js';
import { StorageModule } from '../../infrastructure/storage/storage.module.js';
import { AuthController } from './auth.controller.js';
import { AvatarsController } from './avatars.controller.js';
import { AuthService } from './auth.service.js';
import { AuthRepository } from './auth.repository.js';
import { SessionService } from './services/session.service.js';
import { AvatarService } from './services/avatar.service.js';
import { PasswordResetService } from './services/password-reset.service.js';

@Module({
  imports: [PrismaModule, RedisModule, EmailModule, StorageModule],
  controllers: [AuthController, AvatarsController],
  providers: [
    AuthRepository,
    AuthService,
    SessionService,
    PasswordResetService,
    AvatarService,
    { provide: APP_GUARD, useClass: AuthorizationGuard },
  ],
  exports: [AuthService, SessionService],
})
export class AuthModule {}
