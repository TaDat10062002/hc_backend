import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class ListUsersQueryDto {
  @ApiPropertyOptional({ default: 1 })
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

  @ApiPropertyOptional({
    description: 'Search name or email (case-insensitive).',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    enum: ['ACTIVE', 'INACTIVE', 'DELETED', 'RETAINED', 'LOCKED'],
    description:
      'LOCKED: ACTIVE non-ADMIN users of an EXCEEDED tenant. ACTIVE leaves them out.',
  })
  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'DELETED', 'RETAINED', 'LOCKED'])
  status?: 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'RETAINED' | 'LOCKED';

  @ApiPropertyOptional({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsOptional()
  @IsUUID()
  tenant_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only users holding this role.',
  })
  @IsOptional()
  @IsUUID()
  role_id?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Only users who can be given this role: not holding it, ADMIN left out.',
  })
  @IsOptional()
  @IsUUID()
  exclude_role_id?: string;
}
