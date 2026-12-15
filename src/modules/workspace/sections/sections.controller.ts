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
  ApiBody,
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
import { CreateSectionDto } from './dto/create-section.dto.js';
import { ListSectionsQueryDto } from './dto/list-sections-query.dto.js';
import { ListTrashedSectionsQueryDto } from './dto/list-trashed-sections-query.dto.js';
import { MoveSectionDto } from './dto/move-section.dto.js';
import { UpdateSectionDto } from './dto/update-section.dto.js';
import { SectionsService } from './sections.service.js';

const categoryId = '22222222-2222-4222-8222-222222222222';
const sectionExample = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Bắt đầu nhanh',
  slug: 'bat-dau-nhanh',
  description: null,
  status: 'PRIVATE',
  category: { id: categoryId, name: 'Thông tin tổng quan', status: 'PUBLIC' },
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
  createdBy: { id: '33333333-3333-4333-8333-333333333333', name: 'Nguyễn An' },
  updatedBy: { id: '33333333-3333-4333-8333-333333333333', name: 'Nguyễn An' },
  deletedBy: null,
};
const pagination = {
  page: 1,
  limit: 10,
  total: 1,
  totalPages: 1,
  hasPrevious: false,
  hasNext: false,
};
const response = (message: string, data: unknown) => ({
  'application/json': { example: { success: true, message, data } },
});

// The guard only lets identities with a tenant through permission checks.
const scope = (identity: Identity) => ({
  tenantId: identity.tenantId!,
  actorId: identity.id,
});

@Controller('workspace/sections')
@ApiTags('Workspace - Sections')
@ApiCookieAuth('helpcenter.sid')
@ApiAuthorizationResponses()
export class SectionsController {
  constructor(private readonly sections: SectionsService) {}

  @Post()
  @RequirePermissions('section.create')
  @ApiOperation({
    summary: 'Create a PRIVATE section in a category (section.create)',
  })
  @ApiBody({
    type: CreateSectionDto,
    examples: {
      create: {
        value: { categoryId, name: 'Bắt đầu nhanh', slug: 'bat-dau-nhanh' },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'New section.',
    content: response('Section created successfully', sectionExample),
  })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiNotFoundResponse({ description: 'Category not found.' })
  @ApiConflictResponse({
    description:
      'Category is deleted, or name or slug is already used in the category.',
  })
  @ResponseMessage('Section created successfully')
  create(@CurrentIdentity() identity: Identity, @Body() dto: CreateSectionDto) {
    return this.sections.create(scope(identity), dto);
  }

  @Get()
  @RequirePermissions('section.read')
  @ApiOperation({
    summary: 'List PUBLIC and PRIVATE sections (section.read)',
    description: 'Most recently changed first.',
  })
  @ApiOkResponse({
    description: 'Items and pagination metadata.',
    content: response('Sections retrieved successfully', {
      items: [sectionExample],
      pagination,
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid query.' })
  @ResponseMessage('Sections retrieved successfully')
  list(
    @CurrentIdentity() identity: Identity,
    @Query() query: ListSectionsQueryDto,
  ) {
    return this.sections.list(scope(identity), query);
  }

  @Get('trash')
  @RequirePermissions('section.trash.read')
  @ApiOperation({
    summary: 'List deleted sections (section.trash.read)',
    description:
      'Most recently deleted first. `category.status` is DELETED when the section cannot be restored before its category is.',
  })
  @ApiOkResponse({
    description: 'Items and pagination metadata.',
    content: response('Deleted sections retrieved successfully', {
      items: [{ ...sectionExample, status: 'DELETED' }],
      pagination,
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid query.' })
  @ResponseMessage('Deleted sections retrieved successfully')
  listTrash(
    @CurrentIdentity() identity: Identity,
    @Query() query: ListTrashedSectionsQueryDto,
  ) {
    return this.sections.listTrash(scope(identity), query);
  }

  @Delete('bulk')
  @HttpCode(200)
  @RequirePermissions('section.delete')
  @ApiOperation({
    summary: 'Move sections to the trash (section.delete)',
    description: 'IDs that are missing or already deleted are skipped.',
  })
  @ApiOkResponse({
    description: 'Number of sections deleted.',
    content: response('Sections deleted successfully', { count: 2 }),
  })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Sections deleted successfully')
  deleteMany(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteDto,
  ) {
    return this.sections.deleteMany(scope(identity), dto.selectedIds);
  }

  @Post('bulk-restore')
  @HttpCode(200)
  @RequirePermissions('section.restore')
  @ApiOperation({
    summary: 'Restore deleted sections as PRIVATE (section.restore)',
    description:
      'IDs that are not in the trash are skipped. A deleted parent category, or one duplicate name or slug, restores nothing.',
  })
  @ApiOkResponse({
    description: 'Number of sections restored.',
    content: response('Sections restored successfully', { count: 2 }),
  })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ApiConflictResponse({
    description:
      'A parent category is deleted, or name or slug is already used in the category.',
  })
  @ResponseMessage('Sections restored successfully')
  restoreMany(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteDto,
  ) {
    return this.sections.restoreMany(scope(identity), dto.selectedIds);
  }

  @Delete('bulk-purge')
  @HttpCode(200)
  @RequirePermissions('section.purge')
  @ApiOperation({
    summary: 'Permanently delete sections in the trash (section.purge)',
    description: 'IDs that are not in the trash are skipped.',
  })
  @ApiOkResponse({
    description: 'Number of sections removed.',
    content: response('Sections permanently deleted successfully', {
      count: 2,
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Sections permanently deleted successfully')
  purgeMany(@CurrentIdentity() identity: Identity, @Body() dto: BulkDeleteDto) {
    return this.sections.purgeMany(scope(identity), dto.selectedIds);
  }

  @Get(':id')
  @RequirePermissions('section.read')
  @ApiOperation({ summary: 'Get a section (section.read)' })
  @ApiOkResponse({
    description: 'Section details.',
    content: response('Section retrieved successfully', sectionExample),
  })
  @ApiNotFoundResponse({ description: 'Section not found or deleted.' })
  @ResponseMessage('Section retrieved successfully')
  findOne(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sections.findOne(scope(identity), id);
  }

  @Patch(':id')
  @RequirePermissions('section.update')
  @ApiOperation({
    summary: 'Update some fields (section.update)',
    description: 'The category cannot change here; use the move route.',
  })
  @ApiBody({
    type: UpdateSectionDto,
    examples: {
      update: { value: { name: 'Hướng dẫn nhanh', slug: 'huong-dan-nhanh' } },
    },
  })
  @ApiOkResponse({
    description: 'Updated section.',
    content: response('Section updated successfully', sectionExample),
  })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiNotFoundResponse({ description: 'Section not found.' })
  @ApiConflictResponse({
    description:
      'Section is deleted, or name or slug is already used in the category.',
  })
  @ResponseMessage('Section updated successfully')
  update(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSectionDto,
  ) {
    return this.sections.update(scope(identity), id, dto);
  }

  @Post(':id/move')
  @HttpCode(200)
  @RequirePermissions('section.move')
  @ApiOperation({
    summary: 'Move a section to another category (section.move)',
    description:
      'The destination must be a live category with no section of the same name or slug. Status is kept.',
  })
  @ApiBody({
    type: MoveSectionDto,
    examples: { move: { value: { categoryId } } },
  })
  @ApiOkResponse({
    description: 'Moved section.',
    content: response('Section moved successfully', sectionExample),
  })
  @ApiBadRequestResponse({
    description: 'Invalid body, or the section is already in this category.',
  })
  @ApiNotFoundResponse({ description: 'Section or category not found.' })
  @ApiConflictResponse({
    description:
      'Section or destination category is deleted, or name or slug is already used there.',
  })
  @ResponseMessage('Section moved successfully')
  move(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MoveSectionDto,
  ) {
    return this.sections.move(scope(identity), id, dto.categoryId);
  }

  @Delete(':id/purge')
  @HttpCode(200)
  @RequirePermissions('section.purge')
  @ApiOperation({
    summary: 'Permanently delete one section in the trash (section.purge)',
  })
  @ApiOkResponse({
    description: 'Number of sections removed.',
    content: response('Section permanently deleted successfully', {
      count: 1,
    }),
  })
  @ApiNotFoundResponse({
    description: 'Section not found or not in the trash.',
  })
  @ResponseMessage('Section permanently deleted successfully')
  purge(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sections.purge(scope(identity), id);
  }
}
