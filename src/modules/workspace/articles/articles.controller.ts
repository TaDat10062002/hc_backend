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

@Controller('workspace/articles')
@ApiTags('Workspace (stub) - Articles')
@ApiAuthorizationResponses()
export class ArticlesController {
  @Post()
  @HttpCode(200)
  @RequirePermissions('article.create')
  @ApiOperation({ summary: 'Cần quyền: article.create' })
  create() {
    return stubResponse('article.create', ['article.create']);
  }

  @Get()
  @RequireAnyPermission('article.read.own', 'article.read.all')
  @ApiOperation({
    summary: 'Cần một trong: article.read.own, article.read.all',
  })
  list() {
    return stubResponse('article.read', [
      'article.read.own',
      'article.read.all',
    ]);
  }

  @Get(':id')
  @RequireAnyPermission('article.read.own', 'article.read.all')
  @ApiOperation({
    summary: 'Cần một trong: article.read.own, article.read.all',
  })
  findOne(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.read', [
      'article.read.own',
      'article.read.all',
    ]);
  }

  @Patch(':id')
  @RequireAnyPermission('article.update.own', 'article.update.all')
  @ApiOperation({
    summary: 'Cần một trong: article.update.own, article.update.all',
  })
  update(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.update', [
      'article.update.own',
      'article.update.all',
    ]);
  }

  @Delete(':id')
  @RequireAnyPermission('article.delete.own', 'article.delete.all')
  @ApiOperation({
    summary: 'Cần một trong: article.delete.own, article.delete.all',
  })
  delete(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.delete', [
      'article.delete.own',
      'article.delete.all',
    ]);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequireAnyPermission('article.restore.own', 'article.restore.all')
  @ApiOperation({
    summary: 'Cần một trong: article.restore.own, article.restore.all',
  })
  restore(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.restore', [
      'article.restore.own',
      'article.restore.all',
    ]);
  }

  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('article.publish')
  @ApiOperation({ summary: 'Cần quyền: article.publish' })
  publish(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.publish', ['article.publish']);
  }

  @Get(':id/preview')
  @RequireAnyPermission('article.preview.own', 'article.preview.all')
  @ApiOperation({
    summary: 'Cần một trong: article.preview.own, article.preview.all',
  })
  preview(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('article.preview', [
      'article.preview.own',
      'article.preview.all',
    ]);
  }
}
