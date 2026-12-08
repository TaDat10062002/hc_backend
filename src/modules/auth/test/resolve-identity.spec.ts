import { Logger } from '@nestjs/common';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';

describe('AuthService.resolveIdentity', () => {
  const findIdentityById = vi.fn();
  const get = vi.fn();
  const set = vi.fn();
  const auth = new AuthService(
    { findIdentityById } as unknown as AuthRepository,
    { client: { get, set } } as unknown as RedisService,
  );
  const identity = { id: 'user-1', status: 'ACTIVE', permissions: {} };

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    findIdentityById.mockReset().mockResolvedValue(identity);
    get.mockReset().mockResolvedValue(null);
    set.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it('returns the cached identity without reading the database', async () => {
    get.mockResolvedValue(JSON.stringify(identity));
    const context = {};
    await expect(auth.resolveIdentity('user-1', context)).resolves.toEqual(
      identity,
    );
    expect(findIdentityById).not.toHaveBeenCalled();
    expect(context).toEqual({});
  });

  it('loads and caches the identity for 60 seconds on a miss', async () => {
    const context = {};
    await expect(auth.resolveIdentity('user-1', context)).resolves.toEqual(
      identity,
    );
    expect(set).toHaveBeenCalledWith(
      'auth:identity:user-1',
      JSON.stringify(identity),
      { EX: 60 },
    );
    expect(context).toEqual({ identityRefreshed: true });
  });

  it('treats a Redis read failure as a miss and ignores a write failure', async () => {
    get.mockRejectedValue(new Error('redis'));
    set.mockRejectedValue(new Error('redis'));
    await expect(auth.resolveIdentity('user-1')).resolves.toEqual(identity);
  });

  it('still syncs the session when the guard refreshed the cache first', async () => {
    const save = vi.fn((done: () => void) => done());
    const context = { session: { userId: 'user-1', save } } as never;
    await auth.resolveIdentity('user-1', context);
    get.mockResolvedValue(JSON.stringify({ ...identity, role: 'EDITOR' }));
    await auth.currentSession(context);
    expect(save).toHaveBeenCalledOnce();
    expect(context).toMatchObject({ session: { role: 'EDITOR' } });
  });

  it('answers 503 when the database fails', async () => {
    findIdentityById.mockRejectedValue(new Error('database'));
    await expect(auth.resolveIdentity('user-1')).rejects.toMatchObject({
      status: 503,
      response: { code: 'AUTHZ_IDENTITY_UNAVAILABLE' },
    });
  });

  it.each([null, { ...identity, status: 'INACTIVE' }])(
    'answers 401 for a missing or inactive account (%#)',
    async (user) => {
      findIdentityById.mockResolvedValue(user);
      await expect(auth.resolveIdentity('user-1')).rejects.toMatchObject({
        status: 401,
        response: { code: 'AUTH_INVALID_SESSION' },
      });
      expect(set).not.toHaveBeenCalled();
    },
  );
});
