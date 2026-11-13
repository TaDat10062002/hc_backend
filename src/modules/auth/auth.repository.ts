import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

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
        avatar_url: true,
        status: true,
        roles: {
          select: {
            code: true,
          },
        },
        tenant_id: true,
      },
    });

    if (!user) return null;
    const { roles, ...identity } = user;
    return {
      ...identity,
      tenantId: identity.tenant_id,
      role: roles?.code ?? null,
      permissions: {},
    };
  }

  updateProfile(
    userId: string,
    data: { name?: string; avatar_url?: string | null },
  ) {
    return this.prisma.users.updateMany({
      where: { id: userId, status: 'ACTIVE' },
      data,
    });
  }

  findById(userId: string) {
    return this.prisma.users.findUnique({ where: { id: userId } });
  }

  updatePassword(userId: string, oldHash: string, passwordHash: string) {
    return this.prisma.users.updateMany({
      where: { id: userId, status: 'ACTIVE', password_hash: oldHash },
      data: { password_hash: passwordHash },
    });
  }
}
