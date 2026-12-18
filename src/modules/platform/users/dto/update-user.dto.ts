import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, IsUUID, ValidateIf } from 'class-validator';
import { email, trim } from '../utils/user-transforms.js';

export class UpdateUserDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional({ example: 'an@example.com' })
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(email)
  @IsEmail()
  email?: string;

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
