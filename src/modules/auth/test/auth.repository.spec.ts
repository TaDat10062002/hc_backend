import type { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { AuthRepository } from '../auth.repository.js';

describe('AuthRepository identity', () => {
  const findUnique = vi.fn();
  const repository = new AuthRepository({
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ users: { findUnique } }),
    users: { findUnique },
  } as unknown as PrismaService);

  it.each(['SUPERADMIN', 'ADMIN', 'EDITOR', null])(
    'returns role code %s with the tenant',
    async (role) => {
      findUnique.mockResolvedValue({
        id: 'user-1',
        tenant_id: 'tenant-1',
        roles: role ? { code: role } : null,
      });
      await expect(repository.findIdentityById('user-1')).resolves.toEqual({
        id: 'user-1',
        tenant_id: 'tenant-1',
        tenantId: 'tenant-1',
        tenantName: null,
        tenantStatus: null,
        role,
        permissions: {},
      });
    },
  );

  it('returns null for a missing user', async () => {
    findUnique.mockResolvedValue(null);
    await expect(repository.findIdentityById('missing')).resolves.toBeNull();
  });

  it('loads ADMIN permissions from tenant_permissions and other roles from role_permissions ∩ tenant_permissions', async () => {
    const user = {
      id: 'user-1',
      tenant_id: 'tenant-1',
      roles: {
        code: 'SUPPORT',
        tenant_id: 'tenant-1',
        role_permissions: [{ code: 'A' }, { code: 'B' }],
      },
      tenants: {
        tenant_permissions: [
          { permission_code: 'B' },
          { permission_code: 'C' },
        ],
      },
    };
    findUnique.mockResolvedValue(user);
    expect((await repository.findIdentityById('user-1'))?.permissions).toEqual({
      B: true,
    });
    findUnique.mockResolvedValue({
      ...user,
      roles: { ...user.roles, code: 'ADMIN', tenant_id: null },
    });
    expect((await repository.findIdentityById('user-1'))?.permissions).toEqual({
      B: true,
      C: true,
    });
    findUnique.mockResolvedValue({
      ...user,
      roles: { ...user.roles, tenant_id: 'other' },
    });
    expect((await repository.findIdentityById('user-1'))?.permissions).toEqual(
      {},
    );
  });
});
