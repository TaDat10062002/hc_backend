import { SetMetadata } from '@nestjs/common';

export type SystemRole = 'SUPERADMIN' | 'ADMIN';
export const ROLES_KEY = 'authorization:roles';
export const Roles = (...roles: SystemRole[]) => SetMetadata(ROLES_KEY, roles);
