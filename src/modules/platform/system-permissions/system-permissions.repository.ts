import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';

@Injectable()
export class SystemPermissionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findUserRole(userId: string) {
    return this.prisma.users.findUnique({
      where: { id: userId },
      select: { status: true, roles: { select: { code: true } } },
    });
  }

  findAll() {
    return this.prisma.system_permissions.findMany({
      orderBy: [{ display_order: 'asc' }, { code: 'asc' }],
    });
  }
}
