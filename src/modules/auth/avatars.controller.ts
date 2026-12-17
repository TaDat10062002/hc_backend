import { Controller, Get, Header, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from './decorators/public.decorator.js';
import { AvatarService } from './services/avatar.service.js';

@Controller('avatars')
@ApiTags('Authentication')
export class AvatarsController {
  constructor(private readonly avatars: AvatarService) {}

  @Public()
  @Get('*path')
  @Header('Cache-Control', 'public, max-age=31536000, immutable')
  @ApiOperation({
    summary: 'Tải ảnh đại diện theo đường dẫn lưu trong avatar_url',
  })
  async get(@Param('path') path: string | string[], @Res() res: Response) {
    const file = await this.avatars.read(
      Array.isArray(path) ? path.join('/') : path,
    );
    res.type(file.contentType).send(file.buffer);
  }
}
