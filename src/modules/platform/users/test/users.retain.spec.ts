import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { UsersRepository } from '../users.repository.js';

const scope = { tenantId: 'tenant', actorId: 'admin' };

describe('UsersRepository.retain', () => {
  const findTenant = vi.fn();
  const findMany = vi.fn();
  const updateMany = vi.fn();
  const tx = {
    $queryRaw: vi.fn(),
    tenants: { findUnique: findTenant },
    tenant_registrations: {
      findUnique: vi.fn().mockResolvedValue({ packages: { max_users: 3 } }),
    },
    users: { findMany, updateMany },
  };
  const repository = new UsersRepository({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as unknown as PrismaService);

  beforeEach(() => {
    findTenant.mockReset().mockResolvedValue({ status: 'EXCEEDED' });
    findMany.mockReset();
    updateMany.mockReset();
  });

  const found = (...statuses: string[]) =>
    findMany.mockResolvedValue(statuses.map((status) => ({ status })));
  const code = (value: string) => ({ response: { code: value } });

  it('replaces the selection, counting the ADMIN once', async () => {
    found('ACTIVE', 'RETAINED');
    await expect(
      repository.retain(scope, ['a', 'b', 'a', 'admin']),
    ).resolves.toEqual({ retainedCount: 2 });
    expect(updateMany.mock.calls.map(([arg]) => arg.data.status)).toEqual([
      'ACTIVE',
      'RETAINED',
    ]);
    expect(updateMany.mock.calls[1][0].where).toEqual({
      tenant_id: 'tenant',
      status: 'ACTIVE',
      id: { in: ['a', 'b'] },
    });
  });

  it('clears the selection with an empty array', async () => {
    found();
    await expect(repository.retain(scope, [])).resolves.toEqual({
      retainedCount: 0,
    });
  });

  it.each([
    ['USER_RETAINED_LIMIT_EXCEEDED', ['a', 'b', 'c'], ['ACTIVE', 'ACTIVE', 'ACTIVE']],
    ['USER_NOT_FOUND', ['a', 'b'], ['ACTIVE']],
    ['USER_STATUS_NOT_ALLOWED', ['a'], ['INACTIVE']],
    ['USER_STATUS_NOT_ALLOWED', ['a'], ['DELETED']],
  ])('rejects with %s without writing', async (error, ids, statuses) => {
    found(...statuses);
    await expect(repository.retain(scope, ids)).rejects.toMatchObject(
      code(error),
    );
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('rejects a tenant that is not EXCEEDED', async () => {
    findTenant.mockResolvedValue({ status: 'ACTIVE' });
    await expect(repository.retain(scope, [])).rejects.toMatchObject(
      code('USER_TENANT_NOT_EXCEEDED'),
    );
    expect(updateMany).not.toHaveBeenCalled();
  });
});
