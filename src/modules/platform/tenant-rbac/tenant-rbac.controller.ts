import {
  BadRequestException,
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
  UsePipes,
  ValidationPipe,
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
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { isUUID } from 'class-validator';
import { BulkRoleDto } from './dto/bulk-role.dto.js';
import { CreateRoleDto } from './dto/create-role.dto.js';
import { DeleteRolesDto } from './dto/delete-roles.dto.js';
import { EmptyRbacQueryDto } from './dto/empty-rbac-query.dto.js';
import { ListRolesCursorDto } from './dto/list-roles-cursor.dto.js';
import { ListRolesDto } from './dto/list-roles.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { TenantRbacService } from './tenant-rbac.service.js';

const roleExample = {
  id: '11111111-1111-4111-8111-111111111111',
  tenant_id: '22222222-2222-4222-8222-222222222222',
  code: 'SUPPORT',
  name: 'Support',
  description: null,
  createdAt: '2026-11-24T00:00:00.000Z',
  updatedAt: '2026-11-24T00:00:00.000Z',
};

const detailExample = {
  ...roleExample,
  permissionCodes: ['user.read'],
  effectivePermissionCodes: ['user.read'],
};

const content = (data: unknown) => ({
  'application/json': {
    example: { success: true, message: 'Thành công', data },
  },
});

function createRbacRoutes(platform: boolean) {
  abstract class RbacRoutes {
    abstract readonly platform: boolean;

    constructor(readonly rbac: TenantRbacService) {}

    context(request: Request) {
      if (this.platform && !isUUID(String(request.params.tenant_id)))
        throw new BadRequestException('Invalid tenant UUID.');
      if (request.body && Object.hasOwn(request.body, 'tenant_id'))
        throw new BadRequestException(
          'tenant_id is not supported in the body.',
        );
      return this.rbac.resolve(
        request.session?.userId,
        this.platform,
        request.params.tenant_id as string | undefined,
      );
    }

    @Get('permissions')
    @ApiOperation({ summary: 'Read current tenant permission snapshot' })
    @ApiOkResponse({
      content: content([
        {
          code: 'user.read',
          name: 'Read users',
          description: 'View users',
          groupCode: 'user',
          displayOrder: 1,
        },
      ]),
      description:
        'Envelope data: array of code, name, description, groupCode, displayOrder.',
    })
    async permissions(
      @Req() request: Request,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.permissions(await this.context(request));
    }

    @Get('roles')
    @ApiOperation({
      summary: 'List tenant roles with pagination and search',
      description: 'Default page 1, default limit 20, maximum 100.',
    })
    @ApiOkResponse({
      description: 'Envelope data: items and pagination metadata.',
      content: content({
        items: [roleExample],
        pagination: {
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
          hasPrevious: false,
          hasNext: false,
        },
      }),
    })
    async list(@Req() request: Request, @Query() query: ListRolesDto) {
      return this.rbac.list(await this.context(request), query);
    }

    @Get('roles/cursor')
    @ApiOperation({
      summary: 'List tenant roles using a cursor',
      description:
        'Default limit 20, maximum 100. Cursor must match tenant and search.',
    })
    @ApiOkResponse({
      description: 'Envelope data: items, nextCursor, hasMore.',
      content: content({
        items: [roleExample],
        nextCursor: null,
        hasMore: false,
      }),
    })
    async listCursor(
      @Req() request: Request,
      @Query() query: ListRolesCursorDto,
    ) {
      return this.rbac.listCursor(await this.context(request), query);
    }

    @Post('roles')
    @ApiOperation({ summary: 'Create a tenant role' })
    @ApiBody({ type: CreateRoleDto })
    @ApiCreatedResponse({
      content: content(detailExample),
      description:
        'Envelope data: role metadata, permissionCodes, effectivePermissionCodes.',
    })
    async create(
      @Req() request: Request,
      @Body() dto: CreateRoleDto,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.create(await this.context(request), dto);
    }

    @Delete('roles')
    @HttpCode(200)
    @ApiOperation({
      summary: 'Delete unused tenant roles',
      description:
        'Any user reference in any status blocks the entire batch. Unassign or change the role first.',
    })
    @ApiBody({ type: DeleteRolesDto })
    @ApiOkResponse({
      description: 'Envelope data: deletedCount.',
      content: content({ deletedCount: 1 }),
    })
    async deleteMany(
      @Req() request: Request,
      @Body() dto: DeleteRolesDto,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.deleteMany(await this.context(request), dto.ids);
    }

    @Post('roles/bulk-assign')
    @HttpCode(200)
    @ApiOperation({
      summary: 'Assign role to tenant users',
      description:
        'Keeps status/tenant. Counts only changed users; zero is valid.',
    })
    @ApiBody({ type: BulkRoleDto })
    @ApiOkResponse({
      description: 'Envelope data: assignedCount.',
      content: content({ assignedCount: 1 }),
    })
    async assign(
      @Req() request: Request,
      @Body() dto: BulkRoleDto,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.bulk(await this.context(request), dto, false);
    }

    @Post('roles/bulk-unassign')
    @HttpCode(200)
    @ApiOperation({
      summary: 'Unassign this role from tenant users',
      description:
        'Null roles are unchanged. A different role conflicts with the entire batch.',
    })
    @ApiBody({ type: BulkRoleDto })
    @ApiOkResponse({
      description: 'Envelope data: unassignedCount.',
      content: content({ unassignedCount: 1 }),
    })
    async unassign(
      @Req() request: Request,
      @Body() dto: BulkRoleDto,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.bulk(await this.context(request), dto, true);
    }

    @Get('roles/:id')
    @ApiOperation({
      summary: 'Read tenant role and configured/effective permissions',
    })
    @ApiOkResponse({
      content: content(detailExample),
      description:
        'Envelope data: role metadata, permissionCodes, effectivePermissionCodes.',
    })
    async findOne(
      @Req() request: Request,
      @Param('id', ParseUUIDPipe) id: string,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.findOne(await this.context(request), id);
    }

    @Patch('roles/:id')
    @ApiOperation({
      summary: 'Update tenant role',
      description:
        'At least one field. Omitted fields are retained. permissionCodes replaces the entire configuration.',
    })
    @ApiBody({ type: UpdateRoleDto })
    @ApiOkResponse({
      description: 'Envelope data: updated role detail.',
      content: content(detailExample),
    })
    async update(
      @Req() request: Request,
      @Param('id', ParseUUIDPipe) id: string,
      @Body() dto: UpdateRoleDto,
      @Query() _query: EmptyRbacQueryDto,
    ) {
      return this.rbac.update(await this.context(request), id, dto);
    }
  }

  if (platform) {
    for (const key of Object.getOwnPropertyNames(RbacRoutes.prototype).filter(
      (k) => !['constructor', 'context'].includes(k),
    )) {
      ApiParam({
        name: 'tenant_id',
        format: 'uuid',
        description: 'Tenant selected by SUPERADMIN.',
      })(
        RbacRoutes.prototype,
        key,
        Object.getOwnPropertyDescriptor(RbacRoutes.prototype, key)!,
      );
    }
  }

  return RbacRoutes;
}

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

@Controller('tenant')
@ApiTags('Admin - Tenant RBAC')
@ApiCookieAuth('helpcenter.sid')
@UsePipes(pipe)
@ApiBadRequestResponse({
  description:
    'Invalid input, unsupported field/query or permissions outside snapshot.',
})
@ApiUnauthorizedResponse({
  description: 'Invalid session or inactive account.',
})
@ApiForbiddenResponse({ description: 'Shared ADMIN with tenant required.' })
@ApiNotFoundResponse({ description: 'Tenant/role/user outside scope.' })
@ApiConflictResponse({
  description: 'Duplicate code, referenced role or conflicting unassignment.',
})
export class TenantRbacController extends createRbacRoutes(false) {
  readonly platform = false;

  constructor(rbac: TenantRbacService) {
    super(rbac);
  }
}

@Controller('tenants/:tenant_id')
@ApiTags('Superadmin - Tenant RBAC')
@ApiCookieAuth('helpcenter.sid')
@UsePipes(pipe)
@ApiParam({
  name: 'tenant_id',
  format: 'uuid',
  description: 'Tenant selected by SUPERADMIN.',
})
@ApiBadRequestResponse({ description: 'Invalid input or cursor.' })
@ApiUnauthorizedResponse({
  description: 'Invalid session or inactive account.',
})
@ApiForbiddenResponse({
  description: 'Shared SUPERADMIN required; ADMIN cannot use this prefix.',
})
@ApiNotFoundResponse({ description: 'Tenant/role/user outside scope.' })
@ApiConflictResponse({
  description: 'Duplicate code, referenced role or conflicting unassignment.',
})
export class PlatformTenantRbacController extends createRbacRoutes(true) {
  readonly platform = true;

  constructor(rbac: TenantRbacService) {
    super(rbac);
  }
}
