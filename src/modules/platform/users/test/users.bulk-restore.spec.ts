import type { AvatarService } from '../../../auth/services/avatar.service.js';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import { UsersRepository } from '../users.repository.js';
import { UsersService } from '../users.service.js';
import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';

// Stateful mock checks visibility of earlier batch writes and rollback. It does
// not emulate PostgreSQL locking, isolation, RLS, or the partial unique index.
describe('Bulk restore to ACTIVE without database', () => {
  const ids = [randomUUID(), randomUUID()];
  const tenantIds = [randomUUID(), randomUUID()].sort();
  const makeRows = () =>
    ids.map((id, i) => ({
      id,
      tenant_id: tenantIds[i],
      roles: { code: 'EDITOR' } as { code: string } | null,
      name: 'An',
      email: `${i}@example.com`,
      avatar_url: null,
      status: 'DELETED',
      created_at: new Date(0),
      updated_at: new Date(0),
    }));
  let rows = makeRows();
  let committed = false;
  let failAt = 0;
  const tx = {
    $queryRaw: vi.fn(),
    users: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
    },
    tenants: { findUnique: vi.fn() },
    tenant_registrations: { findUnique: vi.fn() },
    packages: { findUnique: vi.fn() },
  };
  const transaction = vi.fn();
  const repository = new UsersRepository({
    $transaction: transaction,
  } as unknown as PrismaService);
  const del = vi.fn();
  const service = new UsersService(
    repository,
    { client: { del, incr: vi.fn(async () => 1) } } as unknown as RedisService, { toUrl: (value: string | null) => value } as unknown as AvatarService
  );

  beforeEach(() => {
    vi.resetAllMocks();
    rows = makeRows();
    committed = false;
    failAt = 0;
    tx.$queryRaw.mockResolvedValue([]);
    tx.users.findMany.mockImplementation(async () => structuredClone(rows));
    tx.users.count.mockImplementation(
      async ({ where }) =>
        rows.filter(
          (row) =>
            row.tenant_id === where.tenant_id && row.status !== 'DELETED',
        ).length,
    );
    tx.users.findFirst.mockImplementation(
      async ({ where }) =>
        rows.find(
          (row) =>
            row.tenant_id === where.tenant_id &&
            row.status === 'ACTIVE' &&
            row.roles?.code === 'ADMIN' &&
            row.id !== where.id?.not,
        ) ?? null,
    );
    tx.users.update.mockImplementation(async ({ where, data }) => {
      const row = rows.find((row) => row.id === where.id)!;
      Object.assign(row, data);
      if (failAt && tx.users.update.mock.calls.length === failAt)
        throw new Error('private-write');
      return structuredClone(row);
    });
    tx.tenants.findUnique.mockResolvedValue({ status: 'ACTIVE' });
    tx.tenant_registrations.findUnique.mockResolvedValue({
      status: 'ACTIVE',
      package_id: randomUUID(),
    });
    tx.packages.findUnique.mockResolvedValue({ max_users: 2 });
    transaction.mockImplementation(async (callback) => {
      const snapshot = structuredClone(rows);
      try {
        const result = await callback(tx);
        committed = true;
        return result;
      } catch (error) {
        rows = snapshot;
        throw error;
      }
    });
    del.mockImplementation(async () => {
      expect(committed).toBe(true);
      return 1;
    });
  });

  it.each([false, true])(
    'restores users to ACTIVE and preserves links (same tenant: %s)',
    async (sameTenant) => {
      if (sameTenant) rows[1].tenant_id = rows[0].tenant_id;
      const before = structuredClone(rows);
      expect(await service.bulkRestore('platform', { ids })).toEqual({
        restoredCount: 2,
      });
      expect(transaction).toHaveBeenCalledTimes(1);
      rows.forEach((row, i) =>
        expect(row).toEqual({
          ...before[i],
          status: 'ACTIVE',
          updated_at: expect.any(Date),
        }),
      );
      expect(del).toHaveBeenCalledTimes(2);
      const sql = tx.$queryRaw.mock.calls
        .slice(0, 3)
        .map(([query]) => query.text);
      expect(sql[0]).toContain('tenant_registrations');
      expect(sql[1]).toContain('tenants');
      expect(sql[2]).toContain('ORDER BY "id" FOR UPDATE');
    },
  );

  it.each(['ADMIN', 'EDITOR', 'SUPPORT', null])('preserves tenant and role on bulk restore for %s', async (role) => {
    rows[0].roles = role === null ? null : { code: role };
    const before = structuredClone(rows);
    await service.bulkRestore('platform', { ids });
    rows.forEach((row, i) => expect(row).toEqual({
      ...before[i], status: 'ACTIVE', updated_at: expect.any(Date),
    }));
  });

  it('counts the entire batch against capacity and rolls back the first restore', async () => {
    rows[1].tenant_id = rows[0].tenant_id;
    tx.packages.findUnique.mockResolvedValue({ max_users: 1 });
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(tx.users.update).toHaveBeenCalledTimes(1);
    expect(rows.every((row) => row.status === 'DELETED')).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it('rejects two DELETED ADMINs from one tenant and rolls back the first', async () => {
    rows[1].tenant_id = rows[0].tenant_id;
    rows.forEach((row) => {
      row.roles!.code = 'ADMIN';
    });
    await expect(service.bulkRestore('platform', { ids })).rejects.toThrow(
      'ACTIVE ADMIN',
    );
    expect(tx.users.update).toHaveBeenCalledTimes(1);
    expect(rows.every((row) => row.status === 'DELETED')).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it('rejects an existing ACTIVE ADMIN', async () => {
    rows[0].roles!.code = 'ADMIN';
    tx.users.findFirst.mockResolvedValue({ id: randomUUID() });
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it.each(['ACTIVE', 'INACTIVE'])(
    'rejects %s users before any write',
    async (status) => {
      rows[1].status = status;
      await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject(
        { status: 409 },
      );
      expect(tx.users.update).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'returns 404 for a missing/out-of-scope user (after lock: %s)',
    async (afterLock) => {
      if (afterLock)
        tx.users.findMany
          .mockResolvedValueOnce(structuredClone(rows))
          .mockResolvedValue([rows[0]]);
      else tx.users.findMany.mockResolvedValue([rows[0]]);
      await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject(
        { status: 404 },
      );
      expect(tx.users.update).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    },
  );

  it.each([
    'missing-tenant',
    'inactive-tenant',
    'deleted-tenant',
    'missing-registration',
    'pending-registration',
    'missing-package',
    'full',
  ] as const)('rejects %s', async (state) => {
    if (state === 'missing-tenant')
      tx.tenants.findUnique.mockResolvedValue(null);
    if (state === 'inactive-tenant')
      tx.tenants.findUnique.mockResolvedValue({ status: 'INACTIVE' });
    if (state === 'deleted-tenant')
      tx.tenants.findUnique.mockResolvedValue({ status: 'DELETED' });
    if (state === 'missing-registration')
      tx.tenant_registrations.findUnique.mockResolvedValue(null);
    if (state === 'pending-registration')
      tx.tenant_registrations.findUnique.mockResolvedValue({
        status: 'PENDING',
      });
    if (state === 'missing-package')
      tx.packages.findUnique.mockResolvedValue(null);
    if (state === 'full') tx.users.count.mockResolvedValue(2);
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: state === 'missing-tenant' ? 404 : 409,
    });
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it('rolls back other tenants when a later tenant fails admission', async () => {
    tx.tenants.findUnique
      .mockResolvedValueOnce({ status: 'ACTIVE' })
      .mockResolvedValueOnce({ status: 'INACTIVE' });
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(tx.users.update).toHaveBeenCalledTimes(1);
    expect(rows.every((row) => row.status === 'DELETED')).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it('rolls back both writes on a later write error, hiding internal arguments', async () => {
    failAt = 2;
    await expect(service.bulkRestore('platform', { ids })).rejects.toThrow(
      'Unable to restore users.',
    );
    expect(rows.every((row) => row.status === 'DELETED')).toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it('retries stale tenant locks three times, without writing', async () => {
    let reads = 0;
    tx.users.findMany.mockImplementation(async () => {
      const result = structuredClone(rows);
      if (++reads % 2 === 0) result[0].tenant_id = randomUUID();
      return result;
    });
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(transaction).toHaveBeenCalledTimes(3);
    expect(tx.users.update).not.toHaveBeenCalled();
  });

  it('maps the ADMIN unique constraint to 409', async () => {
    tx.users.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('private-write', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(service.bulkRestore('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(del).not.toHaveBeenCalled();
  });

  it('continues identity invalidation when Redis fails after commit', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    del.mockRejectedValueOnce(new Error('redis down'));
    await expect(service.bulkRestore('platform', { ids })).resolves.toEqual({
      restoredCount: 2,
    });
    expect(del).toHaveBeenNthCalledWith(2, `auth:identity:${ids[1]}`);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
