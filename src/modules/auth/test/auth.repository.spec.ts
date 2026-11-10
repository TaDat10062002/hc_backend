import type { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { AuthRepository } from '../auth.repository.js';

describe('AuthRepository identity', () => {
  const findUnique = vi.fn();
  const findMany = vi
    .fn()
    .mockResolvedValue([
      { code: 'article.create' },
      { code: 'article.publish' },
    ]);
  const repository = new AuthRepository({
    users: { findUnique },
    permissions: { findMany },
  } as unknown as PrismaService);

  it.each(['SUPERADMIN', 'ADMIN', 'EDITOR', null])(
    'returns role code %s with the tenant',
    async (role) => {
      findUnique.mockResolvedValue({
        id: 'user-1',
        tenant_id: 'tenant-1',
        roles: role
          ? {
              code: role,
              role_permissions: [{ permissions: { code: 'article.create' } }],
            }
          : null,
      });
      await expect(repository.findIdentityById('user-1')).resolves.toEqual({
        id: 'user-1',
        tenant_id: 'tenant-1',
        tenantId: 'tenant-1',
        role,
        permissions: {
          'article.create': role !== null,
          'article.publish': false,
        },
      });
    },
  );

  it('returns null for a missing user', async () => {
    findUnique.mockResolvedValue(null);
    await expect(repository.findIdentityById('missing')).resolves.toBeNull();
  });
});
