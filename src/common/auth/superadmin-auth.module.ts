import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma/prisma.module.js';
import { SuperadminAuthService } from './superadmin-auth.service.js';

@Module({
  imports: [PrismaModule],
  providers: [SuperadminAuthService],
  exports: [SuperadminAuthService],
})
export class SuperadminAuthModule {}
