import { Transform } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsIn,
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

export class UpdatePackageDto extends CreatePackageDto {
  @ApiPropertyOptional({
    example: 'Gói dành cho nhóm đang phát triển',
    nullable: true,
    description: 'Bỏ qua hoặc gửi null để xóa mô tả.',
  })
  @IsOptional()
  @IsString()
  declare description?: string | null;
}

export class ListPackagesQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @ApiPropertyOptional({ example: 10, default: 10, maximum: 100 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  limit?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';

  @ApiPropertyOptional({
    example: 'pro',
    description: 'Search package code or name, case-insensitively.',
  })
  @IsOptional()
  @IsString()
  search?: string;
}

export class UpdatePackageStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  status: 'ACTIVE' | 'INACTIVE';
}
