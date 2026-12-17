import { hash, verify } from 'argon2';
import { UnauthorizedException } from '@nestjs/common';
import type { Session, SessionData } from 'express-session';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';
import type { AvatarService } from '../services/avatar.service.js';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';

describe('AuthService', () => {
  const findByEmail = vi.fn();
  const findIdentityById = vi.fn();
  const findById = vi.fn();
  const updateProfile = vi.fn();
  const updatePassword = vi.fn();
  const get = vi.fn();
  const set = vi.fn();
  const del = vi.fn();
  const incr = vi.fn();
  const store = vi.fn();
  const discard = vi.fn();
  const auth = new AuthService(
    {
      findByEmail,
      findIdentityById,
      findById,
      updateProfile,
      updatePassword,
    } as unknown as AuthRepository,
    { client: { get, set, del, incr } } as unknown as RedisService,
    {
      store,
      discard,
      toUrl: (v: string | null) => v,
    } as unknown as AvatarService,
  );
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hash('Correct-Pass-1!x');
  });

  beforeEach(() => {
    findByEmail.mockReset();
    findIdentityById.mockReset();
    get.mockReset();
    set.mockReset();
    del.mockReset();
    incr.mockReset();
    findById.mockReset();
    updateProfile.mockReset();
    updatePassword.mockReset();
    store.mockReset();
    discard.mockReset();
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
    get.mockResolvedValue(null);
    vi.spyOn(auth, 'currentUser').mockResolvedValue(identity);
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

  it('loads identity from the database on cache miss and from cache on cache hit', async () => {
    const identity = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE',
      role: null,
      tenant_id: null,
      tenantId: null,
      permissions: {},
    };
    findIdentityById.mockResolvedValue(identity);
    get
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(JSON.stringify(identity));
    const session = {
      userId: identity.id,
      save: (callback: (error?: Error) => void) => callback(),
    } as unknown as Session & Partial<SessionData>;

    await expect(auth.currentSession({ session })).resolves.toEqual(identity);
    await expect(auth.currentSession({ session })).resolves.toEqual(identity);
    expect(findIdentityById).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledWith(
      'auth:identity:user-1',
      JSON.stringify(identity),
      { EX: 60 },
    );
  });

  it('does not cache an inactive or missing account', async () => {
    get.mockResolvedValue(null);
    findIdentityById.mockResolvedValue(null);
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    await expect(auth.currentSession({ session })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(set).not.toHaveBeenCalled();
  });

  it('updates only the session user and invalidates their cached profile', async () => {
    const identity = { id: 'user-1', status: 'ACTIVE', name: 'New name' };
    findIdentityById.mockResolvedValue(identity);
    updateProfile.mockResolvedValue({ count: 1 });
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    await expect(
      auth.updateProfile(
        { session },
        { name: 'New name', remove_avatar: true },
      ),
    ).resolves.toEqual(identity);
    expect(updateProfile).toHaveBeenCalledWith('user-1', {
      name: 'New name',
      avatar_url: null,
    });
    expect(discard).toHaveBeenCalledWith(undefined);
    expect(del).toHaveBeenCalledWith('auth:identity:user-1');
    expect(incr).toHaveBeenCalledExactlyOnceWith('users:cache:version');
    findIdentityById.mockResolvedValue({ ...identity, id: 'other' });
    await expect(
      auth.updateProfile({ session }, { name: 'No' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updateProfile).toHaveBeenCalledOnce();
    expect(incr).toHaveBeenCalledTimes(1);
  });

  it('stores a new avatar, saves its URL and removes the old object', async () => {
    findIdentityById.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      avatar_url: 'https://x/old.png',
    });
    store.mockResolvedValue('tenants/t/users/u/new.png');
    updateProfile.mockResolvedValue({ count: 1 });
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    const file = { buffer: Buffer.alloc(1), size: 1, mimetype: 'image/png' };
    await auth.updateProfile({ session }, { file });
    expect(updateProfile).toHaveBeenCalledWith('user-1', {
      name: undefined,
      avatar_url: 'tenants/t/users/u/new.png',
    });
    expect(discard).toHaveBeenCalledWith('https://x/old.png');
  });

  it('keeps the profile unchanged when the avatar is rejected', async () => {
    findIdentityById.mockResolvedValue({ id: 'user-1', status: 'ACTIVE' });
    store.mockRejectedValue(new Error('too large'));
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    const file = { buffer: Buffer.alloc(1), size: 1, mimetype: 'image/png' };
    await expect(
      auth.updateProfile({ session }, { name: 'X', file }),
    ).rejects.toThrow('too large');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('removes the freshly stored avatar when the profile write fails', async () => {
    findIdentityById.mockResolvedValue({ id: 'user-1', status: 'ACTIVE' });
    store.mockResolvedValue('tenants/t/users/u/new.png');
    updateProfile.mockResolvedValue({ count: 0 });
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    const file = { buffer: Buffer.alloc(1), size: 1, mimetype: 'image/png' };
    await expect(
      auth.updateProfile({ session }, { file }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(discard).toHaveBeenCalledWith('tenants/t/users/u/new.png');
    expect(incr).not.toHaveBeenCalled();
  });

  it('does not invalidate users cache when the profile write changes nothing', async () => {
    findIdentityById.mockResolvedValue({ id: 'user-1', status: 'ACTIVE' });
    updateProfile.mockResolvedValue({ count: 0 });
    const session = { userId: 'user-1' } as Session & Partial<SessionData>;
    await expect(
      auth.updateProfile({ session }, { name: 'New' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(incr).not.toHaveBeenCalled();
  });

  it('returns the updated profile from /me after invalidating a cached identity', async () => {
    const identity = {
      id: 'user-1',
      status: 'ACTIVE',
      name: 'Updated',
      avatar_url: null,
      tenantId: null,
      role: null,
      permissions: {},
    };
    findIdentityById.mockResolvedValue(identity);
    updateProfile.mockResolvedValue({ count: 1 });
    get.mockResolvedValue(null);
    const session = {
      userId: 'user-1',
      save: (callback: (error?: Error) => void) => callback(),
    } as unknown as Session & Partial<SessionData>;
    await auth.updateProfile(
      { session },
      { name: 'Updated', remove_avatar: true },
    );
    await expect(auth.currentSession({ session })).resolves.toMatchObject({
      name: 'Updated',
      avatar_url: null,
    });
    expect(del).toHaveBeenCalledWith('auth:identity:user-1');
  });

  it('changes the session user password and destroys the current session', async () => {
    findById.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: passwordHash,
    });
    updatePassword.mockResolvedValue({ count: 1 });
    const destroy = vi.fn((callback: (error?: Error) => void) => callback());
    const session = { userId: 'user-1', destroy } as unknown as Session &
      Partial<SessionData>;
    await expect(
      auth.updatePassword({ session }, 'wrong', 'New-Password-Long-1!'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updatePassword).not.toHaveBeenCalled();
    await auth.updatePassword(
      { session },
      'Correct-Pass-1!x',
      'New-Password-Long-1!',
    );
    expect(updatePassword).toHaveBeenCalledWith(
      'user-1',
      passwordHash,
      expect.any(String),
    );
    expect(destroy).toHaveBeenCalledOnce();
    findById.mockResolvedValue({
      id: 'other',
      status: 'ACTIVE',
      password_hash: passwordHash,
    });
    await expect(
      auth.updatePassword(
        { session },
        'Correct-Pass-1!x',
        'New-Password-Long-1!',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(updatePassword).toHaveBeenCalledOnce();
  });

  it('requires a new login with the changed password after destroying the old session', async () => {
    const user = {
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: passwordHash,
    };
    findById.mockResolvedValue(user);
    findByEmail.mockImplementation(async () => user);
    updatePassword.mockImplementation(async (_id, _previous, next) => {
      user.password_hash = next;
      return { count: 1 };
    });
    const session = {
      userId: 'user-1',
      destroy: (callback: (error?: Error) => void) => {
        session.userId = '';
        callback();
      },
    } as unknown as Session & Partial<SessionData>;
    await auth.updatePassword(
      { session },
      'Correct-Pass-1!x',
      'New-Password-Long-1!',
    );
    await expect(auth.currentSession({ session })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      auth.authenticate('user@example.com', 'Correct-Pass-1!x'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      auth.authenticate('user@example.com', 'New-Password-Long-1!'),
    ).resolves.toBe('user-1');
    expect(await verify(user.password_hash, 'New-Password-Long-1!')).toBe(true);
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
      auth.authenticate('user@example.com', 'Correct-Pass-1!x'),
    ).resolves.toBe('user-1');
  });

  it('rejects incorrect credentials and unknown accounts', async () => {
    findByEmail.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: passwordHash,
    });
    await expect(
      auth.authenticate('user@example.com', 'wrong'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    findByEmail.mockResolvedValue(null);
    await expect(
      auth.authenticate('missing@example.com', 'Correct-Pass-1!x'),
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
