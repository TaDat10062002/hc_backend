import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';

@Injectable()
export class SystemPermissionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.system_permissions.findMany({
      orderBy: [{ display_order: 'asc' }, { code: 'asc' }],
    });
  }
}
