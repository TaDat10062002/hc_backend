import {
  Body,
  Controller,
  Delete,
  Get,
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
import {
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
  createdAt: '2026-11-18T00:00:00.000Z',
  updatedAt: '2026-11-18T00:00:00.000Z',
  package: {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'PRO',
    name: 'Pro',
    description: 'Gói Pro',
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
    summary: 'List tenant registrations with pagination and filters',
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
