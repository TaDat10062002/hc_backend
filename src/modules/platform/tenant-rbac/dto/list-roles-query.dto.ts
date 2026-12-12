import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { trim } from '../utils/role-transforms.js';

export class ListQueryRolesDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @ApiPropertyOptional({
    default: 20,
    minimum: 1,
    maximum: 100,
    description: 'Items per page (1–100).',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^(?:[1-9]|[1-9][0-9]|100)$/)
  items_per_page?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  search?: string;
}
