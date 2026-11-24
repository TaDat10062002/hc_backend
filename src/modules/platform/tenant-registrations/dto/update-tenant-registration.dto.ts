import { IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdateTenantRegistrationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  packageId: string;
}
