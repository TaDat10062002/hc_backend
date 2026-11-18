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
  const transaction = vi.fn(async (queries: unknown) => queries);
  const prisma = {
    tenant_registrations: { create, findMany, count, update, deleteMany },
    $transaction: transaction,
  } as unknown as PrismaService;
  const repository = new TenantRegistrationsRepository(prisma);

  beforeEach(() => {
    [create, findMany, count, update, deleteMany].forEach((mock) => mock.mockReset());
    transaction.mockImplementation(async (queries: unknown) => queries);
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

  it('searches current tenant email and package code or name before pagination', async () => {
    await repository.list(2, 5, undefined, 'PENDING', 'pro');
    const where = {
      status: 'PENDING',
      OR: [
        { tenants: { is: { email: { contains: 'pro', mode: 'insensitive' } } } },
        { packages: { is: { code: { contains: 'pro', mode: 'insensitive' } } } },
        { packages: { is: { name: { contains: 'pro', mode: 'insensitive' } } } },
      ],
    };
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 5, take: 5 }));
    expect(count).toHaveBeenCalledWith({ where });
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
        findUnique: vi.fn().mockResolvedValue({ id, status: 'PENDING', tenant_id: tenantId,
          tenants: { name: 'Acme', email: 'contact@acme.com' },
          packages: { code: 'PRO', package_permissions: [{ system_permissions: {
            code: 'user.read', name: 'Xem', description: 'Xem user', group_code: 'user', display_order: 10,
          } }] } }),
        update: vi.fn().mockResolvedValue({ id, status: 'ACTIVE' }),
      },
      roles: { findUnique: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx));
    const result = await repository.activate(id, started, ended, 'argon2-hash');
    expect(result.kind).toBe('activated');
    expect(tx.roles.findUnique).toHaveBeenCalledWith({ where: { code: 'ADMIN' }, select: { id: true } });
    expect(tx.users.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ email: 'contact@acme.com', name: 'Acme', tenant_id: tenantId, role_id: 'role-admin', password_hash: 'argon2-hash' }),
      select: expect.not.objectContaining({ password_hash: true }),
    }));
    expect(tx.tenant_permissions.createMany).toHaveBeenCalledWith({ data: [{
      tenant_id: tenantId, permission_code: 'user.read', name: 'Xem', description: 'Xem user', group_code: 'user', display_order: 10,
    }] });
    expect(tx.tenant_registrations.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id, status: 'PENDING' },
      data: { status: 'ACTIVE', started_at: started, ended_at: ended, updated_at: expect.any(Date) },
    }));

    tx.tenant_registrations.findUnique.mockResolvedValueOnce({ id, status: 'PENDING', tenant_id: tenantId,
      tenants: { name: 'Acme', email: 'contact@acme.com' }, packages: { code: 'PRO', package_permissions: [] } });
    tx.tenant_permissions.createMany.mockClear();
    expect((await repository.activate(id, started, ended, 'argon2-hash')).kind).toBe('activated');
    expect(tx.tenant_permissions.createMany).not.toHaveBeenCalled();
  });

  it('checks state after locking and does not write on missing or active registrations', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ id }]),
      tenant_registrations: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }) },
      users: { create: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx));
    const date = new Date();
    expect((await repository.activate(id, date, date, 'hash')).kind).toBe('missing');
    expect((await repository.activate(id, date, date, 'hash')).kind).toBe('active');
    expect(tx.users.create).not.toHaveBeenCalled();
  });

  it('rejects a failed permission write before updating the registration', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: { findUnique: vi.fn().mockResolvedValue({ id, status: 'PENDING', tenant_id: tenantId,
        tenants: { name: 'Acme', email: 'contact@acme.com' },
        packages: { code: 'PRO', package_permissions: [{ system_permissions: { code: 'user.read', name: 'Xem', description: 'Xem', group_code: 'user', display_order: 10 } }] },
      }), update: vi.fn() },
      roles: { findUnique: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: { createMany: vi.fn().mockRejectedValue(new Error('write failed')) },
    };
    transaction.mockImplementation(async (callback: unknown) =>
      (callback as (value: typeof tx) => Promise<unknown>)(tx));
    await expect(repository.activate(id, new Date(), new Date(), 'hash')).rejects.toThrow('write failed');
    expect(tx.tenant_registrations.update).not.toHaveBeenCalled();
  });

  it('allows only one activation when transactions are serialized by the row lock', async () => {
    let status = 'PENDING';
    let release = Promise.resolve();
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      tenant_registrations: {
        findUnique: vi.fn().mockImplementation(async () => ({ id, status, tenant_id: tenantId,
          tenants: { name: 'Acme', email: 'contact@acme.com' },
          packages: { code: 'PRO', package_permissions: [] },
        })),
        update: vi.fn().mockImplementation(async () => { status = 'ACTIVE'; return { id, status }; }),
      },
      roles: { findUnique: vi.fn().mockResolvedValue({ id: 'role-admin' }) },
      users: { create: vi.fn().mockResolvedValue({ id: 'admin-1' }) },
      tenant_permissions: { createMany: vi.fn() },
    };
    transaction.mockImplementation(async (callback: unknown) => {
      const previous = release;
      let done!: () => void;
      release = new Promise<void>((resolve) => { done = resolve; });
      await previous;
      try { return await (callback as (value: typeof tx) => Promise<unknown>)(tx); }
      finally { done(); }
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
