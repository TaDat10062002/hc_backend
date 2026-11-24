import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { trim, code } from '../utils/role-transforms.js';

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
