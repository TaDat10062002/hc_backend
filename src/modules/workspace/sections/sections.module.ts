import { Module } from '@nestjs/common';
import { PrismaModule } from '../../../infrastructure/database/prisma/prisma.module.js';
import { SectionsController } from './sections.controller.js';
import { SectionsRepository } from './sections.repository.js';
import { SectionsService } from './sections.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [SectionsController],
  providers: [SectionsRepository, SectionsService],
})
export class SectionsModule {}
