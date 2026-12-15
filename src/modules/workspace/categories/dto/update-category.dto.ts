import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ICON_PATTERN, toName, toSlug } from '../../../../common/utils/text.js';

// Skips absent fields only, so an explicit null is still rejected.
const present = (_object: object, value: unknown) => value !== undefined;

export class UpdateCategoryDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @ValidateIf(present)
  @Transform(toName)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ maxLength: 180 })
  @ValidateIf(present)
  @Transform(toSlug)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  slug?: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'book-open' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(ICON_PATTERN)
  icon?: string | null;

  @ApiPropertyOptional({ enum: ['PUBLIC', 'PRIVATE'] })
  @ValidateIf(present)
  @IsIn(['PUBLIC', 'PRIVATE'])
  status?: 'PUBLIC' | 'PRIVATE';
}
