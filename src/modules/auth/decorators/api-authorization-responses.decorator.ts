import { applyDecorators } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

// Swagger docs for the responses of the global authorization guard.
export const ApiAuthorizationResponses = () =>
  applyDecorators(
    ApiCookieAuth('helpcenter.sid'),
    ApiUnauthorizedResponse({
      description: 'Chưa đăng nhập hoặc phiên không còn hợp lệ.',
    }),
    ApiForbiddenResponse({ description: 'Không đủ vai trò hoặc quyền.' }),
    ApiServiceUnavailableResponse({
      description:
        'AUTHZ_IDENTITY_UNAVAILABLE: tạm thời không kiểm tra được quyền.',
    }),
  );
