import { Controller, Get, UnauthorizedException } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from '../filters/http-exception.filter.js';
import { SuccessResponseInterceptor } from './success-response.interceptor.js';
import { ResponseMessage } from './response-message.decorator.js';
import { authError, AuthErrorCode } from '../../modules/auth/errors/auth-errors.js';

@Controller('contract')
class ContractController {
  @Get('auth-error')
  authError(): never { throw authError(AuthErrorCode.INVALID_CREDENTIALS, 'Invalid credentials'); }
  @Get('ok')
  @ResponseMessage('Hoàn thành')
  ok() { return { value: 1 }; }

  @Get('empty')
  empty() { return undefined; }

  @Get('error')
  error(): never { throw new UnauthorizedException('Session is invalid'); }
}

describe('API response contract', () => {
  it('uses success, data and message for success and errors', async () => {
    const module = await Test.createTestingModule({
      controllers: [ContractController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
      ],
    }).compile();
    const app = module.createNestApplication();
    await app.init();
    try {
      expect((await request(app.getHttpServer()).get('/contract/ok').expect(200)).body)
        .toEqual({ success: true, data: { value: 1 }, message: 'Hoàn thành' });
      expect((await request(app.getHttpServer()).get('/contract/empty').expect(200)).body)
        .toEqual({ success: true, data: null, message: 'Thành công' });
      expect((await request(app.getHttpServer()).get('/contract/auth-error').expect(401)).body)
        .toEqual({ success: false, data: null, message: 'Invalid credentials', code: 'AUTH_INVALID_CREDENTIALS' });
      expect((await request(app.getHttpServer()).get('/contract/error').expect(401)).body)
        .toEqual({ success: false, data: null, message: 'Session is invalid' });
    } finally {
      await app.close();
    }
  });
});
