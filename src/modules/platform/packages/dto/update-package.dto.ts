import { IsOptional, IsString } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { CreatePackageDto } from './create-package.dto.js';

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
