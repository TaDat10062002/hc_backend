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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../../common/response/response-message.decorator.js';
import { BulkDeleteDto } from '../../../common/dto/bulk-delete.dto.js';
import { CreateTenantDto } from './dto/create-tenant.dto.js';
import { ListTenantsQueryDto } from './dto/list-tenants-query.dto.js';
import { ListActiveTenantsQueryDto } from './dto/list-active-tenants-query.dto.js';
import { UpdateTenantDto } from './dto/update-tenant.dto.js';
import { UpdateTenantStatusDto } from './dto/update-tenant-status.dto.js';
import { TenantsService } from './tenants.service.js';

const tenantExample = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Acme',
  email: 'contact@acme.com',
  slug: 'acme',
  status: 'ACTIVE',
  createdAt: '2026-11-16T00:00:00.000Z',
  updatedAt: '2026-11-16T00:00:00.000Z',
};
const response = (message: string, data: unknown) => ({
  'application/json': { example: { success: true, message, data } },
});

@Controller('tenants')
@ApiTags('Superadmin - Tenants')
@ApiCookieAuth('helpcenter.sid')
@ApiUnauthorizedResponse({
  description: 'Session missing, invalid, or account inactive.',
})
@ApiForbiddenResponse({
  description: 'Only ACTIVE SUPERADMIN accounts may manage tenants.',
})
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a tenant' })
  @ApiBody({
    type: CreateTenantDto,
    examples: {
      create: {
        value: {
          name: 'Acme',
          email: 'contact@acme.com',
          slug: 'acme',
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'New ACTIVE tenant.',
    content: response('Tenant created successfully', tenantExample),
  })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiConflictResponse({
    description:
      'Email or slug already belongs to a tenant, including a deleted one.',
  })
  @ResponseMessage('Tenant created successfully')
  create(@Req() request: Request, @Body() dto: CreateTenantDto) {
    return this.tenants.create(request.session?.userId, dto);
  }

  @Get()
  @ApiOperation({
    summary:
      'List tenants with pagination, status filter and name or slug search',
  })
  @ApiOkResponse({
    description: 'Items and pagination metadata.',
    content: response('Tenants retrieved successfully', {
      items: [tenantExample],
      pagination: {
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
        hasPrevious: false,
        hasNext: false,
      },
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid query.' })
  @ResponseMessage('Tenants retrieved successfully')
  list(@Req() request: Request, @Query() query: ListTenantsQueryDto) {
    return this.tenants.list(request.session?.userId, query);
  }

  @Get('active')
  @ApiOperation({
    summary: 'List ACTIVE tenants using a microsecond-precision cursor',
  })
  @ApiOkResponse({
    description:
      'ACTIVE tenants only; package eligibility is checked by user write APIs. No total count.',
    content: response('Active tenants retrieved successfully', {
      items: [tenantExample],
      nextCursor: null,
      hasMore: false,
    }),
  })
  @ApiBadRequestResponse({
    description: 'Invalid cursor, unsupported query, or limit outside 1–100.',
  })
  @ResponseMessage('Active tenants retrieved successfully')
  listActive(
    @Req() request: Request,
    @Query() query: ListActiveTenantsQueryDto,
  ) {
    return this.tenants.listActive(request.session?.userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a tenant, including a deleted tenant' })
  @ApiOkResponse({
    description: 'Tenant details.',
    content: response('Tenant retrieved successfully', tenantExample),
  })
  @ApiNotFoundResponse({ description: 'Tenant not found.' })
  @ResponseMessage('Tenant retrieved successfully')
  findOne(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.findOne(request.session?.userId, id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Replace name, email and slug of a non-deleted tenant',
  })
  @ApiBody({
    type: UpdateTenantDto,
    examples: {
      replace: {
        value: {
          name: 'Acme',
          email: 'contact@acme.com',
          slug: 'acme',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Updated tenant; status is unchanged.',
    content: response('Tenant updated successfully', tenantExample),
  })
  @ApiBadRequestResponse({ description: 'Invalid body.' })
  @ApiNotFoundResponse({ description: 'Tenant not found.' })
  @ApiConflictResponse({
    description: 'Tenant is deleted or email or slug is already used.',
  })
  @ResponseMessage('Tenant updated successfully')
  update(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenants.update(request.session?.userId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Set a non-deleted tenant ACTIVE or INACTIVE' })
  @ApiBody({ type: UpdateTenantStatusDto })
  @ApiOkResponse({
    description: 'Updated tenant.',
    content: response('Tenant status updated successfully', {
      ...tenantExample,
      status: 'INACTIVE',
    }),
  })
  @ApiBadRequestResponse({
    description: 'Only ACTIVE or INACTIVE status is accepted.',
  })
  @ApiNotFoundResponse({ description: 'Tenant not found.' })
  @ApiConflictResponse({ description: 'Tenant is deleted.' })
  @ResponseMessage('Tenant status updated successfully')
  updateStatus(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantStatusDto,
  ) {
    return this.tenants.updateStatus(request.session?.userId, id, dto);
  }

  @Delete('bulk')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Soft-delete selected non-deleted tenants',
    description:
      'IDs that are missing or already deleted are skipped. The response count is the number changed to DELETED.',
  })
  @ApiOkResponse({
    description: 'Number of tenants changed to DELETED.',
    content: response('Tenants deleted successfully', { count: 2 }),
  })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Tenants deleted successfully')
  deleteMany(@Req() request: Request, @Body() dto: BulkDeleteDto) {
    return this.tenants.deleteMany(request.session?.userId, dto.selectedIds);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Soft-delete a tenant without removing its users or registration',
  })
  @ApiOkResponse({
    description: 'Tenant is DELETED.',
    content: response('Tenant deleted successfully', {
      ...tenantExample,
      status: 'DELETED',
    }),
  })
  @ApiNotFoundResponse({ description: 'Tenant not found.' })
  @ApiConflictResponse({ description: 'Tenant is already deleted.' })
  @ResponseMessage('Tenant deleted successfully')
  delete(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.delete(request.session?.userId, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a deleted tenant as INACTIVE' })
  @ApiOkResponse({
    description: 'Tenant is INACTIVE after restoration.',
    content: response('Tenant restored successfully', {
      ...tenantExample,
      status: 'INACTIVE',
    }),
  })
  @ApiNotFoundResponse({ description: 'Tenant not found.' })
  @ApiConflictResponse({ description: 'Tenant is not deleted.' })
  @ResponseMessage('Tenant restored successfully')
  restore(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tenants.restore(request.session?.userId, id);
  }
}
