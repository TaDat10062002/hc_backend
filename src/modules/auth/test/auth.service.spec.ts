import { hash } from 'argon2';
import { UnauthorizedException } from '@nestjs/common';
import type { Session, SessionData } from 'express-session';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';

describe('AuthService', () => {
  const findByEmail = vi.fn();
  const findIdentityById = vi.fn();
  const auth = new AuthService({
    findByEmail,
    findIdentityById,
  } as unknown as AuthRepository);
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hash('correct-password');
  });

  beforeEach(() => {
    findByEmail.mockReset();
    findIdentityById.mockReset();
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
    expect(oldSession.userId).toBeUndefined();
    expect(save).toHaveBeenCalledOnce();
  });

  it('propagates session store errors rather than completing login', async () => {
    vi.spyOn(auth, 'authenticate').mockResolvedValue('user-1');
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
