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
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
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
import { BulkDeleteUsersDto } from './dto/bulk-delete-users.dto.js';
import { BulkRestoreUsersDto } from './dto/bulk-restore-users.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserPasswordDto } from './dto/user-password.dto.js';
import { UserStatusDto } from './dto/user-status.dto.js';
import { UsersService } from './users.service.js';
import { RetainUsersDto } from './dto/retain-users.dto.js';
import { CreateTenantUserDto } from './dto/create-tenant-user.dto.js';
import { ListTenantUsersQueryDto } from './dto/list-tenant-users-query.dto.js';
import type { Identity } from '../../auth/auth.service.js';
import { CurrentIdentity } from '../../auth/decorators/current-identity.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';

const user = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Nguyễn An',
  email: 'an@example.com',
  avatar_url: null,
  tenant_id: '33333333-3333-4333-8333-333333333333',
  role: 'EDITOR',
  role_id: '55555555-5555-4555-8555-555555555555',
  status: 'ACTIVE',
  tenantStatus: 'ACTIVE',
  createdAt: '2026-11-20T00:00:00Z',
  updatedAt: '2026-11-20T00:00:00Z',
};
const response = (data: unknown) => ({
  'application/json': {
    example: { success: true, message: 'Users request completed', data },
  },
});

@Controller('users')
@Roles('SUPERADMIN')
@ApiAuthorizationResponses()
@ApiTags('Superadmin - Tenant users')
@ApiCookieAuth('helpcenter.sid')
@ApiUnauthorizedResponse({
  description: 'Missing/invalid session or inactive account.',
})
@ApiForbiddenResponse({ description: 'Requires ACTIVE SUPERADMIN.' })
@ApiBadRequestResponse({
  description:
    'Invalid input, unknown fields, invalid role_id UUID, forbidden SUPERADMIN role or pagination.',
  content: {
    'application/json': {
      example: {
        success: false,
        data: null,
        message: 'Invalid page or limit.',
      },
    },
  },
})
@ApiNotFoundResponse({
  description:
    'User is missing or outside tenant-user scope; target tenant or role is missing, or role belongs to another tenant.',
  content: {
    'application/json': {
      example: { success: false, data: null, message: 'User not found.' },
    },
  },
})
@ApiConflictResponse({
  description:
    'Email taken, invalid lifecycle state, tenant/package not eligible, user limit or ACTIVE ADMIN conflict; no partial write.',
  content: {
    'application/json': {
      examples: {
        email: {
          value: {
            success: false,
            data: null,
            message: 'User email already exists.',
          },
        },
        capacity: {
          value: {
            success: false,
            data: null,
            message: 'Tenant user limit reached.',
          },
        },
        admin: {
          value: {
            success: false,
            data: null,
            message: 'Tenant already has an ACTIVE ADMIN.',
          },
        },
      },
    },
  },
})
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({
    summary: 'List tenant users across tenants',
    description:
      'Search name or email and filter by status and tenant_id; created_at DESC/id DESC. Excludes DELETED by default.',
  })
  @ApiOkResponse({
    content: response({
      items: [user],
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
  @ResponseMessage('Users retrieved successfully')
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list('platform', query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get tenant user details, including DELETED' })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User retrieved successfully')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.findOne('platform', id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create an ACTIVE tenant user',
    description:
      'Requires name, email, password, tenant_id and role_id (UUID). Use a role from the tenant role cursor or a system role other than SUPERADMIN. The old role field and confirmPassword are rejected; tenant_id remains required. Target tenant and registration must be ACTIVE, package must exist, capacity must be available. Email must be unique among non-DELETED users. Existing ADMIN checks and tenant-registration activation remain unchanged.',
  })
  @ApiCreatedResponse({ content: response(user) })
  @ResponseMessage('User created successfully')
  create(@Body() dto: CreateUserDto) {
    return this.users.create('platform', dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update the name, email and/or role of a tenant user',
    description:
      'Accepts name, email and role_id (UUID), at least one of them. Email must not belong to another non-DELETED user (409 otherwise). The role must belong to the tenant of the user or be a system role other than SUPERADMIN; a tenant keeps at most one ACTIVE ADMIN. Tenant cannot be changed. DELETED users cannot be updated, except that a DELETED ADMIN accepts role_id without name or email and stays DELETED.',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User updated successfully')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update('platform', id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Set ACTIVE or INACTIVE on a non-deleted tenant user',
  })
  @ApiOkResponse({ content: response({ ...user, status: 'INACTIVE' }) })
  @ResponseMessage('User status updated successfully')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserStatusDto,
  ) {
    return this.users.setStatus('platform', id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Soft-delete a user, preserving linked data and releasing capacity',
  })
  @ApiOkResponse({ content: response({ ...user, status: 'DELETED' }) })
  @ResponseMessage('User deleted successfully')
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.delete('platform', id);
  }

  @Post('bulk-delete')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Soft-delete 1–100 tenant users atomically',
    description:
      'Accepts unique UUIDs in ids. Preserves linked data. Returns 400 for invalid input, 404 if any user is missing/outside scope, 409 if any user is already DELETED. Errors roll back the whole batch. Identity caches are cleared after commit.',
  })
  @ApiOkResponse({ content: response({ deletedCount: 2 }) })
  @ResponseMessage('Users deleted successfully')
  bulkDelete(@Body() dto: BulkDeleteUsersDto) {
    return this.users.bulkDelete('platform', dto);
  }

  @Post('bulk-restore')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restore 1–100 DELETED tenant users to ACTIVE atomically',
    description:
      'Accepts unique UUIDs in ids. Retains tenant/role. Requires ACTIVE tenants and registrations, available package capacity for the entire batch and at most one ACTIVE ADMIN per tenant, including users in this batch. Returns 400 for invalid input, 404 for missing/out-of-scope users or tenants, 409 for invalid state, admission or ADMIN conflicts. Errors roll back the entire batch; identity caches are cleared after commit.',
  })
  @ApiOkResponse({ content: response({ restoredCount: 2 }) })
  @ResponseMessage('Users restored successfully')
  bulkRestore(@Body() dto: BulkRestoreUsersDto) {
    return this.users.bulkRestore('platform', dto);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restore a DELETED user to ACTIVE',
    description:
      'Retains tenant/role. Checks target eligibility, ACTIVE+INACTIVE+RETAINED capacity and unique ACTIVE ADMIN; all failures leave DELETED unchanged.',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User restored successfully')
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.restore('platform', id);
  }

  @Patch(':id/password')
  @ApiOperation({
    summary: 'Set a tenant user password directly',
    description:
      'Requires 10–128 characters, no old password. Not for DELETED users. Existing sessions are not revoked; the new password applies to subsequent sign-ins.',
  })
  @ApiOkResponse({ content: response({ success: true }) })
  @ResponseMessage('User password updated successfully')
  password(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserPasswordDto,
  ) {
    return this.users.password('platform', id, dto);
  }
}

const tenantScope = (identity: Identity) => ({
  // @Roles('ADMIN') guarantees a tenant.
  tenantId: identity.tenantId!,
  actorId: identity.id,
});

@Controller('tenant/users')
@Roles('ADMIN')
@ApiAuthorizationResponses()
@ApiTags('Admin - Tenant users')
@ApiBadRequestResponse({
  description:
    'Invalid input or unknown fields (tenant_id is not accepted), or an ADMIN/SUPERADMIN role was requested.',
})
@ApiNotFoundResponse({
  description:
    'User or role is missing, belongs to another tenant, or the user is another ADMIN; no partial write.',
})
@ApiConflictResponse({
  description:
    'Action on your own account, email taken, invalid lifecycle state, tenant/package not eligible, user limit or ACTIVE ADMIN conflict; no partial write.',
})
export class TenantUsersController {
  constructor(private readonly users: UsersService) {}

  @Put('retained')
  @ApiOperation({
    summary: 'Choose which users keep access while your tenant is EXCEEDED',
    description:
      'Replaces the whole selection; an empty array clears it. You always take one seat and stay ACTIVE. Returns 409 when the tenant is not EXCEEDED, a user is INACTIVE/DELETED or the package limit is exceeded, 404 for users outside your tenant. No partial write.',
  })
  @ApiOkResponse({ content: response({ retainedCount: 2 }) })
  @ResponseMessage('Retained users updated successfully')
  retain(@CurrentIdentity() identity: Identity, @Body() dto: RetainUsersDto) {
    return this.users.retain(tenantScope(identity), dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List users of your tenant, excluding ADMIN accounts',
  })
  @ApiOkResponse({
    content: response({
      items: [user],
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
  @ResponseMessage('Users retrieved successfully')
  list(
    @CurrentIdentity() identity: Identity,
    @Query() query: ListTenantUsersQueryDto,
  ) {
    return this.users.list(tenantScope(identity), query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a non-ADMIN user of your tenant, including DELETED',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User retrieved successfully')
  findOne(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.findOne(tenantScope(identity), id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an ACTIVE user in your tenant' })
  @ApiCreatedResponse({ content: response(user) })
  @ResponseMessage('User created successfully')
  create(
    @CurrentIdentity() identity: Identity,
    @Body() dto: CreateTenantUserDto,
  ) {
    return this.users.create(tenantScope(identity), {
      ...dto,
      tenant_id: identity.tenantId!,
    });
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update the name, email and/or role of a user in your tenant',
    description:
      'Accepts name, email and role_id (UUID), at least one of them. Email must not belong to another non-DELETED user (409). The role must belong to your tenant or be a system role other than ADMIN/SUPERADMIN (400 for ADMIN). Not on yourself, ADMIN accounts or DELETED users.',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User updated successfully')
  update(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(tenantScope(identity), id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Set ACTIVE or INACTIVE; not on yourself' })
  @ApiOkResponse({ content: response({ ...user, status: 'INACTIVE' }) })
  @ResponseMessage('User status updated successfully')
  setStatus(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserStatusDto,
  ) {
    return this.users.setStatus(tenantScope(identity), id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Soft-delete a user; not yourself' })
  @ApiOkResponse({ content: response({ ...user, status: 'DELETED' }) })
  @ResponseMessage('User deleted successfully')
  delete(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.delete(tenantScope(identity), id);
  }

  @Post('bulk-delete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Soft-delete 1–100 users atomically' })
  @ApiOkResponse({ content: response({ deletedCount: 2 }) })
  @ResponseMessage('Users deleted successfully')
  bulkDelete(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkDeleteUsersDto,
  ) {
    return this.users.bulkDelete(tenantScope(identity), dto);
  }

  @Post('bulk-restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore 1–100 DELETED users atomically' })
  @ApiOkResponse({ content: response({ restoredCount: 2 }) })
  @ResponseMessage('Users restored successfully')
  bulkRestore(
    @CurrentIdentity() identity: Identity,
    @Body() dto: BulkRestoreUsersDto,
  ) {
    return this.users.bulkRestore(tenantScope(identity), dto);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a DELETED user to ACTIVE' })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User restored successfully')
  restore(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.restore(tenantScope(identity), id);
  }

  @Patch(':id/password')
  @ApiOperation({
    summary: 'Set the password of another user in your tenant',
    description: 'Use /auth/update-password for your own password.',
  })
  @ApiOkResponse({ content: response({ success: true }) })
  @ResponseMessage('User password updated successfully')
  password(
    @CurrentIdentity() identity: Identity,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserPasswordDto,
  ) {
    return this.users.password(tenantScope(identity), id, dto);
  }
}
