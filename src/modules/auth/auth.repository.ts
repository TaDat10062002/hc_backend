import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.users.findUnique({ where: { email } });
  }

  async findIdentityById(userId: string) {
    const user = await this.prisma.users.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        roles: { select: { code: true } },
        tenant_id: true,
      },
    });
    if (!user) return null;
    const { roles, ...identity } = user;
    return { ...identity, role: roles?.code ?? null };
  }
}
