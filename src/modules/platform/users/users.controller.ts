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
  Req,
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
import type { Request } from 'express';
import { ResponseMessage } from '../../../common/response/response-message.decorator.js';
import { BulkDeleteUsersDto } from './dto/bulk-delete-users.dto.js';
import { BulkRestoreUsersDto } from './dto/bulk-restore-users.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UserPasswordDto } from './dto/user-password.dto.js';
import { UserStatusDto } from './dto/user-status.dto.js';
import { UsersService } from './users.service.js';

const user = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Nguyễn An',
  email: 'an@example.com',
  avatar_url: null,
  tenant_id: '33333333-3333-4333-8333-333333333333',
  role: 'EDITOR',
  role_id: '55555555-5555-4555-8555-555555555555',
  status: 'ACTIVE',
  createdAt: '2026-11-20T00:00:00Z',
  updatedAt: '2026-11-20T00:00:00Z',
};
const response = (data: unknown) => ({
  'application/json': {
    example: { success: true, message: 'Users request completed', data },
  },
});

@Controller('users')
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
  list(@Req() req: Request, @Query() query: ListUsersQueryDto) {
    return this.users.list(req.session?.userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get tenant user details, including DELETED' })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User retrieved successfully')
  findOne(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.findOne(req.session?.userId, id);
  }

  @Post()
  @ApiOperation({
    summary: 'Create an ACTIVE tenant user',
    description:
      'Requires name, email, password, tenant_id and role_id (UUID). Use a role from the tenant role cursor or a system role other than SUPERADMIN. The old role field and confirmPassword are rejected; tenant_id remains required. Target tenant and registration must be ACTIVE, package must exist, capacity must be available. Email is globally unique including DELETED users. Existing ADMIN checks and tenant-registration activation remain unchanged.',
  })
  @ApiCreatedResponse({ content: response(user) })
  @ResponseMessage('User created successfully')
  create(@Req() req: Request, @Body() dto: CreateUserDto) {
    return this.users.create(req.session?.userId, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update name and/or role of a tenant user',
    description:
      'Accepts only name and role_id; at least one is required. The role must belong to the user tenant or be a system role other than SUPERADMIN. At most one ACTIVE ADMIN per tenant and its role cannot be changed. A DELETED user can only be updated when it is an ADMIN, by sending role_id of a non-ADMIN role.',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User updated successfully')
  update(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(req.session?.userId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Set ACTIVE or INACTIVE on a non-deleted tenant user',
  })
  @ApiOkResponse({ content: response({ ...user, status: 'INACTIVE' }) })
  @ResponseMessage('User status updated successfully')
  setStatus(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserStatusDto,
  ) {
    return this.users.setStatus(req.session?.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Soft-delete a user, preserving linked data and releasing capacity',
  })
  @ApiOkResponse({ content: response({ ...user, status: 'DELETED' }) })
  @ResponseMessage('User deleted successfully')
  delete(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.delete(req.session?.userId, id);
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
  bulkDelete(@Req() req: Request, @Body() dto: BulkDeleteUsersDto) {
    return this.users.bulkDelete(req.session?.userId, dto);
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
  bulkRestore(@Req() req: Request, @Body() dto: BulkRestoreUsersDto) {
    return this.users.bulkRestore(req.session?.userId, dto);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restore a DELETED user to ACTIVE',
    description:
      'Retains tenant/role. Checks target eligibility, ACTIVE+INACTIVE capacity and unique ACTIVE ADMIN; all failures leave DELETED unchanged.',
  })
  @ApiOkResponse({ content: response(user) })
  @ResponseMessage('User restored successfully')
  restore(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.restore(req.session?.userId, id);
  }

  @Patch(':id/password')
  @ApiOperation({
    summary: 'Set a tenant user password directly',
    description:
      'Requires 10–128 characters, no old password. ACTIVE/INACTIVE only. Existing sessions are not revoked; the new password applies to subsequent sign-ins.',
  })
  @ApiOkResponse({ content: response({ success: true }) })
  @ResponseMessage('User password updated successfully')
  password(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UserPasswordDto,
  ) {
    return this.users.password(req.session?.userId, id, dto);
  }
}
