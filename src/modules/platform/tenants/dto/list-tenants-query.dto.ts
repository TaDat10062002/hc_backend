import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ListTenantsQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @ApiPropertyOptional({
    default: 10,
    minimum: 1,
    maximum: 100,
    description: 'Items per page (1–100).',
  })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  items_per_page?: string;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'DELETED', 'EXCEEDED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'DELETED', 'EXCEEDED'])
  status?: 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'EXCEEDED';

  @ApiPropertyOptional({ example: 'acme' })
  @IsOptional()
  @IsString()
  search?: string;
}
