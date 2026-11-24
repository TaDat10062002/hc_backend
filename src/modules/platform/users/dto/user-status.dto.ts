import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class UserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] })
  @IsIn(['ACTIVE', 'INACTIVE'])
  status: 'ACTIVE' | 'INACTIVE';
}
