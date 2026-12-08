import { decodeTenantCursor, encodeTenantCursor } from '../utils/tenant-cursor.js';
import { TenantsRepository } from '../tenants.repository.js';
import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';

const id = '22222222-2222-4222-8222-222222222222';
const time = '2026-11-20T00:00:00.123456Z';
describe('Tenant cursor', () => {
  it('retains all six fractional digits, including sub-millisecond differences', () => {
    expect(decodeTenantCursor(encodeTenantCursor(time, id))).toEqual({
      v: 1,
      t: time,
      id,
    });
    expect(encodeTenantCursor(time, id)).not.toBe(
      encodeTenantCursor(time.replace('123456', '123457'), id),
    );
  });
  it.each([
    '',
    '!',
    'a'.repeat(513),
    ...[
      { v: 2, t: time, id },
      { v: 1, t: time, id: 'bad' },
      { v: 1, t: '2026-02-30T00:00:00.000000Z', id },
      { v: 1, t: time, id, extra: true },
      { v: 1, t: '2026-11-20T00:00:00.123Z', id },
    ].map((v) => Buffer.from(JSON.stringify(v)).toString('base64url')),
  ])('rejects malformed token %s', (token) => {
    expect(() => decodeTenantCursor(token)).toThrow('Invalid tenant cursor');
  });
  it('accepts existing microsecond cursors with Prisma pagination', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const repository = new TenantsRepository({
      tenants: { findMany: query },
    } as unknown as PrismaService);
    await repository.listActive(2, { v: 1, t: time, id });
    expect(query.mock.calls[0][0]).toEqual({
      where: { status: { in: ['ACTIVE', 'EXCEEDED'] } },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      cursor: { id },
      skip: 1,
      take: 3,
    });
    await repository.listActive(100);
    expect(query.mock.calls[1][0].take).toBe(101);
  });
});
