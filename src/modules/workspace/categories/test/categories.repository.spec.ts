import { CategoriesRepository } from '../categories.repository.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';

describe('CategoriesRepository cascade', () => {
  const order: string[] = [];
  const tx = {
    $queryRaw: vi.fn(),
    categories: {
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    sections: { deleteMany: vi.fn(), updateMany: vi.fn() },
  };
  // Runs the work with the transaction client, like Prisma does.
  const prisma = {
    $transaction: vi.fn((work: (t: typeof tx) => unknown) => work(tx)),
  };
  const repository = new CategoriesRepository(prisma as never);

  beforeEach(() => {
    vi.clearAllMocks();
    order.length = 0;
    tx.categories.findMany.mockResolvedValue([{ id }]);
    tx.categories.deleteMany.mockImplementation(async () => {
      order.push('categories');
      return { count: 1 };
    });
    tx.sections.deleteMany.mockImplementation(async () => {
      order.push('sections');
      return { count: 3 };
    });
  });

  it('purges the sections inside the transaction, before the categories', async () => {
    await expect(repository.purge(tenantId, [id])).resolves.toEqual({
      count: 1,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['sections', 'categories']);
    expect(tx.sections.deleteMany).toHaveBeenCalledWith({
      where: { tenant_id: tenantId, category_id: { in: [id] } },
    });
  });

  it('keeps the category when removing its sections fails', async () => {
    tx.sections.deleteMany.mockRejectedValue(new Error('boom'));
    await expect(repository.purge(tenantId, [id])).rejects.toThrow('boom');
    expect(tx.categories.deleteMany).not.toHaveBeenCalled();
  });

  it('touches no section when nothing in the batch is deleted', async () => {
    tx.categories.findMany.mockResolvedValue([]);
    await expect(repository.purge(tenantId, [id])).resolves.toEqual({
      count: 0,
    });
    expect(tx.sections.deleteMany).not.toHaveBeenCalled();
  });

  it('soft deletes live sections only, in the same transaction', async () => {
    tx.categories.updateMany.mockResolvedValue({ count: 1 });
    const now = new Date();
    await repository.softDelete(tenantId, [id], 'user-1', now);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.sections.updateMany).toHaveBeenCalledWith({
      where: {
        tenant_id: tenantId,
        category_id: { in: [id] },
        status: { not: 'DELETED' },
      },
      data: {
        status: 'DELETED',
        updated_at: now,
        updated_by: 'user-1',
        deleted_by: 'user-1',
      },
    });
  });
});
