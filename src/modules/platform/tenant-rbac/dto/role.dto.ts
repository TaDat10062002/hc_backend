import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const code = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const ids = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v))
    : value;
export class CreateRoleDto {
  @ApiProperty({ example: 'SUPPORT' })
  @Transform(code)
  @Matches(/^(?!ADMIN$|SUPERADMIN$)[A-Z][A-Z0-9_]{0,99}$/)
  code: string;
  @ApiProperty({ example: 'Support' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  description?: string | null;
  @ApiProperty({ type: [String], example: ['user.read'] })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  permissionCodes: string[];
}
export class UpdateRoleDto {
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(code)
  @Matches(/^(?!ADMIN$|SUPERADMIN$)[A-Z][A-Z0-9_]{0,99}$/)
  code?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;
  @ApiPropertyOptional({ nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  description?: string | null;
  @ApiPropertyOptional({ type: [String] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  permissionCodes?: string[];
}
export class DeleteRolesDto {
  @ApiProperty({ type: [String], minItems: 1, maxItems: 100 })
  @Transform(ids)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ids: string[];
}
export class BulkRoleDto {
  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  role_id: string;
  @ApiProperty({ type: [String], minItems: 1, maxItems: 100 })
  @Transform(ids)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  user_ids: string[];
}
export class ListRolesDto {
  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^(?:[1-9]|[1-9][0-9]|100)$/)
  limit?: string;
  @ApiPropertyOptional({ maxLength: 2048 })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(2048)
  cursor?: string;
  @ApiPropertyOptional({ maxLength: 150 })
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  search?: string;
}
export class EmptyRbacQueryDto {}
