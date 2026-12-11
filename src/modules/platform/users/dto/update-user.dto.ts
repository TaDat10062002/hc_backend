import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, IsUUID, ValidateIf } from 'class-validator';
import { trim } from '../utils/user-transforms.js';

export class UpdateUserDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'ID of a role belonging to the tenant of the user or a system role other than SUPERADMIN.',
  })
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  role_id?: string;
}
