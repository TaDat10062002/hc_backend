import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

export const TenantRbacErrorCode = {
  TENANT_NOT_FOUND: 'TENANT_RBAC_TENANT_NOT_FOUND',
  ROLE_NOT_FOUND: 'TENANT_RBAC_ROLE_NOT_FOUND',
  PERMISSION_OUTSIDE_SNAPSHOT: 'TENANT_RBAC_PERMISSION_OUTSIDE_SNAPSHOT',
  PERMISSION_NOT_ASSIGNABLE: 'TENANT_RBAC_PERMISSION_NOT_ASSIGNABLE',
  CONCURRENT_MODIFICATION: 'TENANT_RBAC_CONCURRENT_MODIFICATION',
  ROLE_CODE_ALREADY_EXISTS: 'TENANT_RBAC_ROLE_CODE_ALREADY_EXISTS',
  ROLE_IN_USE: 'TENANT_RBAC_ROLE_IN_USE',
  EMPTY_UPDATE: 'TENANT_RBAC_EMPTY_UPDATE',
  USER_NOT_FOUND: 'TENANT_RBAC_USER_NOT_FOUND',
  USER_HAS_DIFFERENT_ROLE: 'TENANT_RBAC_USER_HAS_DIFFERENT_ROLE',
  INVALID_CURSOR: 'TENANT_RBAC_INVALID_CURSOR',
  INVALID_PAGINATION: 'TENANT_RBAC_INVALID_PAGINATION',
} as const;

export function tenantRbacError(
  code: (typeof TenantRbacErrorCode)[keyof typeof TenantRbacErrorCode],
  message: string,
  status: 400 | 404 | 409,
) {
  const response = { code, message };
  if (status === 400) return new BadRequestException(response);
  if (status === 404) return new NotFoundException(response);
  return new ConflictException(response);
}
