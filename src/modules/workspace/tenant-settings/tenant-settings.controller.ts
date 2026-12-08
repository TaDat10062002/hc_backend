import { Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../auth/decorators/require-permissions.decorator.js';
import { ApiAuthorizationResponses } from '../../auth/decorators/api-authorization-responses.decorator.js';
import { stubResponse } from '../utils/stub-response.js';

@Controller('workspace/tenant-settings')
@ApiTags('Workspace (stub) - Tenant settings')
@ApiAuthorizationResponses()
export class TenantSettingsController {
  @Get()
  @RequirePermissions('tenant_settings.view')
  @ApiOperation({ summary: 'Cần quyền: tenant_settings.view' })
  view() {
    return stubResponse('tenant_settings.view', ['tenant_settings.view']);
  }

  @Patch()
  @RequirePermissions('tenant_settings.update')
  @ApiOperation({ summary: 'Cần quyền: tenant_settings.update' })
  update() {
    return stubResponse('tenant_settings.update', ['tenant_settings.update']);
  }
}
