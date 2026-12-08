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
});
