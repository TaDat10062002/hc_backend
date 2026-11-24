import { IsDateString, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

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
