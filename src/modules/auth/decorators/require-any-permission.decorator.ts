import { SetMetadata } from '@nestjs/common';

export const ANY_PERMISSION_KEY = 'authorization:any-permission';
export const RequireAnyPermission = (...codes: string[]) =>
  SetMetadata(ANY_PERMISSION_KEY, codes);
