import { OmitType } from '@nestjs/swagger';
import { CreateUserDto } from './create-user.dto.js';

export class CreateTenantUserDto extends OmitType(CreateUserDto, [
  'tenant_id',
] as const) {}
