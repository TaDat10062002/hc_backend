import { UnauthorizedException } from '@nestjs/common';

export const AuthErrorCode = {
  INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  ACCOUNT_UNAVAILABLE: 'AUTH_ACCOUNT_UNAVAILABLE',
  TENANT_INACTIVE: 'AUTH_TENANT_INACTIVE',
  TENANT_LIMIT_EXCEEDED: 'AUTH_TENANT_LIMIT_EXCEEDED',
  INVALID_CURRENT_PASSWORD: 'AUTH_INVALID_CURRENT_PASSWORD',
  INVALID_SESSION: 'AUTH_INVALID_SESSION',
  SESSION_UNAVAILABLE: 'AUTH_SESSION_UNAVAILABLE',
  INVALID_RESET_LINK: 'AUTH_INVALID_RESET_LINK',
} as const;

export function authError(
  code: string,
  message: string,
): UnauthorizedException {
  return new UnauthorizedException({ code, message });
}
