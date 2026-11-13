import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma/prisma.module.js';
import { SystemPermissionsController } from './system-permissions.controller.js';

@Module({
  imports: [PrismaModule],
  controllers: [SystemPermissionsController],
})
export class SystemPermissionsModule {}
