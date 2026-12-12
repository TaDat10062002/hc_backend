import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import type { TenantRbacRepository } from '../tenant-rbac.repository.js';
import { TenantRbacService } from '../tenant-rbac.service.js';

const ctx = { actorId: 'actor', resolvedTenantId: 'tenant', platform: false };

function setup() {
  const store = new Map<string, string>();
  const client = {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    incr: vi.fn(async (key: string) => {
      store.set(key, String(Number(store.get(key) ?? 0) + 1));
    }),
  };
  const repository = {
    findTenantPermissions: vi.fn().mockResolvedValue([]),
    listRolesPage: vi.fn().mockResolvedValue([[], 0]),
    transaction: vi.fn().mockResolvedValue({ deletedCount: 1 }),
  };
  const service = new TenantRbacService(
    repository as unknown as TenantRbacRepository,
    { client } as unknown as RedisService,
  );
  return { service, repository, client };
}

describe('Tenant RBAC cache', () => {
  it('reads the database once until a role write invalidates it', async () => {
    const { service, repository } = setup();
    await service.list(ctx, {});
    await service.list(ctx, {});
    expect(repository.listRolesPage).toHaveBeenCalledTimes(1);
    await service.deleteMany(ctx, ['role']);
    await service.list(ctx, {});
    expect(repository.listRolesPage).toHaveBeenCalledTimes(2);
  });

  it('keeps entries separate per tenant', async () => {
    const { service, repository } = setup();
    await service.permissions(ctx);
    await service.permissions({ ...ctx, resolvedTenantId: 'other' });
    expect(repository.findTenantPermissions).toHaveBeenCalledTimes(2);
  });

  it('falls back to the database when Redis is unavailable', async () => {
    const { service, repository, client } = setup();
    client.get.mockRejectedValue(new Error('down'));
    client.incr.mockRejectedValue(new Error('down'));
    await expect(service.permissions(ctx)).resolves.toEqual({
      items: [],
      totalPermissions: 0,
    });
    await expect(service.deleteMany(ctx, ['role'])).resolves.toEqual({
      deletedCount: 1,
    });
    expect(repository.findTenantPermissions).toHaveBeenCalledTimes(1);
  });
});
