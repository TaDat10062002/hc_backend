import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { toName, toSlug } from '../../../../common/utils/text.js';

export class CreateSectionDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Category that holds the section.',
  })
  @IsUUID()
  categoryId: string;

  @ApiProperty({ example: 'Bắt đầu nhanh', maxLength: 150 })
  @Transform(toName)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: 'bat-dau-nhanh', maxLength: 180 })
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
}
