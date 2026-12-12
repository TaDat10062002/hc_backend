import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ListTenantRegistrationsQueryDto {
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

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @ApiPropertyOptional({ enum: ['PENDING', 'ACTIVE'] })
  @IsOptional()
  @IsIn(['PENDING', 'ACTIVE'])
  status?: 'PENDING' | 'ACTIVE';

  @ApiPropertyOptional({
    example: 'pro',
    description:
      'Search tenant email or package code/name, case-insensitively.',
  })
  @IsOptional()
  @IsString()
  search?: string;
}
