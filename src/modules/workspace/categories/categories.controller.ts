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

@Controller('workspace/categories')
@ApiTags('Workspace (stub) - Categories')
@ApiAuthorizationResponses()
export class CategoriesController {
  @Post()
  @HttpCode(200)
  @RequirePermissions('category.create')
  @ApiOperation({ summary: 'Cần quyền: category.create' })
  create() {
    return stubResponse('category.create', ['category.create']);
  }

  @Get()
  @RequirePermissions('category.read')
  @ApiOperation({ summary: 'Cần quyền: category.read' })
  list() {
    return stubResponse('category.read', ['category.read']);
  }

  @Get('trash')
  @RequirePermissions('category.trash.read')
  @ApiOperation({ summary: 'Cần quyền: category.trash.read' })
  listTrash() {
    return stubResponse('category.trash', ['category.trash.read']);
  }

  @Delete('trash')
  @RequirePermissions('category.purge')
  @ApiOperation({ summary: 'Cần quyền: category.purge' })
  emptyTrash() {
    return stubResponse('category.purge', ['category.purge']);
  }

  @Patch('reorder')
  @RequirePermissions('category.reorder')
  @ApiOperation({ summary: 'Cần quyền: category.reorder' })
  reorder() {
    return stubResponse('category.reorder', ['category.reorder']);
  }

  @Get(':id')
  @RequirePermissions('category.read')
  @ApiOperation({ summary: 'Cần quyền: category.read' })
  findOne(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('category.read', ['category.read']);
  }

  @Patch(':id')
  @RequirePermissions('category.update')
  @ApiOperation({ summary: 'Cần quyền: category.update' })
  update(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('category.update', ['category.update']);
  }

  @Delete(':id')
  @RequirePermissions('category.delete')
  @ApiOperation({ summary: 'Cần quyền: category.delete' })
  delete(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('category.delete', ['category.delete']);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('category.restore')
  @ApiOperation({ summary: 'Cần quyền: category.restore' })
  restore(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('category.restore', ['category.restore']);
  }

  @Delete(':id/purge')
  @RequirePermissions('category.purge')
  @ApiOperation({ summary: 'Cần quyền: category.purge' })
  purge(@Param('id', ParseUUIDPipe) _id: string) {
    return stubResponse('category.purge', ['category.purge']);
  }
}
