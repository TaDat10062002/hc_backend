import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { HttpExceptionFilter } from '../../../../common/filters/http-exception.filter.js';
import { decodeRoleCursor } from '../utils/role-cursor.js';
import { decodeTenantCursor } from '../../tenants/utils/tenant-cursor.js';
import {
  TenantRegistrationErrorCode,
  tenantRegistrationError,
} from '../../tenant-registrations/errors/tenant-registrations-errors.js';
import { UserErrorCode, userError } from '../../users/errors/users-errors.js';

describe('platform business error responses', () => {
  it.each([
    [
      () => decodeRoleCursor('!', 'tenant', ''),
      400,
      'TENANT_RBAC_INVALID_CURSOR',
      'Invalid role cursor.',
    ],
    [
      () => decodeTenantCursor('!'),
      400,
      'TENANT_INVALID_CURSOR',
      'Invalid tenant cursor.',
    ],
    [
      () => {
        throw tenantRegistrationError(
          TenantRegistrationErrorCode.NOT_FOUND,
          'Tenant registration not found.',
          404,
        );
      },
      404,
      'TENANT_REGISTRATION_NOT_FOUND',
      'Tenant registration not found.',
    ],
    [
      () => {
        throw userError(
          UserErrorCode.LIMIT_REACHED,
          'Tenant user limit reached.',
          409,
        );
      },
      409,
      'USER_LIMIT_REACHED',
      'Tenant user limit reached.',
    ],
  ])(
    'returns the module code for a business error',
    (trigger, status, code, message) => {
      let error: unknown;
      try {
        trigger();
      } catch (caught) {
        error = caught;
      }
      const reply = vi.fn();
      const filter = new HttpExceptionFilter({
        httpAdapter: { reply },
      } as unknown as HttpAdapterHost);
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', url: '/' }),
          getResponse: () => ({}),
        }),
      } as unknown as ArgumentsHost;
      filter.catch(error, host);
      expect(reply).toHaveBeenCalledWith(
        expect.anything(),
        { success: false, data: null, message, code },
        status,
      );
    },
  );
});
