import type { AvatarService } from '../services/avatar.service.js';
import { APP_GUARD } from '@nestjs/core';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';
import type { AuthRepository } from '../auth.repository.js';
import { AuthService } from '../auth.service.js';
import { AuthorizationGuard } from '../guards/authorization.guard.js';

export const testIdentity = (
  role: string | null,
  tenantId: string | null = null,
  codes: string[] = [],
) => ({
  id: 'user-1',
  role,
  tenantId,
  permissions: Object.fromEntries(codes.map((code) => [code, true])),
});

// Runs the real guard against a stubbed identity lookup.
export const authorizationProviders = (resolveIdentity: unknown) => [
  { provide: APP_GUARD, useClass: AuthorizationGuard },
  { provide: AuthService, useValue: { resolveIdentity } },
];

type UserRow = { status: string; roles: { code: string } | null } | null;

// Runs the real guard and identity lookup against a stubbed user row.
export const authorizationFromUserRow = (
  findUser: (args: { where: { id: string } }) => unknown,
) => {
  const repository = {
    findIdentityById: async (id: string) => {
      const user = (await findUser({ where: { id } })) as UserRow;
      return (
        user && {
          id,
          status: user.status,
          role: user.roles?.code ?? null,
          tenantId: null,
          permissions: {},
        }
      );
    },
  };
  const redis = { client: { get: async () => null, set: async () => 'OK' } };
  return [
    { provide: APP_GUARD, useClass: AuthorizationGuard },
    {
      provide: AuthService,
      useValue: new AuthService(
        repository as unknown as AuthRepository,
        redis as unknown as RedisService, { toUrl: (value: string | null) => value } as unknown as AvatarService
      ),
    },
  ];
};
