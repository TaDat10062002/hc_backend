import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { TenantRegistrationsRepository } from '../tenant-registrations.repository.js';
import { TenantRegistrationsService } from '../tenant-registrations.service.js';

describe('TenantRegistrationsService', () => {
  it('invalidates the tenant cache after a package change', async () => {
    const incr = vi.fn();
    const service = new TenantRegistrationsService(
      {
        changePackage: vi.fn().mockResolvedValue({ tenants: {}, packages: {} }),
      } as unknown as TenantRegistrationsRepository,
      { client: { incr } } as unknown as RedisService,
    );
    await service.changePackage('id', 'HC_FREE');
    expect(incr).toHaveBeenCalledWith('tenants:cache:version');
  });

  it('invalidates caches only when an expired package was actually downgraded', async () => {
    const incr = vi.fn();
    const changePackage = vi.fn().mockResolvedValueOnce(null);
    const service = new TenantRegistrationsService(
      { changePackage } as unknown as TenantRegistrationsRepository,
      { client: { incr } } as unknown as RedisService,
    );
    await service.downgradeExpired('id');
    expect(incr).not.toHaveBeenCalled();
    changePackage.mockResolvedValueOnce({ id: 'id' });
    await service.downgradeExpired('id');
    expect(changePackage).toHaveBeenLastCalledWith('id', 'HC_FREE', undefined, expect.any(Date));
    expect(incr.mock.calls.flat()).toEqual([
      'tenant-registrations:cache:version',
      'tenants:cache:version',
      'users:cache:version',
      'tenant-rbac:cache:version',
    ]);
  });
});
