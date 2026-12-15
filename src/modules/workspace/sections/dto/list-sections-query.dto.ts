import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { ListTrashedSectionsQueryDto } from './list-trashed-sections-query.dto.js';

export class ListSectionsQueryDto extends ListTrashedSectionsQueryDto {
  @ApiPropertyOptional({ enum: ['PUBLIC', 'PRIVATE'] })
  @IsOptional()
  @IsIn(['PUBLIC', 'PRIVATE'])
  status?: 'PUBLIC' | 'PRIVATE';
}
