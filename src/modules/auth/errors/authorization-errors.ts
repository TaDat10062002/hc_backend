import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';

export const AuthorizationErrorCode = {
  ROLE_REQUIRED: 'AUTHZ_ROLE_REQUIRED',
  PERMISSION_DENIED: 'AUTHZ_PERMISSION_DENIED',
  IDENTITY_UNAVAILABLE: 'AUTHZ_IDENTITY_UNAVAILABLE',
} as const;

export function roleRequiredError(): ForbiddenException {
  return new ForbiddenException({
    code: AuthorizationErrorCode.ROLE_REQUIRED,
    message: 'You do not have the role required for this action',
  });
}

export function permissionDeniedError(): ForbiddenException {
  return new ForbiddenException({
    code: AuthorizationErrorCode.PERMISSION_DENIED,
    message: 'You do not have permission to perform this action',
  });
}

export function identityUnavailableError(
  cause: unknown,
): ServiceUnavailableException {
  return new ServiceUnavailableException(
    {
      code: AuthorizationErrorCode.IDENTITY_UNAVAILABLE,
      message: 'Unable to verify your access right now',
    },
    { cause },
  );
}
