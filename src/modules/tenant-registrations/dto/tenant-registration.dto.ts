import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTenantRegistrationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tenantId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  packageId: string;
}

export class UpdateTenantRegistrationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  packageId: string;
}

export class ActivateTenantRegistrationDto {
  @ApiPropertyOptional({ example: '2026-11-18T00:00:00.000Z', format: 'date-time', description: 'Required for HC_PRO; omitted for HC_FREE.' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  startedAt?: string;

  @ApiPropertyOptional({ example: '2027-11-18T00:00:00.000Z', format: 'date-time', description: 'Required for HC_PRO; omitted for HC_FREE.' })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  endedAt?: string;
}

export class UpgradeTenantRegistrationDto {
  @ApiProperty({ example: '2026-11-19T00:00:00.000Z', format: 'date-time' })
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  started_at: string;

  @ApiProperty({ example: '2027-11-19T00:00:00.000Z', format: 'date-time' })
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  ended_at: string;
}

export class ListTenantRegistrationsQueryDto {
  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @ApiPropertyOptional({ example: 10, default: 10, maximum: 100 })
  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  limit?: string;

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
