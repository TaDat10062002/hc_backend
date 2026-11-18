import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';

const id = '33333333-3333-4333-8333-333333333333';
const tenantId = '22222222-2222-4222-8222-222222222222';
const packageId = '11111111-1111-4111-8111-111111111111';

describe('TenantRegistrationsRepository', () => {
  const create = vi.fn();
  const findMany = vi.fn();
  const count = vi.fn();
  const update = vi.fn();
  const deleteMany = vi.fn();
  const prisma = {
    tenant_registrations: { create, findMany, count, update, deleteMany },
    $transaction: vi.fn(async (queries: unknown[]) => queries),
  } as unknown as PrismaService;
  const repository = new TenantRegistrationsRepository(prisma);

  beforeEach(() => {
    [create, findMany, count, update, deleteMany].forEach((mock) => mock.mockReset());
  });

  it('uses the database unique tenant key for concurrent creation', async () => {
    let stored = false;
    create.mockImplementation(async () => {
      if (stored) throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '7.10.1' });
      stored = true;
      return { id, tenant_id: tenantId, package_id: packageId, status: 'PENDING' };
    });
    const results = await Promise.allSettled([
      repository.create(tenantId, packageId),
      repository.create(tenantId, packageId),
    ]);
    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected']);
    expect((results[1] as PromiseRejectedResult).reason.code).toBe('P2002');
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: { tenant_id: tenantId, package_id: packageId },
      include: expect.objectContaining({ tenants: expect.any(Object), packages: expect.any(Object) }),
    }));
  });

  it('filters and sorts list with the same condition as count', async () => {
    await repository.list(2, 5, tenantId, 'PENDING');
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenant_id: tenantId, status: 'PENDING' },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: 5, take: 5,
    }));
    expect(count).toHaveBeenCalledWith({ where: { tenant_id: tenantId, status: 'PENDING' } });
  });

  it('conditions both update and hard delete on PENDING in the database', async () => {
    await repository.updatePending(id, packageId);
    await repository.deletePending(id);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id, status: 'PENDING' },
      data: { package_id: packageId, updated_at: expect.any(Date) },
    }));
    expect(deleteMany).toHaveBeenCalledWith({ where: { id, status: 'PENDING' } });
  });
});
