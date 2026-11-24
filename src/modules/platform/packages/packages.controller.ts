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
import { CreatePackageDto } from './dto/create-package.dto.js';
import { ListPackagesQueryDto } from './dto/list-packages-query.dto.js';
import { UpdatePackageDto } from './dto/update-package.dto.js';
import { UpdatePackageStatusDto } from './dto/update-package-status.dto.js';
import { PackageErrorCode } from './errors/package-errors.js';
import { PackagesService } from './packages.service.js';

@Controller('packages')
@ApiTags('Superadmin - Packages')
@ApiCookieAuth('helpcenter.sid')
@ApiUnauthorizedResponse({
  description: 'Session missing, invalid, or account inactive.',
})
@ApiForbiddenResponse({
  description: 'Only ACTIVE SUPERADMIN accounts may manage packages.',
})
export class PackagesController {
  constructor(private readonly packages: PackagesService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a package with selected system permissions',
    description:
      'SUPERADMIN selects permissionCodes from the system permission catalog. maxUsers is configuration only; user creation is not limited by this API.',
  })
  @ApiCreatedResponse({
    description: 'Package created with its permission codes.',
    content: {
      'application/json': {
        example: {
          success: true,
          message: 'Package created successfully',
          data: {
            id: '11111111-1111-4111-8111-111111111111',
            code: 'PRO',
            name: 'Pro',
            description: null,
            maxUsers: 15,
            status: 'ACTIVE',
            permissionCodes: ['article.create', 'article.read.all'],
            createdAt: '2026-11-16T00:00:00.000Z',
            updatedAt: '2026-11-16T00:00:00.000Z',
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Unknown permissions: PACKAGE_PERMISSION_NOT_FOUND. DTO validation (including duplicate permissions) uses data.errors without a package code.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'One or more permission codes do not exist.',
        code: PackageErrorCode.PERMISSION_NOT_FOUND,
      },
    },
  })
  @ApiConflictResponse({
    description: 'Package code already exists.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package code already exists.',
        code: PackageErrorCode.CODE_ALREADY_EXISTS,
      },
    },
  })
  @ResponseMessage('Package created successfully')
  create(@Req() request: Request, @Body() dto: CreatePackageDto) {
    return this.packages.create(request.session?.userId, dto);
  }

  @Get()
  @ApiOperation({
    summary:
      'List packages with pagination, status filter and code or name search',
  })
  @ApiOkResponse({
    description: 'Items and pagination metadata.',
    content: {
      'application/json': {
        example: {
          success: true,
          message: 'Packages retrieved successfully',
          data: {
            items: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                code: 'PRO',
                name: 'Pro',
                description: null,
                maxUsers: 15,
                status: 'ACTIVE',
                createdAt: '2026-11-16T00:00:00.000Z',
                updatedAt: '2026-11-16T00:00:00.000Z',
              },
            ],
            pagination: {
              page: 1,
              limit: 10,
              total: 1,
              totalPages: 1,
              hasPrevious: false,
              hasNext: false,
            },
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Service pagination check: PACKAGE_INVALID_PAGINATION. DTO validation uses data.errors without a package code.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Invalid page or limit.',
        code: PackageErrorCode.INVALID_PAGINATION,
      },
    },
  })
  @ResponseMessage('Packages retrieved successfully')
  list(@Req() request: Request, @Query() query: ListPackagesQueryDto) {
    return this.packages.list(request.session?.userId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get package details and selected permission codes',
  })
  @ApiOkResponse({ description: 'Package details.' })
  @ApiNotFoundResponse({
    description: 'Package not found.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package not found.',
        code: PackageErrorCode.NOT_FOUND,
      },
    },
  })
  @ResponseMessage('Package retrieved successfully')
  findOne(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.packages.findOne(request.session?.userId, id);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Replace an inactive package without registrations',
    description:
      'SUPERADMIN replaces all package fields and permission codes. The package must currently be INACTIVE and unreferenced by tenant registrations. Status stays INACTIVE; use PATCH /packages/:id/status to change it.',
  })
  @ApiBody({
    type: UpdatePackageDto,
    examples: {
      replace: {
        summary: 'Replace package configuration and permissions',
        value: {
          code: 'PRO',
          name: 'Pro',
          description: 'Gói cho nhóm đang phát triển',
          maxUsers: 15,
          permissionCodes: ['article.create', 'article.read.all'],
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Updated package and its complete permission code list.',
    content: {
      'application/json': {
        example: {
          success: true,
          message: 'Package updated successfully',
          data: {
            id: '11111111-1111-4111-8111-111111111111',
            code: 'PRO',
            name: 'Pro',
            description: 'Gói cho nhóm đang phát triển',
            maxUsers: 15,
            status: 'INACTIVE',
            permissionCodes: ['article.create', 'article.read.all'],
            createdAt: '2026-11-16T00:00:00.000Z',
            updatedAt: '2026-11-16T01:00:00.000Z',
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Unknown permissions: PACKAGE_PERMISSION_NOT_FOUND. DTO validation (including duplicate permissions) uses data.errors without a package code.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'One or more permission codes do not exist.',
        code: PackageErrorCode.PERMISSION_NOT_FOUND,
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Package not found.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package not found.',
        code: PackageErrorCode.NOT_FOUND,
      },
    },
  })
  @ApiConflictResponse({
    description:
      'Package update is not allowed, code is already used, or package changed concurrently.',
    content: {
      'application/json': {
        examples: {
          updateNotAllowed: {
            value: {
              success: false,
              data: null,
              message:
                'Only inactive packages without registrations can be updated.',
              code: PackageErrorCode.UPDATE_NOT_ALLOWED,
            },
          },
          duplicateCode: {
            value: {
              success: false,
              data: null,
              message: 'Package code already exists.',
              code: PackageErrorCode.CODE_ALREADY_EXISTS,
            },
          },
          concurrentModification: {
            value: {
              success: false,
              data: null,
              message: 'Package changed concurrently. Retry.',
              code: PackageErrorCode.CONCURRENT_MODIFICATION,
            },
          },
        },
      },
    },
  })
  @ResponseMessage('Package updated successfully')
  update(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageDto,
  ) {
    return this.packages.update(request.session?.userId, id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Change package status only' })
  @ApiOkResponse({ description: 'Updated package.' })
  @ApiBadRequestResponse({
    description:
      'Only status ACTIVE or INACTIVE is accepted. DTO validation uses data.errors without a package code.',
  })
  @ApiNotFoundResponse({
    description: 'Package not found.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package not found.',
        code: PackageErrorCode.NOT_FOUND,
      },
    },
  })
  @ApiConflictResponse({
    description:
      'Package has a tenant registration and cannot be deactivated, or changed concurrently.',
    content: {
      'application/json': {
        examples: {
          inUse: {
            value: {
              success: false,
              data: null,
              message: 'Package is used by a tenant registration.',
              code: PackageErrorCode.IN_USE,
            },
          },
          concurrentModification: {
            value: {
              success: false,
              data: null,
              message: 'Package changed concurrently. Retry.',
              code: PackageErrorCode.CONCURRENT_MODIFICATION,
            },
          },
        },
      },
    },
  })
  @ResponseMessage('Package status updated successfully')
  updateStatus(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePackageStatusDto,
  ) {
    return this.packages.updateStatus(request.session?.userId, id, dto);
  }

  @Delete('bulk')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete selected inactive packages without registrations',
    description:
      'IDs that are missing, active, or referenced by registrations are skipped. The response count is the number deleted.',
  })
  @ApiOkResponse({
    description: 'Number of packages deleted.',
    schema: {
      example: {
        success: true,
        message: 'Packages deleted successfully',
        data: { count: 2 },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Invalid selectedIds. DTO validation uses data.errors without a package code.',
  })
  @ApiConflictResponse({
    description: 'A package gained a registration reference.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package has a tenant registration.',
        code: PackageErrorCode.IN_USE,
      },
    },
  })
  @ResponseMessage('Packages deleted successfully')
  deleteMany(@Req() request: Request, @Body() dto: BulkDeleteDto) {
    return this.packages.deleteMany(request.session?.userId, dto.selectedIds);
  }

  @Delete(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete an inactive package without registration references',
  })
  @ApiOkResponse({
    description:
      'Package deleted; its links are removed, catalog permissions remain.',
  })
  @ApiConflictResponse({
    description: 'Package is active or referenced by a registration.',
    content: {
      'application/json': {
        examples: {
          deleteNotAllowed: {
            value: {
              success: false,
              data: null,
              message:
                'Only inactive packages without registrations can be deleted.',
              code: PackageErrorCode.DELETE_NOT_ALLOWED,
            },
          },
          inUse: {
            value: {
              success: false,
              data: null,
              message: 'Package has a tenant registration.',
              code: PackageErrorCode.IN_USE,
            },
          },
        },
      },
    },
  })
  @ApiNotFoundResponse({
    description: 'Package not found.',
    schema: {
      example: {
        success: false,
        data: null,
        message: 'Package not found.',
        code: PackageErrorCode.NOT_FOUND,
      },
    },
  })
  @ResponseMessage('Package deleted successfully')
  delete(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.packages.delete(request.session?.userId, id);
  }
}
