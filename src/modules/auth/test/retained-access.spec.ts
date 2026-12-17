import type { AvatarService } from '../services/avatar.service.js';
import { hash } from 'argon2';
import type { Session, SessionData } from 'express-session';
import type { ConfigService } from '@nestjs/config';
import type { EmailService } from '../../../infrastructure/email/email.service.js';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';

describe('RETAINED accounts and tenant status', () => {
  const repository = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    findIdentityById: vi.fn(),
    updateProfile: vi.fn().mockResolvedValue({ count: 1 }),
    updatePassword: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const client = {
    del: vi.fn(),
    incr: vi.fn(),
    set: vi.fn(),
    eval: vi.fn().mockResolvedValue(1),
    getDel: vi.fn().mockResolvedValue('user-1'),
  };
  const redis = { client } as unknown as RedisService;
  const auth = new AuthService(
    repository as unknown as AuthRepository,
    redis, { toUrl: (value: string | null) => value } as unknown as AvatarService
  );
  const send = vi.fn().mockResolvedValue(undefined);
  const reset = new PasswordResetService(
    repository as unknown as AuthRepository,
    redis,
    { get: () => 'https://example.com' } as unknown as ConfigService,
    { send } as unknown as EmailService,
  );
  const session = () =>
    ({
      userId: 'user-1',
      destroy: (done: () => void) => done(),
      regenerate: vi.fn(),
    }) as unknown as Session & Partial<SessionData>;
  let user: { id: string; email: string; status: string; password_hash: string };

  beforeAll(async () => {
    user = {
      id: 'user-1',
      email: 'user@example.com',
      status: 'RETAINED',
      password_hash: await hash('Correct-Pass-1!x'),
    };
  });
  beforeEach(() => {
    repository.findByEmail.mockResolvedValue(user);
    repository.findById.mockResolvedValue(user);
    repository.findIdentityById.mockResolvedValue({
      ...user,
      tenantStatus: 'EXCEEDED',
      role: null,
    });
  });

  it.each([
    ['ACTIVE', 'AUTH_ACCOUNT_UNAVAILABLE'],
    ['INACTIVE', 'AUTH_TENANT_INACTIVE'],
    ['DELETED', 'AUTH_TENANT_DELETED'],
  ])(
    'refuses login for a tenant that is %s without creating a session',
    async (tenantStatus, code) => {
      repository.findIdentityById.mockResolvedValue({
        ...user,
        tenantStatus,
        role: null,
      });
      const context = { session: session() };
      await expect(
        auth.login(user.email, 'Correct-Pass-1!x', context),
      ).rejects.toMatchObject({
        response: { code },
      });
      expect(context.session.regenerate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['INACTIVE', 'INACTIVE', 'AUTH_TENANT_INACTIVE'],
    ['INACTIVE', 'DELETED', 'AUTH_TENANT_INACTIVE'],
    ['DELETED', 'INACTIVE', 'AUTH_TENANT_DELETED'],
    ['ACTIVE', 'INACTIVE', 'AUTH_ACCOUNT_UNAVAILABLE'],
    ['ACTIVE', 'RETAINED', 'AUTH_ACCOUNT_UNAVAILABLE'],
    ['EXCEEDED', 'INACTIVE', 'AUTH_ACCOUNT_UNAVAILABLE'],
    ['EXCEEDED', 'DELETED', 'AUTH_ACCOUNT_UNAVAILABLE'],
    [null, 'INACTIVE', 'AUTH_ACCOUNT_UNAVAILABLE'],
  ])(
    'refuses login for tenant %s and user %s with %s',
    async (tenantStatus, status, code) => {
      repository.findByEmail.mockResolvedValue({ ...user, status });
      repository.findIdentityById.mockResolvedValue({
        ...user,
        status,
        tenantStatus,
        role: null,
      });
      const context = { session: session() };
      await expect(
        auth.login(user.email, 'Correct-Pass-1!x', context),
      ).rejects.toMatchObject({ response: { code } });
      expect(context.session.regenerate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['INACTIVE', 'wrong-password', 'AUTH_INVALID_CREDENTIALS'],
    ['ACTIVE', 'wrong-password', 'AUTH_INVALID_CREDENTIALS'],
  ])('rejects a %s user using %s with %s', async (status, password, code) => {
    repository.findByEmail.mockResolvedValue({ ...user, status });
    await expect(
      auth.authenticate(user.email, password),
    ).rejects.toMatchObject({ response: { code } });
  });

  it('reports an exceeded tenant to a user who was not retained', async () => {
    repository.findByEmail.mockResolvedValue({ ...user, status: 'ACTIVE' });
    repository.findIdentityById.mockResolvedValue({
      ...user,
      status: 'ACTIVE',
      tenantStatus: 'EXCEEDED',
      role: null,
    });
    await expect(
      auth.login(user.email, 'Correct-Pass-1!x', { session: session() }),
    ).rejects.toMatchObject({
      response: { code: 'AUTH_TENANT_LIMIT_EXCEEDED' },
    });
  });

  it('does not expose the tenant status in the identity', async () => {
    await expect(auth.currentUser('user-1')).resolves.not.toHaveProperty(
      'tenantStatus',
    );
  });

  it('lets a RETAINED user change the password and the profile', async () => {
    await auth.updatePassword(
      { session: session() },
      'Correct-Pass-1!x',
      'a-new-password',
    );
    await auth.updateProfile({ session: session() }, { name: 'New' });
    expect(repository.updatePassword).toHaveBeenCalled();
    expect(repository.updateProfile).toHaveBeenCalled();
  });

  it('lets a RETAINED user request and use a reset link', async () => {
    await reset.request(user.email);
    expect(send).toHaveBeenCalled();
    await expect(reset.reset('token', 'a-new-password')).resolves.toEqual({
      success: true,
    });
  });
});
