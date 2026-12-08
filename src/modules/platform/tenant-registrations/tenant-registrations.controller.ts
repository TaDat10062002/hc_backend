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
} from '@nestjs/common';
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
import { ActivateTenantRegistrationDto } from './dto/activate-tenant-registration.dto.js';
import { CreateTenantRegistrationDto } from './dto/create-tenant-registration.dto.js';
import { ListTenantRegistrationsQueryDto } from './dto/list-tenant-registrations-query.dto.js';
import { UpdateTenantRegistrationDto } from './dto/update-tenant-registration.dto.js';
import { UpgradeTenantRegistrationDto } from './dto/upgrade-tenant-registration.dto.js';
import { TenantRegistrationsService } from './tenant-registrations.service.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';

const registrationExample = {
  id: '33333333-3333-4333-8333-333333333333',
  tenantId: '22222222-2222-4222-8222-222222222222',
  tenantEmail: 'contact@acme.com',
  packageId: '11111111-1111-4111-8111-111111111111',
  status: 'PENDING',
  startedAt: null,
  endedAt: null,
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
@Roles('SUPERADMIN')
@ApiAuthorizationResponses()
@ApiTags('Superadmin - Tenant registrations')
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

  @Post(':id/upgrade')
  @HttpCode(200)
  @ApiOperation({ summary: 'Upgrade ACTIVE HC_FREE registration to HC_PRO' })
  @ApiBody({ type: UpgradeTenantRegistrationDto })
  @ApiOkResponse({
    content: response(
      'Tenant registration package changed successfully',
      registrationExample,
    ),
  })
  @ApiBadRequestResponse({
    description: 'Invalid UUID or missing/invalid started_at and ended_at.',
  })
  @ApiNotFoundResponse({
    description: 'Registration or target package missing.',
  })
  @ApiConflictResponse({ description: 'Invalid source status or package.' })
  @ResponseMessage('Tenant registration package changed successfully')
  upgrade(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpgradeTenantRegistrationDto,
  ) {
    return this.registrations.changePackage(id, 'HC_PRO', dto);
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
  downgrade(@Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.changePackage(id, 'HC_FREE');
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
  create(@Body() dto: CreateTenantRegistrationDto) {
    return this.registrations.create(dto);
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
  list(@Query() query: ListTenantRegistrationsQueryDto) {
    return this.registrations.list(query);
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
  deleteMany(@Body() dto: BulkDeleteDto) {
    return this.registrations.deleteMany(dto.selectedIds);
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
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.findOne(id);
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
    description:
      'Registration already active, admin email already used, or tenant already has an ACTIVE ADMIN.',
  })
  @ResponseMessage('Tenant registration activated successfully')
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActivateTenantRegistrationDto,
  ) {
    return this.registrations.activate(id, dto);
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTenantRegistrationDto,
  ) {
    return this.registrations.update(id, dto);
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
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.registrations.delete(id);
  }
}
