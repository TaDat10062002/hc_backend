import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  IsUUID,
  IsUrl,
  ValidateIf,
} from 'class-validator';
import { trim, email } from '../utils/user-transforms.js';

export class UpdateUserDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name?: string;

  @ApiPropertyOptional()
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @Transform(email)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'HTTP(S) URL; null clears the avatar.',
  })
  @ValidateIf((_o, v: unknown) => v !== undefined && v !== null)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  avatar_url?: string | null;

  @ApiPropertyOptional({ enum: ['ADMIN', 'EDITOR'] })
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsIn(['ADMIN', 'EDITOR'])
  role?: 'ADMIN' | 'EDITOR';

  @ApiPropertyOptional({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @ValidateIf((_o, v: unknown) => v !== undefined)
  @IsUUID()
  tenant_id?: string;
}
