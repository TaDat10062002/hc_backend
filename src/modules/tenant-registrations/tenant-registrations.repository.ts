import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type tenant_registration_status,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

const detailInclude = {
  tenants: { select: { email: true } },
  packages: {
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      max_users: true,
    },
  },
} as const;

@Injectable()
export class TenantRegistrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(tenantId: string, packageId: string) {
    return this.prisma.tenant_registrations.create({
      data: { tenant_id: tenantId, package_id: packageId },
      include: detailInclude,
    });
  }

  findById(id: string) {
    return this.prisma.tenant_registrations.findUnique({
      where: { id },
      include: detailInclude,
    });
  }

  list(
    page: number,
    limit: number,
    tenantId?: string,
    status?: tenant_registration_status,
  ) {
    const where: Prisma.tenant_registrationsWhereInput = {
      ...(tenantId ? { tenant_id: tenantId } : {}),
      ...(status ? { status } : {}),
    };
    return this.prisma.$transaction([
      this.prisma.tenant_registrations.findMany({
        where,
        include: detailInclude,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.tenant_registrations.count({ where }),
    ]);
  }

  updatePending(id: string, packageId: string) {
    return this.prisma.tenant_registrations.update({
      where: { id, status: 'PENDING' },
      data: { package_id: packageId, updated_at: new Date() },
      include: detailInclude,
    });
  }

  deletePending(id: string) {
    return this.prisma.tenant_registrations.deleteMany({
      where: { id, status: 'PENDING' },
    });
  }
}
