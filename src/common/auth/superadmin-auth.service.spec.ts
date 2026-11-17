import { SuperadminAuthService } from './superadmin-auth.service.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';

describe('SuperadminAuthService', () => {
  const findUnique = vi.fn();
  const service = new SuperadminAuthService({
    users: { findUnique },
  } as unknown as PrismaService);

  beforeEach(() => findUnique.mockReset());

  it('returns 401 for missing session user and inactive or missing accounts', async () => {
    await expect(service.authorize(undefined, 'tenants')).rejects.toMatchObject(
      { status: 401 },
    );
    expect(findUnique).not.toHaveBeenCalled();
    findUnique.mockResolvedValueOnce(null);
    await expect(service.authorize('user-1', 'tenants')).rejects.toMatchObject({
      status: 401,
    });
    for (const status of ['INACTIVE', 'DELETED']) {
      findUnique.mockResolvedValueOnce({
        status,
        roles: { code: 'SUPERADMIN' },
      });
      await expect(
        service.authorize('user-1', 'tenants'),
      ).rejects.toMatchObject({ status: 401 });
    }
  });

  it('returns 403 for a null or non-SUPERADMIN current role', async () => {
    for (const roles of [null, { code: 'ADMIN' }]) {
      findUnique.mockResolvedValueOnce({ status: 'ACTIVE', roles });
      await expect(
        service.authorize('user-1', 'tenants'),
      ).rejects.toMatchObject({ status: 403 });
    }
  });

  it('uses the current database role, including when the session role is stale', async () => {
    findUnique.mockResolvedValueOnce({
      status: 'ACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    await expect(
      service.authorize('user-1', 'tenants'),
    ).resolves.toBeUndefined();
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { status: true, roles: { select: { code: true } } },
    });
    findUnique.mockResolvedValueOnce({
      status: 'ACTIVE',
      roles: { code: 'EDITOR' },
    });
    await expect(service.authorize('user-1', 'tenants')).rejects.toMatchObject({
      status: 403,
    });
  });
});
