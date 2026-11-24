import { HttpException } from '@nestjs/common';

export const PackageErrorCode = {
  CODE_ALREADY_EXISTS: 'PACKAGE_CODE_ALREADY_EXISTS',
  PERMISSION_NOT_FOUND: 'PACKAGE_PERMISSION_NOT_FOUND',
  INVALID_PAGINATION: 'PACKAGE_INVALID_PAGINATION',
  NOT_FOUND: 'PACKAGE_NOT_FOUND',
  IN_USE: 'PACKAGE_IN_USE',
  UPDATE_NOT_ALLOWED: 'PACKAGE_UPDATE_NOT_ALLOWED',
  DELETE_NOT_ALLOWED: 'PACKAGE_DELETE_NOT_ALLOWED',
  CONCURRENT_MODIFICATION: 'PACKAGE_CONCURRENT_MODIFICATION',
} as const;

export function packageError(
  code: (typeof PackageErrorCode)[keyof typeof PackageErrorCode],
  message: string,
  status: 400 | 404 | 409,
): HttpException {
  return new HttpException({ code, message }, status);
}
