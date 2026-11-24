import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreatePackageDto {
  @ApiProperty({ example: 'PRO' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/^[A-Za-z0-9_]+$/)
  @MaxLength(100)
  code: string;

  @ApiProperty({ example: 'Pro' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Gói dành cho nhóm đang phát triển' })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty({
    example: 15,
    description: 'Cấu hình giới hạn; chưa thực thi khi tạo user.',
  })
  @IsInt()
  @Min(1)
  maxUsers: number;

  @ApiProperty({
    type: [String],
    example: ['article.create', 'article.read.all'],
  })
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissionCodes: string[];
}
