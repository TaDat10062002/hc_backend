import { AuthService } from '../../../auth/auth.service.js';
import type { AuthRepository } from '../../../auth/auth.repository.js';
import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { decodeRoleCursor, encodeRoleCursor } from '../utils/role-cursor.js';
import { TenantRbacService } from '../tenant-rbac.service.js';
import { TenantRbacRepository } from '../tenant-rbac.repository.js';
import { Prisma } from '../../../../generated/prisma/client.js';
import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
describe('RBAC cursor and cache failures', () => {
  it('bounds serialization retries to three attempts', async () => {
    const db = {
      $transaction: vi.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Conflict', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      ),
    };
    const rbac = new TenantRbacService(
      new TenantRbacRepository(db as unknown as PrismaService),
      {} as RedisService,
    );
    await expect(
      rbac.create(
        { actorId: 'admin', platform: false, resolvedTenantId: 'tenant' },
        { code: 'TEST', name: 'Test', permissionCodes: [] },
      ),
    ).rejects.toThrow('Please retry');
    expect(db.$transaction).toHaveBeenCalledTimes(3);
  });
  it('rejects cursor tenant/search/version/timestamp/encoding errors', () => {
    const c = {
      v: 1 as const,
      tenantId: 'tenant',
      search: '',
      timestamp: '2026-01-01T00:00:00.123456Z',
      id: '11111111-1111-4111-8111-111111111111',
    };
    expect(decodeRoleCursor(encodeRoleCursor(c), 'tenant', '')).toEqual(c);
    for (const value of [
      { ...c, v: 2 },
      { ...c, tenantId: 'other' },
      { ...c, search: 'other' },
      { ...c, timestamp: '2026-02-30T00:00:00.123456Z' },
      { ...c, id: 'bad' },
    ])
      expect(() =>
        decodeRoleCursor(
          Buffer.from(JSON.stringify(value)).toString('base64url'),
          'tenant',
          '',
        ),
      ).toThrow();
    for (const token of ['', 'x'.repeat(2049), '%%%%', 'null'])
      expect(() => decodeRoleCursor(token, 'tenant', '')).toThrow();
  });
  it('fails closed on database errors despite stale Redis data', async () => {
    const error = new Error('Database unavailable');
    const repo = { findIdentityById: vi.fn().mockRejectedValue(error) };
    const redis = {
      client: {
        get: vi
          .fn()
          .mockResolvedValue(JSON.stringify({ permissions: { OLD: true } })),
        set: vi.fn(),
      },
    };
    const service = new AuthService(
      repo as unknown as AuthRepository,
      redis as unknown as RedisService,
    );
    await expect(service.cachedCurrentUser('user')).rejects.toBe(error);
    expect(redis.client.get).not.toHaveBeenCalled();
    expect(redis.client.set).not.toHaveBeenCalled();
  });
  it('continues invalidation after each Redis error following commit', async () => {
    const repo = {
      transaction: vi.fn().mockResolvedValue({
        data: { assignedCount: 2 },
        affected: ['a', 'b'],
      }),
    };
    const redis = {
      client: {
        del: vi.fn().mockRejectedValue(new Error('down')),
        incr: vi.fn().mockRejectedValue(new Error('down')),
      },
    };
    const service = new TenantRbacService(
      repo as unknown as TenantRbacRepository,
      redis as unknown as RedisService,
    );
    await expect(
      service.bulk(
        { actorId: 'admin', platform: false, resolvedTenantId: 'tenant' },
        { role_id: 'role', user_ids: ['a', 'b'] },
        false,
      ),
    ).resolves.toEqual({ assignedCount: 2 });
    expect(redis.client.del).toHaveBeenCalledTimes(2);
    expect(redis.client.incr).toHaveBeenCalledOnce();
  });
});
