import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import type { TenantRbacRepository } from '../tenant-rbac.repository.js';
import { TenantRbacService } from '../tenant-rbac.service.js';

const rows = ['user', 'role', 'article'].map((group) => ({
  permission_code: `${group}.read`,
  group_code: group,
}));
const service = new TenantRbacService(
  {
    findTenantPermissions: async () => rows,
  } as unknown as TenantRbacRepository,
  {} as RedisService,
);
const validate = (code: string) =>
  service['validatePermissions']({} as never, 'tenant', [code]);

describe('Permissions assignable to a tenant role', () => {
  it('lists neither user nor role permissions', async () => {
    const { items, totalPermissions } = await service.permissions({
      actorId: 'admin',
      platform: false,
      resolvedTenantId: 'tenant',
    });
    expect(items.map((item) => item.code)).toEqual(['article.read']);
    expect(totalPermissions).toBe(1);
  });

  it('rejects user and role permissions on save', async () => {
    await expect(validate('article.read')).resolves.toBeUndefined();
    for (const code of ['user.read', 'role.read'])
      await expect(validate(code)).rejects.toMatchObject({
        response: { code: 'TENANT_RBAC_PERMISSION_NOT_ASSIGNABLE' },
      });
  });
});
