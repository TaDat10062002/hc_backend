import type { AvatarService } from '../../../auth/services/avatar.service.js';
import { hash } from 'argon2';
import { AuthService } from '../../../auth/auth.service.js';
import type { AuthRepository } from '../../../auth/auth.repository.js';
import type { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { UsersService } from '../users.service.js';
import type { UsersRepository } from '../users.repository.js';

describe('Tenant user edits and auth (in-memory dependencies)', () => {
  it('refreshes /me identity after edit and applies reset passwords only to future authentication', async () => {
    const user = {
      id: 'user-1',
      name: 'Before',
      email: 'an@example.com',
      avatar_url: null,
      tenant_id: 'tenant-1',
      roles: { code: 'EDITOR' },
      status: 'ACTIVE',
      created_at: new Date(),
      updated_at: new Date(),
    };
    let passwordHash = await hash('old-password');
    const cache = new Map<string, string>();
    const redis = {
      client: {
        incr: vi.fn(async (key: string) => {
          const next = Number(cache.get(key) ?? 0) + 1;
          cache.set(key, String(next));
          return next;
        }),
        get: vi.fn(async (key: string) => cache.get(key) ?? null),
        set: vi.fn(async (key: string, value: string) => {
          cache.set(key, value);
        }),
        del: vi.fn(async (key: string) => {
          cache.delete(key);
        }),
      },
    } as unknown as RedisService;
    const identity = vi.fn(async () => ({
      ...user,
      role: user.roles.code,
      tenantId: user.tenant_id,
      permissions: {},
    }));
    const auth = new AuthService(
      {
        findIdentityById: identity,
        findByEmail: async () => ({ ...user, password_hash: passwordHash }),
      } as unknown as AuthRepository,
      redis, { toUrl: (value: string | null) => value } as unknown as AvatarService
    );
    const users = new UsersService(
      {
        update: async (_scope: string, _id: string, data: { name?: string }) => {
          Object.assign(user, data);
          return user;
        },
        updatePassword: async (_scope: string, _id: string, password: string) => {
          passwordHash = password;
          return user;
        },
      } as unknown as UsersRepository,
      redis, { toUrl: (value: string | null) => value } as unknown as AvatarService
    );
    const context = {
      session: {
        userId: user.id,
        save: (callback: (error?: Error) => void) => callback(),
      },
    } as unknown as Parameters<AuthService['currentSession']>[0];
    expect((await auth.currentSession(context)).name).toBe('Before');
    await users.update('platform', user.id, { name: 'After' });
    expect((await auth.currentSession(context)).name).toBe('After');
    expect(identity).toHaveBeenCalledTimes(2);
    expect(redis.client.set).toHaveBeenLastCalledWith(
      'auth:identity:user-1',
      expect.any(String),
      { EX: 60 },
    );
    await users.password('platform', user.id, {
      newPassword: 'New-Password-1!',
    });
    await expect(auth.authenticate(user.email, 'old-password')).rejects.toThrow(
      'Invalid credentials',
    );
    await expect(auth.authenticate(user.email, 'New-Password-1!')).resolves.toBe(
      user.id,
    );
    // Existing session stays usable; there is no session destruction/reset flow.
    expect((await auth.currentSession(context)).id).toBe(user.id);
  });
});
