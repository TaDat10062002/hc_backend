import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { TenantsRepository } from '../tenants.repository.js';

const id = '22222222-2222-4222-8222-222222222222';

describe('TenantsRepository', () => {
  const findMany = vi.fn();
  const count = vi.fn();
  const update = vi.fn();
  const updateMany = vi.fn();
  const prisma = {
    tenants: { findMany, count, update, updateMany },
    $transaction: vi.fn(async (queries: unknown[]) => queries),
  } as unknown as PrismaService;
  const repository = new TenantsRepository(prisma);

  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([]);
    count.mockReset().mockResolvedValue(0);
    update.mockReset().mockResolvedValue({ id });
    updateMany.mockReset().mockResolvedValue({ count: 1 });
  });

  it('lists active tenants using a database cursor and fetches the next-page sentinel', async () => {
    await repository.listActive(10);
    expect(findMany).toHaveBeenLastCalledWith({
      where: { status: { in: ['ACTIVE', 'EXCEEDED'] } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 11,
    });
    await repository.listActive(10, { v: 1, t: '2026-11-20T00:00:00.123456Z', id });
    expect(findMany).toHaveBeenLastCalledWith({
      where: { status: { in: ['ACTIVE', 'EXCEEDED'] } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      cursor: { id },
      skip: 1,
      take: 11,
    });
  });

  it('bulk marks only selected non-deleted tenants as DELETED in one query', async () => {
    await expect(repository.markDeletedMany([id])).resolves.toEqual({ count: 1 });
    expect(updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: { in: [id] }, status: { not: 'DELETED' } },
      data: { status: 'DELETED', updated_at: expect.any(Date) },
    });
  });

  it('uses identical filters for list and count with stable order', async () => {
    await repository.list(2, 5, undefined, 'acme');
    const query = findMany.mock.calls[0][0];
    expect(query).toMatchObject({
      where: { status: { not: 'DELETED' }, OR: [
        { name: { contains: 'acme', mode: 'insensitive' } },
        { slug: { contains: 'acme', mode: 'insensitive' } },
      ] },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }], skip: 5, take: 5,
    });
    expect(count).toHaveBeenCalledWith({ where: query.where });
    await repository.list(1, 10, 'DELETED');
    expect(findMany.mock.calls[1][0].where).toEqual({ status: 'DELETED' });
  });

  it('puts state predicates inside every write and preserves relationships', async () => {
    await repository.update(id, { name: 'New', email: 'new@example.com', slug: 'new' });
    expect(update).toHaveBeenCalledWith({
      where: { id, status: { not: 'DELETED' } },
      data: { name: 'New', email: 'new@example.com', slug: 'new', updated_at: expect.any(Date) },
    });
    await repository.setStatus(id, { not: 'DELETED' }, 'INACTIVE');
    await repository.setStatus(id, { not: 'DELETED' }, 'DELETED');
    await repository.setStatus(id, 'DELETED', 'INACTIVE');
    expect(update.mock.calls.slice(1).map(([arg]) => arg.where.status)).toEqual([
      { not: 'DELETED' }, { not: 'DELETED' }, 'DELETED',
    ]);
    for (const [arg] of update.mock.calls.slice(1)) {
      expect(arg.data).toEqual({ status: expect.any(String), updated_at: expect.any(Date) });
      expect(arg.data).not.toHaveProperty('package_id');
      expect(arg.data).not.toHaveProperty('tenant_registrations');
      expect(arg.data).not.toHaveProperty('users');
    }
  });

  it('rejects competing writes after delete wins, then restores without losing relations', async () => {
    let status = 'ACTIVE';
    const stored = { name: 'Old', slug: 'old', tenant_registrations: { package_id: 'package-1' }, users: ['user-1'] };
    update.mockImplementation(async ({ where, data }: { where: { status: string | { not: string } }; data: { status?: string } }) => {
      const condition = where.status;
      const allowed = typeof condition === 'string' ? status === condition : status !== condition.not;
      if (!allowed) throw new Error('P2025');
      status = data.status ?? status;
      return { id, status, ...stored };
    });
    const competing = await Promise.allSettled([
      repository.setStatus(id, { not: 'DELETED' }, 'DELETED'),
      repository.update(id, { name: 'New', email: 'new@example.com', slug: 'new' }),
      repository.setStatus(id, { not: 'DELETED' }, 'ACTIVE'),
    ]);
    expect(competing.map((result) => result.status)).toEqual(['fulfilled', 'rejected', 'rejected']);
    expect(status).toBe('DELETED');
    expect(stored).toEqual({ name: 'Old', slug: 'old', tenant_registrations: { package_id: 'package-1' }, users: ['user-1'] });
    await expect(repository.setStatus(id, { not: 'DELETED' }, 'DELETED')).rejects.toThrow('P2025');
    const restored = await repository.setStatus(id, 'DELETED', 'INACTIVE');
    expect(status).toBe('INACTIVE');
    expect(restored).toMatchObject({ tenant_registrations: { package_id: 'package-1' }, users: ['user-1'] });
    await expect(repository.setStatus(id, 'DELETED', 'INACTIVE')).rejects.toThrow('P2025');
  });
});
