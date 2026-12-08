import { SetMetadata } from '@nestjs/common';

export const ALL_PERMISSIONS_KEY = 'authorization:all-permissions';
export const RequirePermissions = (...codes: string[]) =>
  SetMetadata(ALL_PERMISSIONS_KEY, codes);
