import { Controller, Get } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ResponseMessage } from '../../../common/response/response-message.decorator.js';
import { SystemPermissionsService } from './system-permissions.service.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';

@Controller('system-permissions')
@Roles('SUPERADMIN')
@ApiAuthorizationResponses()
@ApiTags('Superadmin - System permissions')
export class SystemPermissionsController {
  constructor(private readonly permissions: SystemPermissionsService) {}

  @Get()
  @ApiCookieAuth('helpcenter.sid')
  @ApiOperation({ summary: 'Get the full permission catalog for plan creation' })
  @ApiOkResponse({ description: 'The full catalog of 52 system permissions.' })
  @ApiUnauthorizedResponse({ description: 'Sign-in is required, the session is invalid, or the account is inactive.' })
  @ApiForbiddenResponse({ description: 'Only SUPERADMIN accounts can view the catalog.' })
  @ResponseMessage('System permission catalog retrieved successfully')
  async findAll() {
    return this.permissions.findAll();
  }
}
