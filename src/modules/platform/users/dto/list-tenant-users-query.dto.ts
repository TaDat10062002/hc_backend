import { OmitType } from '@nestjs/swagger';
import { ListUsersQueryDto } from './list-users-query.dto.js';

export class ListTenantUsersQueryDto extends OmitType(ListUsersQueryDto, [
  'tenant_id',
] as const) {}
