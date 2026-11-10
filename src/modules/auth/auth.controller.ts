import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { SESSION_COOKIE_NAME } from './session.service.js';
import { LoginDto } from './dto/login.dto.js';
import {
  Authenticated,
  CachedIdentity,
  Public,
} from '../../common/authorization/authorization.decorators.js';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

@Controller('auth')
@ApiTags('Authentication')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Đăng nhập và tạo phiên làm việc' })
  @ApiOkResponse({
    description:
      'Đăng nhập thành công; phiên được lưu trong cookie helpcenter.sid.',
  })
  @ApiBadRequestResponse({
    description: 'Email hoặc mật khẩu không đúng định dạng.',
  })
  @ApiUnauthorizedResponse({ description: 'Thông tin đăng nhập không hợp lệ.' })
  async login(@Body() body: LoginDto, @Req() req: Request) {
    return this.auth.login(body.email, body.password, req);
  }

  @Get('me')
  @CachedIdentity()
  @ApiOperation({ summary: 'Lấy thông tin tài khoản của phiên hiện tại' })
  @ApiCookieAuth('helpcenter.sid')
  @ApiOkResponse({ description: 'Thông tin tài khoản hiện tại.' })
  @ApiUnauthorizedResponse({
    description: 'Phiên không hợp lệ hoặc đã hết hạn.',
  })
  async me(@Req() req: Request) {
    return this.auth.currentSession(req);
  }

  @Post('logout')
  @Authenticated()
  @HttpCode(200)
  @ApiOperation({ summary: 'Đăng xuất và hủy phiên hiện tại' })
  @ApiCookieAuth('helpcenter.sid')
  @ApiOkResponse({ description: 'Phiên đã được hủy.' })
  @ApiUnauthorizedResponse({
    description: 'Phiên không hợp lệ hoặc đã hết hạn.',
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req);
    res.clearCookie(SESSION_COOKIE_NAME);
    return { success: true };
  }
}
