import { PackagesRepository } from '../packages.repository.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';

describe('PackagesRepository', () => {
  const findMany = vi.fn();
  const count = vi.fn();
  const create = vi.fn();
  const deleteMany = vi.fn();
  const update = vi.fn();
  const findUnique = vi.fn();
  const findFirst = vi.fn();
  const queryRaw = vi.fn();
  const transaction = vi.fn();
  const prisma = {
    packages: { findMany, count, create, deleteMany, update, findUnique },
    tenant_registrations: { findFirst },
    $queryRaw: queryRaw,
    $transaction: transaction,
  } as unknown as PrismaService;
  const repository = new PackagesRepository(prisma);

  beforeEach(() => {
    [
      findMany,
      count,
      create,
      deleteMany,
      update,
      findUnique,
      findFirst,
      queryRaw,
      transaction,
    ].forEach((mock) => mock.mockReset());
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
    queryRaw.mockResolvedValue([{ id: 'package-1' }]);
    findUnique.mockResolvedValue({ status: 'INACTIVE' });
    findFirst.mockResolvedValue(null);
    update.mockResolvedValue({ id: 'package-1', package_permissions: [] });
    transaction.mockImplementation((operation) =>
      typeof operation === 'function'
        ? operation({
            packages: { create, findUnique, update },
            tenant_registrations: { findFirst },
            $queryRaw: queryRaw,
          })
        : Promise.all(operation),
    );
  });

  it('creates the package and its permission links within one transaction', async () => {
    create.mockResolvedValue({ id: 'package-1' });
    await repository.create({
      code: 'PRO',
      name: 'Pro',
      maxUsers: 15,
      permissionCodes: ['article.create', 'media.read'],
    });
    expect(transaction).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          code: 'PRO',
          name: 'Pro',
          description: undefined,
          max_users: 15,
          package_permissions: {
            create: [
              { permission_code: 'article.create' },
              { permission_code: 'media.read' },
            ],
          },
        },
      }),
    );
    create.mockRejectedValue(new Error('link failed'));
    await expect(
      repository.create({
        code: 'PRO',
        name: 'Pro',
        maxUsers: 15,
        permissionCodes: ['missing'],
      }),
    ).rejects.toThrow('link failed');
  });

  it('searches code or name case-insensitively with status and stable ordering', async () => {
    await repository.list(2, 20, 'ACTIVE', 'pro');
    const where = {
      status: 'ACTIVE',
      OR: [
        { code: { contains: 'pro', mode: 'insensitive' } },
        { name: { contains: 'pro', mode: 'insensitive' } },
      ],
    };
    expect(findMany).toHaveBeenCalledWith({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: 20,
      take: 20,
    });
    expect(count).toHaveBeenCalledWith({ where });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('deletes only inactive unreferenced packages in a conditional database operation', async () => {
    deleteMany.mockResolvedValue({ count: 1 });
    await repository.deleteInactive('package-1');
    expect(deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: 'package-1',
        status: 'INACTIVE',
        tenant_registrations: { none: {} },
      },
    });
  });

  it('bulk deletes selected inactive packages without registration references in one query', async () => {
    deleteMany.mockResolvedValue({ count: 1 });
    await expect(
      repository.deleteInactiveMany(['package-1', 'package-2']),
    ).resolves.toEqual({ count: 1 });
    expect(deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        id: { in: ['package-1', 'package-2'] },
        status: 'INACTIVE',
        tenant_registrations: { none: {} },
      },
    });
  });

  it('locks the package before checking status and registration references, then replaces all permission links', async () => {
    const data = {
      code: 'ULTRA',
      name: 'Ultra',
      description: null,
      maxUsers: 25,
      permissionCodes: ['media.read'],
    };
    const result = await repository.updateInactive('package-1', data);
    expect(result.kind).toBe('updated');
    expect(queryRaw).toHaveBeenCalledOnce();
    expect(queryRaw.mock.calls[0]?.[0].join('')).toContain('FOR UPDATE');
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      findUnique.mock.invocationCallOrder[0],
    );
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      findFirst.mock.invocationCallOrder[0],
    );
    expect(findFirst).toHaveBeenCalledWith({
      where: { package_id: 'package-1' },
      select: { id: true },
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code: 'ULTRA',
          name: 'Ultra',
          description: null,
          max_users: 25,
          package_permissions: {
            deleteMany: {},
            create: [{ permission_code: 'media.read' }],
          },
        }),
      }),
    );
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('deactivates only after locking the package and finding no registration', async () => {
    const result = await repository.deactivateUnused('package-1');
    expect(result.kind).toBe('updated');
    expect(queryRaw).toHaveBeenCalledOnce();
    expect(queryRaw.mock.calls[0]?.[0].join('')).toContain('FOR UPDATE');
    expect(findFirst).toHaveBeenCalledWith({
      where: { package_id: 'package-1' },
      select: { id: true },
    });
    expect(queryRaw.mock.invocationCallOrder[0]).toBeLessThan(findFirst.mock.invocationCallOrder[0]);
    expect(findFirst.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'package-1' },
      data: { status: 'INACTIVE', updated_at: expect.any(Date) },
    }));
  });

  it('does not deactivate a missing or referenced package', async () => {
    queryRaw.mockResolvedValueOnce([]);
    expect((await repository.deactivateUnused('package-1')).kind).toBe('missing');
    findFirst.mockResolvedValueOnce({ id: 'registration-1', status: 'PENDING' });
    expect((await repository.deactivateUnused('package-1')).kind).toBe('in_use');
    findFirst.mockResolvedValueOnce({ id: 'registration-1', status: 'ACTIVE' });
    expect((await repository.deactivateUnused('package-1')).kind).toBe('in_use');
    expect(update).not.toHaveBeenCalled();
  });

  it('does not update a missing, active or registration-linked package', async () => {
    const data = {
      code: 'PRO',
      name: 'Pro',
      maxUsers: 15,
      permissionCodes: [],
    };
    queryRaw.mockResolvedValueOnce([]);
    expect((await repository.updateInactive('package-1', data)).kind).toBe(
      'missing',
    );
    findUnique.mockResolvedValueOnce({ status: 'ACTIVE' });
    expect((await repository.updateInactive('package-1', data)).kind).toBe(
      'conflict',
    );
    findFirst.mockResolvedValueOnce({ id: 'registration-1', status: 'PENDING' });
    expect((await repository.updateInactive('package-1', data)).kind).toBe(
      'conflict',
    );
    findFirst.mockResolvedValueOnce({ id: 'registration-1', status: 'ACTIVE' });
    expect((await repository.updateInactive('package-1', data)).kind).toBe(
      'conflict',
    );
    expect(update).not.toHaveBeenCalled();
  });
});
