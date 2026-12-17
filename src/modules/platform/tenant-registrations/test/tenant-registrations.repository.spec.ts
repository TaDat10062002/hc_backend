import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { TenantRegistrationsRepository } from '../tenant-registrations.repository.js';

const id = '33333333-3333-4333-8333-333333333333';
const tenantId = '22222222-2222-4222-8222-222222222222';
const packageId = '11111111-1111-4111-8111-111111111111';
const period = {
  startedAt: new Date('2026-11-19T00:00:00Z'),
  endedAt: new Date('2027-11-19T00:00:00Z'),
};

describe('TenantRegistrationsRepository', () => {
  const create = vi.fn();
  const findMany = vi.fn();
  const count = vi.fn();
  const update = vi.fn();
  const deleteMany = vi.fn();
  const transaction = vi.fn(async (queries: unknown) => queries);
  const prisma = {
    tenant_registrations: { create, findMany, count, update, deleteMany },
    $transaction: transaction,
  } as unknown as PrismaService;
  const repository = new TenantRegistrationsRepository(prisma);

  beforeEach(() => {
    [create, findMany, count, update, deleteMany].forEach((mock) =>
      mock.mockReset(),
    );
    transaction.mockImplementation(async (queries: unknown) => queries);
  });

  it('flags the tenant EXCEEDED only when a downgrade is over the user limit', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({
          id,
          status: 'ACTIVE',
          tenant_id: tenantId,
          packages: { code: 'HC_PRO' },
        }),
        update: vi.fn().mockResolvedValue({ id, package_id: packageId }),
      },
      packages: {
        findUnique: vi.fn().mockResolvedValue({
          id: packageId,
          max_users: 2,
          package_permissions: [],
        }),
      },
      users: { count: vi.fn() },
      tenants: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      tenant_permissions: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    for (const total of [1, 2]) {
      tx.users.count.mockResolvedValueOnce(total);
      await repository.changePackage(id, 'HC_FREE');
    }
    expect(tx.users.count).toHaveBeenCalledWith({
      where: {
        tenant_id: tenantId,
        status: { in: ['ACTIVE', 'INACTIVE', 'RETAINED'] },
      },
    });
    expect(tx.tenant_permissions.deleteMany).toHaveBeenCalledTimes(2);
    expect(tx.tenant_permissions.createMany).not.toHaveBeenCalled();
    const downgradeData = tx.tenant_registrations.update.mock.calls[1][0].data;
    expect(downgradeData).toEqual({
      package_id: packageId,
      started_at: expect.any(Date),
      ended_at: null,
      downgrade_failed_at: null,
      updated_at: expect.any(Date),
    });
    expect(downgradeData.started_at).toEqual(downgradeData.updated_at);
    expect(
      Math.abs(downgradeData.started_at.getTime() - Date.now()),
    ).toBeLessThan(1000);
    expect(tx.tenants.updateMany).not.toHaveBeenCalled();
    tx.users.count.mockResolvedValueOnce(3);
    await repository.changePackage(id, 'HC_FREE');
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(3);
    // Điều kiện status ACTIVE giữ nguyên tenant INACTIVE và DELETED.
    expect(tx.tenants.updateMany).toHaveBeenCalledWith({
      where: { id: tenantId, status: 'ACTIVE' },
      data: { status: 'EXCEEDED', updated_at: expect.any(Date) },
    });
    tx.users.count.mockResolvedValueOnce(3);
    tx.tenants.updateMany.mockRejectedValueOnce(new Error('flag failed'));
    await expect(repository.changePackage(id, 'HC_FREE')).rejects.toThrow(
      'flag failed',
    );
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(3);
  });

  it('clears EXCEEDED on upgrade only when the users fit', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({
          id,
          status: 'ACTIVE',
          tenant_id: tenantId,
          packages: { code: 'HC_FREE' },
        }),
        update: vi.fn().mockResolvedValue({ id }),
      },
      packages: {
        findUnique: vi.fn().mockResolvedValue({
          id: packageId,
          max_users: 5,
          package_permissions: [],
        }),
      },
      users: {
        count: vi.fn().mockResolvedValueOnce(6).mockResolvedValueOnce(5),
        updateMany: vi.fn(),
      },
      tenants: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      tenant_permissions: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    await repository.changePackage(id, 'HC_PRO', period);
    expect(tx.tenants.updateMany).not.toHaveBeenCalled();
    expect(tx.users.updateMany).not.toHaveBeenCalled();
    tx.tenants.updateMany.mockResolvedValueOnce({ count: 1 });
    await repository.changePackage(id, 'HC_PRO', period);
    expect(tx.users.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { tenant_id: tenantId, status: 'RETAINED' },
      data: { status: 'ACTIVE', updated_at: expect.any(Date) },
    });
    expect(tx.tenants.updateMany).toHaveBeenCalledWith({
      where: { id: tenantId, status: 'EXCEEDED' },
      data: { status: 'ACTIVE', updated_at: expect.any(Date) },
    });
  });

  it('upgrades by replacing permissions and refuses missing or invalid registrations', async () => {
    const permission = {
      code: 'read',
      name: 'Read',
      description: 'Read',
      group_code: 'user',
      display_order: 1,
    };
    const tx = {
      $queryRaw: vi.fn(),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({
          id,
          status: 'ACTIVE',
          tenant_id: tenantId,
          packages: { code: 'HC_FREE' },
        }),
        update: vi.fn().mockResolvedValue({ id, package_id: packageId }),
      },
      packages: {
        findUnique: vi.fn().mockResolvedValue({
          id: packageId,
          package_permissions: [{ system_permissions: permission }],
        }),
      },
      users: { count: vi.fn().mockResolvedValue(0) },
      tenants: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      tenant_permissions: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    await repository.changePackage(id, 'HC_PRO', period);
    expect(tx.tenant_permissions.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenant_id: tenantId,
          permission_code: 'read',
          name: 'Read',
          description: 'Read',
          group_code: 'user',
          display_order: 1,
        },
      ],
    });
    expect(tx.tenant_registrations.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          package_id: packageId,
          started_at: period.startedAt,
          ended_at: period.endedAt,
          downgrade_failed_at: null,
          updated_at: expect.any(Date),
        },
      }),
    );
    tx.tenant_registrations.findUnique.mockResolvedValueOnce(null);
    await expect(
      repository.changePackage(id, 'HC_PRO', period),
    ).rejects.toThrow('not found');
    tx.tenant_registrations.findUnique.mockResolvedValueOnce({
      id,
      status: 'PENDING',
      tenant_id: tenantId,
      packages: { code: 'HC_FREE' },
    });
    await expect(
      repository.changePackage(id, 'HC_PRO', period),
    ).rejects.toThrow('Invalid source');
    tx.packages.findUnique.mockResolvedValueOnce(null);
    await expect(
      repository.changePackage(id, 'HC_PRO', period),
    ).rejects.toThrow('not found');
    tx.tenant_permissions.createMany.mockRejectedValueOnce(
      new Error('write failed'),
    );
    await expect(
      repository.changePackage(id, 'HC_PRO', period),
    ).rejects.toThrow('write failed');
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(1);
  });

  it('serializes simultaneous upgrades so the second observes the new package', async () => {
    let code = 'HC_FREE';
    let queue = Promise.resolve();
    const tx = {
      $queryRaw: vi.fn(),
      tenant_registrations: {
        findUnique: vi.fn().mockImplementation(async () => ({
          id,
          tenant_id: tenantId,
          status: 'ACTIVE',
          packages: { code },
        })),
        update: vi.fn().mockImplementation(async () => {
          code = 'HC_PRO';
          return { id };
        }),
      },
      packages: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: packageId, package_permissions: [] }),
      },
      users: { count: vi.fn().mockResolvedValue(0) },
      tenants: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      tenant_permissions: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) => {
      const previous = queue;
      let release!: () => void;
      queue = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        return await (callback as (value: typeof tx) => Promise<unknown>)(tx);
      } finally {
        release();
      }
    });
    const outcomes = await Promise.allSettled([
      repository.changePackage(id, 'HC_PRO', period),
      repository.changePackage(id, 'HC_PRO', period),
    ]);
    expect(outcomes.map((item) => item.status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(1);
    expect(tx.tenant_registrations.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          package_id: packageId,
          started_at: period.startedAt,
          ended_at: period.endedAt,
          downgrade_failed_at: null,
          updated_at: expect.any(Date),
        },
      }),
    );
    expect(tx.tenant_permissions.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('leaves the original package and permissions when the transaction fails', async () => {
    let stored = { packageCode: 'HC_FREE', permissions: ['old'] };
    transaction.mockImplementation(async (callback: unknown) => {
      const draft = {
        packageCode: stored.packageCode,
        permissions: [...stored.permissions],
      };
      const tx = {
        $queryRaw: vi.fn(),
        tenant_registrations: {
          findUnique: vi.fn().mockResolvedValue({
            id,
            status: 'ACTIVE',
            tenant_id: tenantId,
            packages: { code: draft.packageCode },
          }),
          update: vi.fn().mockImplementation(async () => {
            draft.packageCode = 'HC_PRO';
          }),
        },
        packages: {
          findUnique: vi.fn().mockResolvedValue({
            id: packageId,
            package_permissions: [
              {
                system_permissions: {
                  code: 'new',
                  name: 'New',
                  description: '',
                  group_code: 'x',
                  display_order: 1,
                },
              },
            ],
          }),
        },
        tenant_permissions: {
          deleteMany: vi.fn().mockImplementation(async () => {
            draft.permissions = [];
          }),
          createMany: vi.fn().mockRejectedValue(new Error('write failed')),
        },
      };
      const result = await (callback as (value: typeof tx) => Promise<unknown>)(
        tx,
      );
      stored = draft;
      return result;
    });
    await expect(
      repository.changePackage(id, 'HC_PRO', period),
    ).rejects.toThrow('write failed');
    expect(stored).toEqual({ packageCode: 'HC_FREE', permissions: ['old'] });
  });

  it('finds at most 100 overdue Pro registrations, oldest first, skipping failed ones', async () => {
    const findPackage = vi.fn().mockResolvedValue({ id: packageId });
    const queryRaw = vi.fn().mockResolvedValue([{ id }]);
    const target = new TenantRegistrationsRepository({
      packages: { findUnique: findPackage },
      $queryRaw: queryRaw,
    } as unknown as PrismaService);
    const now = new Date('2026-12-11T07:00:00Z');
    await expect(target.findExpiredProIds(now)).resolves.toEqual([id]);
    expect(findPackage).toHaveBeenCalledWith({
      where: { code: 'HC_PRO' },
      select: { id: true },
    });
    const [strings, ...values] = queryRaw.mock.calls[0];
    const sql = (strings as string[]).join('?').replace(/\s+/g, ' ').trim();
    expect(sql).toBe(
      `SELECT "id" FROM "tenant_registrations" WHERE "package_id" = ?::uuid AND "status" = 'ACTIVE' AND "downgrade_failed_at" IS NULL AND "ended_at" < ? ORDER BY "ended_at" ASC LIMIT ?`,
    );
    expect(values).toEqual([packageId, now, 100]);
    findPackage.mockResolvedValueOnce(null);
    await expect(target.findExpiredProIds(now)).resolves.toEqual([]);
    expect(queryRaw).toHaveBeenCalledTimes(1);
  });

  it('downgrades automatically only while the registration is still overdue', async () => {
    const now = new Date('2026-12-11T07:00:00Z');
    const overdue = {
      id,
      status: 'ACTIVE',
      tenant_id: tenantId,
      ended_at: new Date('2026-12-11T06:59:00Z'),
      packages: { code: 'HC_PRO' },
    };
    const tx = {
      $queryRaw: vi.fn(),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue(overdue),
        update: vi.fn().mockResolvedValue({ id }),
      },
      packages: {
        findUnique: vi.fn().mockResolvedValue({
          id: packageId,
          max_users: 5,
          package_permissions: [],
        }),
      },
      users: { count: vi.fn().mockResolvedValue(1) },
      tenants: { updateMany: vi.fn() },
      tenant_permissions: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    await expect(
      repository.changePackage(id, 'HC_FREE', undefined, now),
    ).resolves.toEqual({ id });
    const skipped = [
      // Admin vừa gia hạn.
      { ...overdue, ended_at: new Date('2027-12-11T00:00:00Z') },
      // Admin đã hạ thủ công.
      { ...overdue, ended_at: null, packages: { code: 'HC_FREE' } },
      { ...overdue, status: 'PENDING' },
      null,
    ];
    for (const row of skipped) {
      tx.tenant_registrations.findUnique.mockResolvedValueOnce(row);
      await expect(
        repository.changePackage(id, 'HC_FREE', undefined, now),
      ).resolves.toBeNull();
    }
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(1);
    expect(tx.tenant_permissions.deleteMany).toHaveBeenCalledTimes(1);
  });

  it('marks a failed downgrade only while the registration is still overdue', async () => {
    const updateMany = vi.fn();
    const target = new TenantRegistrationsRepository({
      tenant_registrations: { updateMany },
    } as unknown as PrismaService);
    const now = new Date('2026-12-11T07:00:00Z');
    await target.markDowngradeFailed(id, now);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id,
        status: 'ACTIVE',
        ended_at: { lt: now },
        packages: { is: { code: 'HC_PRO' } },
      },
      data: { downgrade_failed_at: now },
    });
  });

  it('uses the database unique tenant key for concurrent creation', async () => {
    let stored = false;
    create.mockImplementation(async () => {
      if (stored)
        throw new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: '7.10.1',
        });
      stored = true;
      return {
        id,
        tenant_id: tenantId,
        package_id: packageId,
        status: 'PENDING',
      };
    });
    const results = await Promise.allSettled([
      repository.create(tenantId, packageId),
      repository.create(tenantId, packageId),
    ]);
    expect(results.map((result) => result.status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect((results[1] as PromiseRejectedResult).reason.code).toBe('P2002');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { tenant_id: tenantId, package_id: packageId },
        include: expect.objectContaining({
          tenants: expect.any(Object),
          packages: expect.any(Object),
        }),
      }),
    );
  });

  it('filters and sorts list with the same condition as count', async () => {
    await repository.list(2, 5, tenantId, 'PENDING');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenant_id: tenantId, status: 'PENDING' },
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        skip: 5,
        take: 5,
      }),
    );
    expect(count).toHaveBeenCalledWith({
      where: { tenant_id: tenantId, status: 'PENDING' },
    });
  });

  it('searches current tenant email and package code or name before pagination', async () => {
    await repository.list(2, 5, undefined, 'PENDING', 'pro');
    const where = {
      status: 'PENDING',
      OR: [
        {
          tenants: { is: { email: { contains: 'pro', mode: 'insensitive' } } },
        },
        {
          packages: { is: { code: { contains: 'pro', mode: 'insensitive' } } },
        },
        {
          packages: { is: { name: { contains: 'pro', mode: 'insensitive' } } },
        },
      ],
    };
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 5, take: 5 }),
    );
    expect(count).toHaveBeenCalledWith({ where });
  });

  it('conditions both update and hard delete on PENDING in the database', async () => {
    await repository.updatePending(id, packageId);
    await repository.deletePending(id);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id, status: 'PENDING' },
        data: { package_id: packageId, updated_at: expect.any(Date) },
      }),
    );
    expect(deleteMany).toHaveBeenCalledWith({
      where: { id, status: 'PENDING' },
    });
  });

  it('bulk hard-deletes only selected PENDING registrations', async () => {
    await repository.deletePendingMany([id, tenantId]);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [id, tenantId] }, status: 'PENDING' },
    });
  });

  it('creates ADMIN and snapshots the package permissions inside one transaction', async () => {
    const started = new Date('2026-11-18T00:00:00Z');
    const ended = new Date('2027-11-18T00:00:00Z');
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({
          id,
          status: 'PENDING',
          tenant_id: tenantId,
          tenants: { name: 'Acme', email: 'contact@acme.com' },
          packages: {
            code: 'PRO',
            package_permissions: [
              {
                system_permissions: {
                  code: 'user.read',
                  name: 'Xem',
                  description: 'Xem user',
                  group_code: 'user',
                  display_order: 10,
                },
              },
            ],
          },
        }),
        update: vi.fn().mockResolvedValue({ id, status: 'ACTIVE' }),
      },
      roles: { findFirst: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    const result = await repository.activate(id, started, ended, 'argon2-hash');
    expect(result.kind).toBe('activated');
    expect(tx.roles.findFirst).toHaveBeenCalledWith({
      where: { code: 'ADMIN', tenant_id: null },
      select: { id: true },
    });
    expect(tx.users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'contact@acme.com',
          name: 'Acme',
          tenant_id: tenantId,
          role_id: 'role-admin',
          password_hash: 'argon2-hash',
        }),
        select: expect.not.objectContaining({ password_hash: true }),
      }),
    );
    expect(tx.tenant_permissions.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenant_id: tenantId,
          permission_code: 'user.read',
          name: 'Xem',
          description: 'Xem user',
          group_code: 'user',
          display_order: 10,
        },
      ],
    });
    expect(tx.tenant_registrations.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id, status: 'PENDING' },
        data: {
          status: 'ACTIVE',
          started_at: started,
          ended_at: ended,
          updated_at: expect.any(Date),
        },
      }),
    );

    tx.tenant_registrations.findUnique.mockResolvedValueOnce({
      id,
      status: 'PENDING',
      tenant_id: tenantId,
      tenants: { name: 'Acme', email: 'contact@acme.com' },
      packages: { code: 'PRO', package_permissions: [] },
    });
    tx.tenant_permissions.createMany.mockClear();
    expect(
      (await repository.activate(id, started, ended, 'argon2-hash')).kind,
    ).toBe('activated');
    expect(tx.tenant_permissions.createMany).not.toHaveBeenCalled();
  });

  it('activates HC_FREE without dates and requires both dates for HC_PRO after locking', async () => {
    const registration = {
      id,
      status: 'PENDING',
      tenant_id: tenantId,
      tenants: { name: 'Acme', email: 'contact@acme.com' },
      packages: { code: 'HC_FREE', package_permissions: [] },
    };
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue(registration),
        update: vi.fn().mockResolvedValue({
          id,
          status: 'ACTIVE',
          started_at: null,
          ended_at: null,
        }),
      },
      roles: { findFirst: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: { createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    for (const date of [null, new Date('2026-11-18T00:00:00Z')]) {
      expect((await repository.activate(id, date, date, 'hash')).kind).toBe(
        'activated',
      );
      expect(tx.tenant_registrations.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'ACTIVE',
            started_at: null,
            ended_at: null,
          }),
        }),
      );
    }
    tx.users.create.mockClear();
    tx.tenant_registrations.update.mockClear();
    tx.tenant_registrations.findUnique.mockResolvedValue({
      ...registration,
      packages: { code: 'HC_PRO', package_permissions: [] },
    });
    const date = new Date('2026-11-18T00:00:00Z');
    for (const [start, end] of [
      [null, null],
      [date, null],
      [null, date],
    ]) {
      await expect(repository.activate(id, start, end, 'hash')).rejects.toThrow(
        'required',
      );
    }
    expect(tx.users.create).not.toHaveBeenCalled();
    expect(tx.tenant_registrations.update).not.toHaveBeenCalled();
  });

  it('checks state after locking and does not write on missing or active registrations', async () => {
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }),
      },
      users: { create: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    const date = new Date();
    expect((await repository.activate(id, date, date, 'hash')).kind).toBe(
      'missing',
    );
    expect((await repository.activate(id, date, date, 'hash')).kind).toBe(
      'active',
    );
    expect(tx.users.create).not.toHaveBeenCalled();
  });

  it('rejects a failed permission write before updating the registration', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockResolvedValue({
          id,
          status: 'PENDING',
          tenant_id: tenantId,
          tenants: { name: 'Acme', email: 'contact@acme.com' },
          packages: {
            code: 'PRO',
            package_permissions: [
              {
                system_permissions: {
                  code: 'user.read',
                  name: 'Xem',
                  description: 'Xem',
                  group_code: 'user',
                  display_order: 10,
                },
              },
            ],
          },
        }),
        update: vi.fn(),
      },
      roles: { findFirst: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: {
        createMany: vi.fn().mockRejectedValue(new Error('write failed')),
      },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx),
    );
    await expect(
      repository.activate(id, new Date(), new Date(), 'hash'),
    ).rejects.toThrow('write failed');
    expect(tx.tenant_registrations.update).not.toHaveBeenCalled();
  });

  it('allows only one activation when transactions are serialized by the row lock', async () => {
    let status = 'PENDING';
    let release = Promise.resolve();
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockImplementation(async () => ({
          id,
          status,
          tenant_id: tenantId,
          tenants: { name: 'Acme', email: 'contact@acme.com' },
          packages: { code: 'PRO', package_permissions: [] },
        })),
        update: vi.fn().mockImplementation(async () => {
          status = 'ACTIVE';
          return { id, status };
        }),
      },
      roles: { findFirst: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: { createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) => {
      const previous = release;
      let done!: () => void;
      release = new Promise<void>((resolve) => {
        done = resolve;
      });
      await previous;
      try {
        return await (callback as (value: typeof tx) => Promise<unknown>)(tx);
      } finally {
        done();
      }
    });
    const date = new Date();
    const results = await Promise.all([
      repository.activate(id, date, date, 'hash'),
      repository.activate(id, date, date, 'hash'),
    ]);
    expect(results.map((item) => item.kind)).toEqual(['activated', 'active']);
    expect(tx.users.create).toHaveBeenCalledTimes(1);
    expect(tx.tenant_registrations.update).toHaveBeenCalledTimes(1);
  });
});
