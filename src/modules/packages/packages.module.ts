import { Module } from '@nestjs/common';
import { PrismaModule } from '../../infrastructure/database/prisma/prisma.module.js';
import { PackagesController } from './packages.controller.js';
import { PackagesRepository } from './packages.repository.js';
import { PackagesService } from './packages.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [PackagesController],
  providers: [PackagesRepository, PackagesService],
})
export class PackagesModule {}
