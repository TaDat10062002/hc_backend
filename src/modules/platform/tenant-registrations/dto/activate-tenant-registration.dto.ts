import { IsDateString, IsOptional, Matches } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ActivateTenantRegistrationDto {
  @ApiPropertyOptional({
    example: '2026-11-18T00:00:00.000Z',
    format: 'date-time',
    description: 'Required for HC_PRO; omitted for HC_FREE.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  startedAt?: string;

  @ApiPropertyOptional({
    example: '2027-11-18T00:00:00.000Z',
    format: 'date-time',
    description: 'Required for HC_PRO; omitted for HC_FREE.',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  endedAt?: string;
}
