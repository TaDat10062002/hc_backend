import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

export const CategoryErrorCode = {
  INVALID_PAGINATION: 'CATEGORY_INVALID_PAGINATION',
  NOT_FOUND: 'CATEGORY_NOT_FOUND',
  STATUS_NOT_ALLOWED: 'CATEGORY_STATUS_NOT_ALLOWED',
  NAME_ALREADY_EXISTS: 'CATEGORY_NAME_ALREADY_EXISTS',
  SLUG_ALREADY_EXISTS: 'CATEGORY_SLUG_ALREADY_EXISTS',
  NAME_OR_SLUG_ALREADY_EXISTS: 'CATEGORY_NAME_OR_SLUG_ALREADY_EXISTS',
} as const;

export function categoryError(
  code: (typeof CategoryErrorCode)[keyof typeof CategoryErrorCode],
  message: string,
  status: 400 | 404 | 409,
) {
  const response = { code, message };
  if (status === 400) return new BadRequestException(response);
  if (status === 404) return new NotFoundException(response);
  return new ConflictException(response);
}
