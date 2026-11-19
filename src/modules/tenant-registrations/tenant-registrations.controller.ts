import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import { ResponseMessage } from '../../common/response/response-message.decorator.js';
import { BulkDeleteDto } from '../../common/dto/bulk-delete.dto.js';
import {
  ActivateTenantRegistrationDto,
  CreateTenantRegistrationDto,
  ListTenantRegistrationsQueryDto,
  UpdateTenantRegistrationDto,
} from './dto/tenant-registration.dto.js';
import { TenantRegistrationsService } from './tenant-registrations.service.js';

const registrationExample = {
  id: '33333333-3333-4333-8333-333333333333',
  tenantId: '22222222-2222-4222-8222-222222222222',
  tenantEmail: 'contact@acme.com',
  packageId: '11111111-1111-4111-8111-111111111111',
  status: 'PENDING',
  startedAt: null,
  endedAt: null,
  cancelledAt: null,
  createdAt: '2026-11-18T00:00:00.000Z',
  updatedAt: '2026-11-18T00:00:00.000Z',
  package: {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'HC_PRO',
    name: 'HC_PRO',
    description: 'Gói HC_PRO',
    maxUsers: 15,
  },
};
const response = (message: string, data: unknown) => ({
  'application/json': { example: { success: true, message, data } },
});

@Controller('tenant-registrations')
@ApiTags('Tenant registrations')
@ApiCookieAuth('helpcenter.sid')
@ApiUnauthorizedResponse({
  description: 'Session missing, invalid, or account inactive.',
})
@ApiForbiddenResponse({
  description:
    'Only ACTIVE SUPERADMIN accounts may manage tenant registrations.',
})
export class TenantRegistrationsController {
  constructor(private readonly registrations: TenantRegistrationsService) {}

  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reactivate a cancelled tenant registration' })
  @ApiOkResponse({ content: response('Tenant registration reactivated successfully', registrationExample) })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Registration not found.' })
  @ApiConflictResponse({ description: 'Registration is not cancelled.' })
  @ResponseMessage('Tenant registration reactivated successfully')
  reactivate(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.reactivate(request.session?.userId, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel a tenant registration' })
  @ApiOkResponse({ content: response('Tenant registration cancelled successfully', { ...registrationExample, status: 'CANCELLED', cancelledAt: '2026-11-19T00:00:00.000Z' }) })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Registration not found.' })
  @ResponseMessage('Tenant registration cancelled successfully')
  cancel(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.cancel(request.session?.userId, id);
  }

  @Post(':id/upgrade')
  @HttpCode(200)
  @ApiOperation({ summary: 'Upgrade ACTIVE HC_FREE registration to HC_PRO' })
  @ApiOkResponse({
    content: response(
      'Tenant registration package changed successfully',
      registrationExample,
    ),
  })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({
    description: 'Registration or target package missing.',
  })
  @ApiConflictResponse({ description: 'Invalid source status or package.' })
  @ResponseMessage('Tenant registration package changed successfully')
  upgrade(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.changePackage(
      request.session?.userId,
      id,
      'HC_PRO',
    );
  }

  @Post(':id/downgrade')
  @HttpCode(200)
  @ApiOperation({ summary: 'Downgrade ACTIVE HC_PRO registration to HC_FREE' })
  @ApiOkResponse({
    content: response(
      'Tenant registration package changed successfully',
      registrationExample,
    ),
  })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({
    description: 'Registration or target package missing.',
  })
  @ApiConflictResponse({
    description: 'Invalid source status/package or user limit exceeded.',
  })
  @ResponseMessage('Tenant registration package changed successfully')
  downgrade(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.changePackage(
      request.session?.userId,
      id,
      'HC_FREE',
    );
  }

  @Post()
  @ApiOperation({ summary: 'Create a pending tenant registration' })
  @ApiBody({ type: CreateTenantRegistrationDto })
  @ApiCreatedResponse({
    content: response(
      'Tenant registration created successfully',
      registrationExample,
    ),
  })
  @ApiBadRequestResponse({
    description: 'Invalid body, tenant ID, or package ID.',
  })
  @ApiConflictResponse({ description: 'Tenant already has a registration.' })
  @ResponseMessage('Tenant registration created successfully')
  create(@Req() request: Request, @Body() dto: CreateTenantRegistrationDto) {
    return this.registrations.create(request.session?.userId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List tenant registrations with pagination, filters, and search',
  })
  @ApiOkResponse({
    content: response('Tenant registrations retrieved successfully', {
      items: [registrationExample],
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
  @ResponseMessage('Tenant registrations retrieved successfully')
  list(
    @Req() request: Request,
    @Query() query: ListTenantRegistrationsQueryDto,
  ) {
    return this.registrations.list(request.session?.userId, query);
  }

  @Delete('bulk')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Hard-delete selected pending tenant registrations',
    description:
      'Missing or non-pending registrations are skipped. Returns the number deleted.',
  })
  @ApiBody({ type: BulkDeleteDto })
  @ApiOkResponse({
    content: response('Tenant registrations deleted successfully', {
      count: 2,
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid selectedIds.' })
  @ResponseMessage('Tenant registrations deleted successfully')
  deleteMany(@Req() request: Request, @Body() dto: BulkDeleteDto) {
    return this.registrations.deleteMany(
      request.session?.userId,
      dto.selectedIds,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a tenant registration' })
  @ApiOkResponse({
    content: response(
      'Tenant registration retrieved successfully',
      registrationExample,
    ),
  })
  @ApiNotFoundResponse({ description: 'Tenant registration not found.' })
  @ResponseMessage('Tenant registration retrieved successfully')
  findOne(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.findOne(request.session?.userId, id);
  }

  @Post(':id/active')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Activate a pending tenant registration and create its ADMIN account',
  })
  @ApiBody({ type: ActivateTenantRegistrationDto })
  @ApiOkResponse({
    content: response('Tenant registration activated successfully', {
      registration: {
        ...registrationExample,
        status: 'ACTIVE',
        startedAt: '2026-11-18T00:00:00.000Z',
        endedAt: '2027-11-18T00:00:00.000Z',
      },
      admin: {
        id: '44444444-4444-4444-8444-444444444444',
        name: 'Acme',
        email: 'contact@acme.com',
        tenantId: registrationExample.tenantId,
        role: 'ADMIN',
        status: 'ACTIVE',
        createdAt: '2026-11-18T00:00:00.000Z',
        updatedAt: '2026-11-18T00:00:00.000Z',
        initialPassword: '123456789',
      },
      permissions: [
        {
          code: 'user.read',
          name: 'Xem người dùng',
          description: 'Xem danh sách người dùng',
          groupCode: 'user',
          displayOrder: 10,
        },
      ],
    }),
  })
  @ApiBadRequestResponse({ description: 'Invalid ID, timestamps, or body.' })
  @ApiNotFoundResponse({ description: 'Tenant registration not found.' })
  @ApiConflictResponse({
    description: 'Registration already active or admin email already used.',
  })
  @ResponseMessage('Tenant registration activated successfully')
  activate(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActivateTenantRegistrationDto,
  ) {
    return this.registrations.activate(request.session?.userId, id, dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Change the package of a pending registration' })
  @ApiBody({ type: UpdateTenantRegistrationDto })
  @ApiOkResponse({
    content: response(
      'Tenant registration updated successfully',
      registrationExample,
    ),
  })
  @ApiBadRequestResponse({ description: 'Invalid body or package ID.' })
  @ApiNotFoundResponse({ description: 'Tenant registration not found.' })
  @ApiConflictResponse({
    description: 'Only PENDING registrations can be updated.',
  })
  @ResponseMessage('Tenant registration updated successfully')
  update(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantRegistrationDto,
  ) {
    return this.registrations.update(request.session?.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hard-delete a pending registration' })
  @ApiOkResponse({
    content: response('Tenant registration deleted successfully', {
      id: registrationExample.id,
    }),
  })
  @ApiNotFoundResponse({ description: 'Tenant registration not found.' })
  @ApiConflictResponse({
    description: 'Only PENDING registrations can be deleted.',
  })
  @ResponseMessage('Tenant registration deleted successfully')
  delete(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.delete(request.session?.userId, id);
  }
}
