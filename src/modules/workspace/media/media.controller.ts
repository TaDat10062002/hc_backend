import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireAnyPermission } from '../../auth/decorators/require-any-permission.decorator.js';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { stubResponse } from '../utils/stub-response.js';

@Controller('workspace/media')
@ApiTags('Workspace (stub) - Media')
@ApiAuthorizationResponses()
export class MediaController {
  @Post()
  @HttpCode(200)
  @RequirePermissions('media.upload')
  @ApiOperation({ summary: 'Cần quyền: media.upload' })
  upload() {
    return stubResponse('media.upload', ['media.upload']);
  }

  @Get()
  @RequirePermissions('media.read')
  @ApiOperation({ summary: 'Cần quyền: media.read' })
  list() {
    return stubResponse('media.read', ['media.read']);
  }

  @Patch(':id')
  @RequirePermissions('media.update')
  @ApiOperation({ summary: 'Cần quyền: media.update' })
  update(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('media.update', ['media.update']);
  }

  @Delete(':id')
  @RequireAnyPermission('media.delete.own', 'media.delete.all')
  @ApiOperation({
    summary: 'Cần một trong: media.delete.own, media.delete.all',
  })
  delete(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('media.delete', [
      'media.delete.own',
      'media.delete.all',
    ]);
  }
}
