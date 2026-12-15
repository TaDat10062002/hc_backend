import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

export const SectionErrorCode = {
  INVALID_PAGINATION: 'SECTION_INVALID_PAGINATION',
  SAME_CATEGORY: 'SECTION_SAME_CATEGORY',
  NOT_FOUND: 'SECTION_NOT_FOUND',
  CATEGORY_NOT_FOUND: 'SECTION_CATEGORY_NOT_FOUND',
  CATEGORY_DELETED: 'SECTION_CATEGORY_DELETED',
  STATUS_NOT_ALLOWED: 'SECTION_STATUS_NOT_ALLOWED',
  NAME_ALREADY_EXISTS: 'SECTION_NAME_ALREADY_EXISTS',
  SLUG_ALREADY_EXISTS: 'SECTION_SLUG_ALREADY_EXISTS',
  NAME_OR_SLUG_ALREADY_EXISTS: 'SECTION_NAME_OR_SLUG_ALREADY_EXISTS',
} as const;

export function sectionError(
  code: (typeof SectionErrorCode)[keyof typeof SectionErrorCode],
  message: string,
  status: 400 | 404 | 409,
) {
  const response = { code, message };
  if (status === 400) return new BadRequestException(response);
  if (status === 404) return new NotFoundException(response);
  return new ConflictException(response);
}
