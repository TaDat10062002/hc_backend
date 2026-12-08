import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

export const TenantErrorCode = {
  INVALID_LIMIT: 'TENANT_INVALID_LIMIT',
  EMAIL_OR_SLUG_ALREADY_EXISTS: 'TENANT_EMAIL_OR_SLUG_ALREADY_EXISTS',
  INVALID_PAGINATION: 'TENANT_INVALID_PAGINATION',
  NOT_FOUND: 'TENANT_NOT_FOUND',
  STATUS_NOT_ALLOWED: 'TENANT_STATUS_NOT_ALLOWED',
  INVALID_CURSOR: 'TENANT_INVALID_CURSOR',
  EXCEEDED_ACTIVATION_NOT_ALLOWED: 'TENANT_EXCEEDED_ACTIVATION_NOT_ALLOWED',
} as const;

export function tenantError(
  code: (typeof TenantErrorCode)[keyof typeof TenantErrorCode],
  message: string,
  status: 400 | 404 | 409,
) {
  const response = { code, message };
  if (status === 400) return new BadRequestException(response);
  if (status === 404) return new NotFoundException(response);
  return new ConflictException(response);
}
