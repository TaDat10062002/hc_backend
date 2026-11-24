import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type tenant_status,
} from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import type { TenantCursor } from './utils/tenant-cursor.js';

@Injectable()
export class TenantsRepository {
  constructor(private readonly prisma: PrismaService) {}

  listActive(limit: number, cursor?: TenantCursor) {
    return this.prisma.tenants.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      // Resolve the timestamp in the database to preserve microsecond precision.
      ...(cursor ? { cursor: { id: cursor.id }, skip: 1 } : {}),
      take: limit + 1,
    });
  }

  create(data: { name: string; email: string; slug: string }) {
    return this.prisma.tenants.create({
      data: {
        name: data.name,
        email: data.email,
        slug: data.slug,
      },
    });
  }

  findById(id: string) {
    return this.prisma.tenants.findUnique({ where: { id } });
  }

  list(page: number, limit: number, status?: tenant_status, search?: string) {
    const where: Prisma.tenantsWhereInput = {
      status: status ?? { not: 'DELETED' },
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { slug: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.tenants.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.tenants.count({ where }),
    ]);
  }

  update(
    id: string,
    data: {
      name: string;
      email: string;
      slug: string;
    },
  ) {
    return this.prisma.tenants.update({
      where: { id, status: { not: 'DELETED' } },
      data: {
        name: data.name,
        email: data.email,
        slug: data.slug,
        updated_at: new Date(),
      },
    });
  }

  setStatus(
    id: string,
    current: tenant_status | { not: 'DELETED' },
    status: tenant_status,
  ) {
    return this.prisma.tenants.update({
      where: { id, status: current },
      data: { status, updated_at: new Date() },
    });
  }

  markDeletedMany(ids: string[]) {
    return this.prisma.tenants.updateMany({
      where: { id: { in: ids }, status: { not: 'DELETED' } },
      data: { status: 'DELETED', updated_at: new Date() },
    });
  }
}
