import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.users.findUnique({ where: { email } });
  }

  async findIdentityById(userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const user = await tx.users.findUnique({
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
                tenant_id: true,
                role_permissions: { select: { code: true } },
              },
            },
            tenant_id: true,
            tenants: {
              select: {
                tenant_permissions: { select: { permission_code: true } },
              },
            },
          },
        });

        if (!user) return null;
        const { roles, tenants, ...identity } = user;
        const allowed = new Set(
          tenants?.tenant_permissions.map((p) => p.permission_code) ?? [],
        );
        const permissions: Record<string, boolean> = Object.fromEntries(
          roles?.tenant_id && roles.tenant_id === identity.tenant_id
            ? roles.role_permissions
                .filter((p) => allowed.has(p.code))
                .map((p) => [p.code, true])
            : [],
        );
        return {
          ...identity,
          tenantId: identity.tenant_id,
          role: roles?.code ?? null,
          permissions,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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
