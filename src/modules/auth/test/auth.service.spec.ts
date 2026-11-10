import { hash } from 'argon2';
import { UnauthorizedException } from '@nestjs/common';
import type { Session, SessionData } from 'express-session';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';
import type { RedisService } from '../../redis/redis.service.js';

describe('AuthService', () => {
  const findByEmail = vi.fn();
  const findIdentityById = vi.fn();
  const get = vi.fn();
  const set = vi.fn();
  const auth = new AuthService({
    findByEmail,
    findIdentityById,
  } as unknown as AuthRepository, { client: { get, set } } as unknown as RedisService);
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hash('correct-password');
  });

  beforeEach(() => {
    findByEmail.mockReset();
    findIdentityById.mockReset();
    get.mockReset();
    set.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores the identity on the replacement session after regeneration', async () => {
    const identity = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE' as const,
      role: null,
      tenant_id: null,
      tenantId: null,
      permissions: { 'article.create': false },
    };
    vi.spyOn(auth, 'authenticate').mockResolvedValue(identity.id);
    vi.spyOn(auth, 'currentUser').mockResolvedValue(identity);
    const save = vi.fn((callback: (error?: Error) => void) => callback());
    const replacement = { save } as unknown as Session & Partial<SessionData>;
    const context = { session: {} as Session & Partial<SessionData> };
    const oldSession = context.session;
    oldSession.regenerate = vi.fn((callback: (error?: Error) => void) => {
      context.session = replacement;
      callback();
      return oldSession;
    });

    await expect(
      auth.login(identity.email, 'password', context),
    ).resolves.toEqual(identity);
    expect(replacement.userId).toBe(identity.id);
    expect(replacement.permissions).toEqual(identity.permissions);
    expect(replacement.tenantId).toBeNull();
    expect(replacement.role).toBeNull();
    expect(oldSession.userId).toBeUndefined();
    expect(save).toHaveBeenCalledOnce();
  });

  it('returns current permissions and refreshes the session on /me', async () => {
    const identity = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE' as const,
      tenant_id: 'tenant-1',
      tenantId: 'tenant-1',
      role: 'EDITOR',
      permissions: { 'article.create': true, 'article.publish': false },
    };
    vi.spyOn(auth, 'cachedCurrentUser').mockResolvedValue(identity);
    const session = {
      userId: 'user-1',
      tenantId: null,
      role: null,
      permissions: {},
      save: (callback: (error?: Error) => void) => callback(),
    } as unknown as Session & Partial<SessionData>;
    await expect(auth.currentSession({ session })).resolves.toEqual(identity);
    expect(session).toMatchObject({
      tenantId: 'tenant-1',
      role: 'EDITOR',
      permissions: identity.permissions,
    });
  });

  it('loads /me from the database on a cache miss and reuses the cached identity', async () => {
    const identity = {
      id: 'user-1', email: 'user@example.com', name: 'User', status: 'ACTIVE',
      role: null, tenant_id: null, tenantId: null, permissions: {},
    };
    findIdentityById.mockResolvedValue(identity);
    get.mockResolvedValueOnce(null).mockResolvedValueOnce(JSON.stringify(identity));
    const session = {
      userId: identity.id,
      save: (callback: (error?: Error) => void) => callback(),
    } as unknown as Session & Partial<SessionData>;

    await expect(auth.currentSession({ session })).resolves.toEqual(identity);
    await expect(auth.currentSession({ session })).resolves.toEqual(identity);
    expect(findIdentityById).toHaveBeenCalledOnce();
    expect(set).toHaveBeenCalledWith('auth:identity:user-1', JSON.stringify(identity), { EX: 60 });
  });

  it('does not cache an inactive or missing account', async () => {
    get.mockResolvedValue(null);
    findIdentityById.mockResolvedValue(null);
    await expect(auth.cachedCurrentUser('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(set).not.toHaveBeenCalled();
  });

  it('propagates session store errors rather than completing login', async () => {
    vi.spyOn(auth, 'authenticate').mockResolvedValue('user-1');
    vi.spyOn(auth, 'currentUser').mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE',
      tenant_id: null,
      tenantId: null,
      role: null,
      permissions: {},
    });
    const error = new Error('Session store unavailable');
    const session = {
      regenerate: (callback: (error?: Error) => void) => callback(error),
    } as unknown as Session & Partial<SessionData>;
    await expect(
      auth.login('user@example.com', 'password', { session }),
    ).rejects.toBe(error);
  });

  it('accepts a valid password for an active account', async () => {
    findByEmail.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: passwordHash,
    });
    await expect(
      auth.authenticate('user@example.com', 'correct-password'),
    ).resolves.toBe('user-1');
  });

  it('rejects incorrect credentials and inactive accounts', async () => {
    findByEmail.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: passwordHash,
    });
    await expect(
      auth.authenticate('user@example.com', 'wrong'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    findByEmail.mockResolvedValue({
      id: 'user-1',
      status: 'INACTIVE',
      password_hash: passwordHash,
    });
    await expect(
      auth.authenticate('user@example.com', 'correct-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    findByEmail.mockResolvedValue(null);
    await expect(
      auth.authenticate('missing@example.com', 'correct-password'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('returns the current stored role and tenant, including null values', async () => {
    const user = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE',
      role: null,
      tenant_id: null,
    };
    findIdentityById.mockResolvedValue(user);
    await expect(auth.currentUser('user-1')).resolves.toEqual(user);
    expect(findIdentityById).toHaveBeenCalledWith('user-1');
  });
});
