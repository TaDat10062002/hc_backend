import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class MoveSectionDto {
  @ApiProperty({ format: 'uuid', description: 'Destination category.' })
  @IsUUID()
  categoryId: string;
}
