import { SetMetadata } from '@nestjs/common';

export const ACCESS_KEY = 'access-policy';
export type AccessPolicy =
  | { public: true }
  | { authenticated: true }
  | { cachedIdentity: true }
  | { permission: string };

export const Public = () =>
  SetMetadata(ACCESS_KEY, { public: true } satisfies AccessPolicy);
export const Authenticated = () =>
  SetMetadata(ACCESS_KEY, { authenticated: true } satisfies AccessPolicy);
export const CachedIdentity = () =>
  SetMetadata(ACCESS_KEY, { cachedIdentity: true } satisfies AccessPolicy);
export const RequirePermission = (permission: string) =>
  SetMetadata(ACCESS_KEY, { permission } satisfies AccessPolicy);
