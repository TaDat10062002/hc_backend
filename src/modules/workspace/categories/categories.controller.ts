import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { BulkDeleteDto } from '../../../common/dto/bulk-delete.dto.js';
import { ResponseMessage } from '../../../common/response/response-message.decorator.js';
import type { Identity } from '../../auth/auth.service.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { CurrentIdentity } from '../../auth/decorators/current-identity.decorator.js';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { CategoriesService } from './categories.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import {
  ListCategoriesQueryDto,
  ListTrashedCategoriesQueryDto,
} from './dto/list-categories-query.dto.js';
import { ReorderCategoriesDto } from './dto/reorder-categories.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

// The guard only lets identities with a tenant through permission checks.
const scope = (identity: Identity) => ({
  tenantId: identity.tenantId!,
  actorId: identity.id,
});

@Controller('workspace/categories')
@ApiTags('Workspace - Categories')
@ApiCookieAuth('helpcenter.sid')
@ApiAuthorizationResponses()
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  @RequirePermissions('category.create')
  @ApiOperation({ summary: 'Create a PRIVATE category (category.create)' })
  @ApiCreatedResponse({ description: 'New category.' })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiConflictResponse({ description: 'Name or slug is already used.' })
  @ResponseMessage('Category created successfully')
  create(
    @CurrentIdentity() identity: Identity,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.categories.create(scope(identity), dto);
  }

  @Get()
  @RequirePermissions('category.read')
  @ApiOperation({
    summary: 'List PUBLIC and PRIVATE categories (category.read)',
    description: 'Most recently changed first.',
  })
  @ApiOkResponse({ description: 'Items and pagination metadata.' })
  @ApiBadRequestResponse({ description: 'Invalid query.' })
  @ResponseMessage('Categories retrieved successfully')
  list(
    @CurrentIdentity() identity: Identity,
    @Query() query: ListCategoriesQueryDto,
  ) {
    return this.categories.list(scope(identity), query);
  }

  @Get('trash')
  @RequirePermissions('category.trash.read')
  @ApiOperation({
    summary: 'List deleted categories (category.trash.read)',
    description: 'Most recently deleted first.',
  })
  @ApiOkResponse({ description: 'Items and pagination metadata.' })
  @ApiBadRequestResponse({ description: 'Invalid query.' })
  @ResponseMessage('Deleted categories retrieved successfully')
  listTrash(
    @CurrentIdentity() identity: Identity,
    @Query() query: ListTrashedCategoriesQueryDto,
  ) {
    return this.categories.listTrash(scope(identity), query);
  }

  @Get(':id')
  @RequirePermissions('category.read')
  @ApiOperation({ summary: 'Get a category (category.read)' })
  @ApiOkResponse({ description: 'Category details.' })
  @ApiNotFoundResponse({ description: 'Category not found or deleted.' })
  @ResponseMessage('Category retrieved successfully')
  findOne(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categories.findOne(scope(identity), id);
  }

  @Patch('reorder')
  @RequirePermissions('category.reorder')
  @ApiOperation({
    summary: 'Change the display order (category.reorder)',
    description:
      'The given categories swap the positions they already hold to match the order sent.',
  })
  @ApiOkResponse({ description: 'Number of categories reordered.' })
  @ApiBadRequestResponse({ description: 'Invalid orderedIds.' })
  @ApiNotFoundResponse({ description: 'An ID is unknown or deleted.' })
  @ResponseMessage('Categories reordered successfully')
  reorder(
    @CurrentIdentity() identity: Identity,
    @Body() dto: ReorderCategoriesDto,
  ) {
    return this.categories.reorder(scope(identity), dto.orderedIds);
  }

  @Patch(':id')
  @RequirePermissions('category.update')
  @ApiOperation({ summary: 'Update some fields (category.update)' })
  @ApiOkResponse({ description: 'Updated category.' })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiNotFoundResponse({ description: 'Category not found.' })
  @ApiConflictResponse({
    description: 'Category is deleted, or name or slug is already used.',
  })
  @ResponseMessage('Category updated successfully')
  update(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categories.update(scope(identity), id, dto);
  }

  @Delete('bulk')
  @HttpCode(200)
  @RequirePermissions('category.delete')
  @ApiOperation({
    summary: 'Move categories to the trash (category.delete)',
    description: 'IDs that are missing or already deleted are skipped.',
  })
  @ApiOkResponse({ description: 'Number of categories deleted.' })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Categories deleted successfully')
  deleteMany(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteDto,
  ) {
    return this.categories.deleteMany(scope(identity), dto.selectedIds);
  }

  @Post('bulk-restore')
  @HttpCode(200)
  @RequirePermissions('category.restore')
  @ApiOperation({
    summary: 'Restore deleted categories as PRIVATE (category.restore)',
    description:
      'IDs that are not in the trash are skipped. One duplicate name or slug restores nothing.',
  })
  @ApiOkResponse({ description: 'Number of categories restored.' })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ApiConflictResponse({ description: 'Name or slug is already used.' })
  @ResponseMessage('Categories restored successfully')
  restoreMany(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteDto,
  ) {
    return this.categories.restoreMany(scope(identity), dto.selectedIds);
  }

  @Delete('bulk-purge')
  @HttpCode(200)
  @RequirePermissions('category.purge')
  @ApiOperation({
    summary: 'Permanently delete categories in the trash (category.purge)',
    description: 'IDs that are not in the trash are skipped.',
  })
  @ApiOkResponse({ description: 'Number of categories removed.' })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Categories permanently deleted successfully')
  purgeMany(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteDto,
  ) {
    return this.categories.purgeMany(scope(identity), dto.selectedIds);
  }
}
