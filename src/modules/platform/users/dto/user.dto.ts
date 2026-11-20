import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class BulkDeleteUsersDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: 100,
    uniqueItems: true,
  })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((id: unknown) =>
          typeof id === 'string' ? id.toLowerCase() : id,
        )
      : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ids: string[];
}

export class BulkRestoreUsersDto extends BulkDeleteUsersDto {}
const email = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class CreateUserDto {
  @ApiProperty({ example: 'Nguyễn An' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'an@example.com' })
  @Transform(email)
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 10, maxLength: 128, writeOnly: true })
  @IsString()
  @Length(10, 128)
  password: string;

  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  tenant_id: string;

  @ApiProperty({ enum: ['ADMIN', 'EDITOR'] })
  @IsIn(['ADMIN', 'EDITOR'])
  role: 'ADMIN' | 'EDITOR';
}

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

export class UserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  status: 'ACTIVE' | 'INACTIVE';
}

export class UserPasswordDto {
  @ApiProperty({ minLength: 10, maxLength: 128, writeOnly: true })
  @IsString()
  @Length(10, 128)
  newPassword: string;
}

export class ListUsersQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @ApiPropertyOptional({ default: 10, maximum: 100 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  limit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'DELETED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'DELETED'])
  status?: 'ACTIVE' | 'INACTIVE' | 'DELETED';

  @ApiPropertyOptional({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsOptional()
  @IsUUID()
  tenant_id?: string;

  @ApiPropertyOptional({
    example: '2026-11-20',
    description: 'YYYY-MM-DD, Asia/Ho_Chi_Minh; inclusive.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  created_from?: string;

  @ApiPropertyOptional({
    example: '2026-11-20',
    description: 'Inclusive Vietnam calendar date.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  created_to?: string;

  @ApiPropertyOptional({ example: '2026-11-20' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  updated_from?: string;

  @ApiPropertyOptional({ example: '2026-11-20' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  updated_to?: string;
}
