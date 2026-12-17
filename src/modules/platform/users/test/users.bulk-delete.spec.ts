import type { AvatarService } from '../../../auth/services/avatar.service.js';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import {
  UsersRepository,
  tenantUserScope,
  userSelect,
} from '../users.repository.js';
import { UsersService } from '../users.service.js';
import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';

// In-memory transaction rollback verifies batch orchestration, not PostgreSQL locks.
describe('Bulk user deletion without database', () => {
  const ids = [randomUUID(), randomUUID()];
  const tenants = [randomUUID(), randomUUID()].sort();
  const makeRows = () =>
    ids.map((id, i) => ({
      id,
      tenant_id: tenants[i],
      roles: { code: i ? 'ADMIN' : 'EDITOR' } as { code: string } | null,
      name: 'An',
      email: `${i}@example.com`,
      avatar_url: null,
      status: i ? 'INACTIVE' : 'ACTIVE',
      created_at: new Date(0),
      updated_at: new Date(0),
    }));
  let rows = makeRows();
  let failWrite = false;
  let changeTenant = false;
  let committed = false;
  let missingAfterLock = false;
  const tx = {
    $queryRaw: vi.fn(),
    users: { findMany: vi.fn(), updateMany: vi.fn() },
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
    failWrite = false;
    changeTenant = false;
    committed = false;
    missingAfterLock = false;
    tx.$queryRaw.mockResolvedValue([]);
    tx.users.findMany.mockImplementation(async () => {
      const result = structuredClone(rows);
      if (tx.$queryRaw.mock.calls.length && missingAfterLock)
        return result.slice(0, 1);
      if (tx.$queryRaw.mock.calls.length && changeTenant)
        result[0].tenant_id = randomUUID();
      return result;
    });
    tx.users.updateMany.mockImplementation(async () => {
      rows[0].status = 'DELETED';
      if (failWrite) throw new Error('write failed');
      rows.forEach((row) => {
        row.status = 'DELETED';
        row.updated_at = new Date();
      });
      return { count: rows.length };
    });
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

  it('locks all tenants then users in sorted order, preserves links and deletes both states across tenants', async () => {
    const before = structuredClone(rows);
    expect(await service.bulkDelete('platform', { ids })).toEqual({
      deletedCount: 2,
    });
    expect(transaction).toHaveBeenCalledTimes(1);
    const queries = tx.$queryRaw.mock.calls.map(([sql]) => sql.text);
    expect(queries[0]).toContain('tenant_registrations');
    expect(queries[1]).toContain('tenants');
    expect(queries[2]).toContain('ORDER BY "id" FOR UPDATE');
    expect(tx.$queryRaw.mock.calls[0][0].values).toEqual(tenants);
    expect(tx.users.findMany).toHaveBeenCalledWith({
      where: { AND: [tenantUserScope, { id: { in: ids } }] },
      select: userSelect,
    });
    expect(tx.users.updateMany).toHaveBeenCalledWith({
      where: { AND: [tenantUserScope, { id: { in: ids } }] },
      data: { status: 'DELETED', updated_at: expect.any(Date) },
    });
    rows.forEach((row, i) => {
      expect(row).toEqual({
        ...before[i],
        status: 'DELETED',
        updated_at: expect.any(Date),
      });
      expect(row.updated_at.getTime()).toBeGreaterThan(0);
    });
    expect(del).toHaveBeenCalledTimes(2);
  });

  it.each(['ADMIN', 'EDITOR', 'SUPPORT', null])('preserves tenant and role on bulk deletion for %s', async (role) => {
    rows[0].roles = role === null ? null : { code: role };
    const before = structuredClone(rows);
    await service.bulkDelete('platform', { ids });
    rows.forEach((row, i) => expect(row).toEqual({
      ...before[i], status: 'DELETED', updated_at: expect.any(Date),
    }));
  });

  it.each(['missing', 'outside-scope', 'disappeared', 'deleted'] as const)(
    'rejects %s without any write/cache cleanup',
    async (state) => {
      if (state === 'missing' || state === 'outside-scope')
        tx.users.findMany.mockResolvedValue([rows[0]]);
      if (state === 'disappeared') missingAfterLock = true;
      if (state === 'deleted') rows[1].status = 'DELETED';
      const before = structuredClone(rows);
      await expect(service.bulkDelete('platform', { ids })).rejects.toMatchObject({
        status: state === 'deleted' ? 409 : 404,
      });
      expect(rows).toEqual(before);
      expect(tx.users.updateMany).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    },
  );

  it('rolls back a failed write without cache cleanup or leaking internal errors', async () => {
    failWrite = true;
    const before = structuredClone(rows);
    await expect(service.bulkDelete('platform', { ids })).rejects.toThrow(
      'Unable to delete users.',
    );
    expect(rows).toEqual(before);
    expect(committed).toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it('retries stale tenant locks at most three times without writing', async () => {
    changeTenant = true;
    await expect(service.bulkDelete('platform', { ids })).rejects.toMatchObject({
      status: 409,
    });
    expect(transaction).toHaveBeenCalledTimes(3);
    expect(tx.users.updateMany).not.toHaveBeenCalled();
  });

  it('keeps successful commit and continues invalidation after Redis failure', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    del.mockRejectedValueOnce(new Error('Redis unavailable'));
    await expect(service.bulkDelete('platform', { ids })).resolves.toEqual({
      deletedCount: 2,
    });
    expect(rows.every((row) => row.status === 'DELETED')).toBe(true);
    expect(del).toHaveBeenNthCalledWith(2, `auth:identity:${ids[1]}`);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
