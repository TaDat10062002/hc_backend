import { Logger, type ArgumentsHost, type HttpException } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { HttpExceptionFilter } from '../../../common/filters/http-exception.filter.js';
import {
  identityUnavailableError,
  permissionDeniedError,
  roleRequiredError,
} from '../errors/authorization-errors.js';

describe('Authorization errors', () => {
  it.each<[HttpException, number, string]>([
    [roleRequiredError(), 403, 'AUTHZ_ROLE_REQUIRED'],
    [permissionDeniedError(), 403, 'AUTHZ_PERMISSION_DENIED'],
    [
      identityUnavailableError(new Error('database')),
      503,
      'AUTHZ_IDENTITY_UNAVAILABLE',
    ],
  ])('keeps the code in the error body (%#)', (error, status, code) => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const reply = vi.fn();
    const filter = new HttpExceptionFilter({
      httpAdapter: { reply },
    } as unknown as HttpAdapterHost);
    filter.catch(error, {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', url: '/' }),
        getResponse: () => ({}),
      }),
    } as unknown as ArgumentsHost);
    expect(reply).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ success: false, data: null, code }),
      status,
    );
    vi.restoreAllMocks();
  });
});
