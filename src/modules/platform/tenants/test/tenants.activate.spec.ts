import type { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { TenantsRepository } from '../tenants.repository.js';

describe('TenantsRepository.activate', () => {
  const findTenant = vi.fn();
  const update = vi.fn();
  const count = vi.fn();
  const updateMany = vi.fn();
  const tx = {
    $queryRaw: vi.fn(),
    tenants: { findUnique: findTenant, update },
    tenant_registrations: {
      findUnique: vi.fn().mockResolvedValue({ packages: { max_users: 2 } }),
    },
    users: { count, updateMany },
  };
  const repository = new TenantsRepository({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as unknown as PrismaService);

  beforeEach(() => {
    findTenant.mockReset().mockResolvedValue({ status: 'INACTIVE' });
    [update, count, updateMany].forEach((mock) => mock.mockReset());
  });

  it('keeps a tenant over its limit EXCEEDED and leaves users alone', async () => {
    count.mockResolvedValue(3);
    await repository.activate('id');
    expect(update.mock.calls[0][0].data.status).toBe('EXCEEDED');
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('activates a tenant within its limit and restores RETAINED users', async () => {
    count.mockResolvedValue(2);
    await repository.activate('id');
    expect(update.mock.calls[0][0].data.status).toBe('ACTIVE');
    expect(updateMany.mock.calls[0][0].where).toEqual({
      tenant_id: 'id',
      status: 'RETAINED',
    });
  });

  it.each([
    ['EXCEEDED', 'TENANT_EXCEEDED_ACTIVATION_NOT_ALLOWED'],
    ['DELETED', 'TENANT_STATUS_NOT_ALLOWED'],
  ])('refuses a %s tenant without writing', async (status, code) => {
    findTenant.mockResolvedValue({ status });
    await expect(repository.activate('id')).rejects.toMatchObject({
      response: { code },
    });
    expect(update).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
