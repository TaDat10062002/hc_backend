import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { cleanName, cleanSlug } from '../utils/text.js';

export const toName = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? cleanName(value) : value;
export const toSlug = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? cleanSlug(value) : value;
export const ICON_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDto {
  @ApiProperty({ example: 'Thông tin tổng quan', maxLength: 150 })
  @Transform(toName)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'thong-tin-tong-quan', maxLength: 180 })
  @Transform(toSlug)
  @IsString()
  @IsNotEmpty()
  @MaxLength(180)
  slug: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    example: 'book-open',
    description: 'Lucide icon name.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(ICON_PATTERN)
  icon?: string | null;
}
