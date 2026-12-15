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
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { stubResponse } from '../utils/stub-response.js';

@Controller('workspace/sections')
@ApiTags('Workspace (stub) - Sections')
@ApiAuthorizationResponses()
export class SectionsController {
  @Post()
  @HttpCode(200)
  @RequirePermissions('section.create')
  @ApiOperation({ summary: 'Cần quyền: section.create' })
  create() {
    return stubResponse('section.create', ['section.create']);
  }

  @Get()
  @RequirePermissions('section.read')
  @ApiOperation({ summary: 'Cần quyền: section.read' })
  list() {
    return stubResponse('section.read', ['section.read']);
  }

  @Get('trash')
  @RequirePermissions('section.trash.read')
  @ApiOperation({ summary: 'Cần quyền: section.trash.read' })
  listTrash() {
    return stubResponse('section.trash', ['section.trash.read']);
  }

  @Delete('trash')
  @RequirePermissions('section.purge')
  @ApiOperation({ summary: 'Cần quyền: section.purge' })
  emptyTrash() {
    return stubResponse('section.purge', ['section.purge']);
  }

  @Patch('reorder')
  @RequirePermissions('section.reorder')
  @ApiOperation({ summary: 'Cần quyền: section.reorder' })
  reorder() {
    return stubResponse('section.reorder', ['section.reorder']);
  }

  @Get(':id')
  @RequirePermissions('section.read')
  @ApiOperation({ summary: 'Cần quyền: section.read' })
  findOne(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.read', ['section.read']);
  }

  @Patch(':id')
  @RequirePermissions('section.update')
  @ApiOperation({ summary: 'Cần quyền: section.update' })
  update(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.update', ['section.update']);
  }

  @Delete(':id')
  @RequirePermissions('section.delete')
  @ApiOperation({ summary: 'Cần quyền: section.delete' })
  delete(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.delete', ['section.delete']);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('section.restore')
  @ApiOperation({ summary: 'Cần quyền: section.restore' })
  restore(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.restore', ['section.restore']);
  }

  @Delete(':id/purge')
  @RequirePermissions('section.purge')
  @ApiOperation({ summary: 'Cần quyền: section.purge' })
  purge(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.purge', ['section.purge']);
  }

  @Post(':id/move')
  @HttpCode(200)
  @RequirePermissions('section.move')
  @ApiOperation({ summary: 'Cần quyền: section.move' })
  move(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('section.move', ['section.move']);
  }
}
