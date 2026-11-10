import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { SESSION_COOKIE_NAME } from './session.service.js';
import { LoginDto } from './dto/login.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdatePasswordDto } from './dto/update-password.dto.js';
import {
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/password-reset.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import { ResponseMessage } from '../../common/response/response-message.decorator.js';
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
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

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
  @ResponseMessage('Đăng nhập thành công')
  async login(@Body() body: LoginDto, @Req() req: Request) {
    await this.auth.login(body.email, body.password, req);
  }

  @Post('forgot-password')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Yêu cầu liên kết đặt lại mật khẩu' })
  @ResponseMessage('Nếu tài khoản hợp lệ, liên kết đặt lại mật khẩu sẽ được gửi')
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    await this.passwordReset.request(body.email);
  }

  @Post('reset-password')
  @Public()
  @HttpCode(200)
  @ApiOperation({ summary: 'Đặt lại mật khẩu bằng liên kết' })
  @ResponseMessage('Đặt lại mật khẩu thành công')
  async resetPassword(@Body() body: ResetPasswordDto) {
    await this.passwordReset.reset(body.token, body.newPassword);
  }

  @Get('me')
  @CachedIdentity()
  @ApiOperation({ summary: 'Lấy thông tin tài khoản của phiên hiện tại' })
  @ApiCookieAuth('helpcenter.sid')
  @ApiOkResponse({ description: 'Thông tin tài khoản hiện tại.' })
  @ApiUnauthorizedResponse({
    description: 'Phiên không hợp lệ hoặc đã hết hạn.',
  })
  @ResponseMessage('Lấy thông tin tài khoản thành công')
  async me(@Req() req: Request) {
    const identity = await this.auth.currentSession(req);
    return {
      id: identity.id,
      email: identity.email,
      name: identity.name,
      avatar_url: identity.avatar_url,
      tenantId: identity.tenantId,
      role: identity.role,
      permissions: identity.permissions,
    };
  }

  @Patch('update-profile')
  @Authenticated()
  @ApiCookieAuth('helpcenter.sid')
  @ApiOperation({ summary: 'Cập nhật hồ sơ cá nhân' })
  @ResponseMessage('Cập nhật hồ sơ thành công')
  async updateProfile(@Body() body: UpdateProfileDto, @Req() req: Request) {
    const identity = await this.auth.updateProfile(req, body);
    return { name: identity.name, avatar_url: identity.avatar_url };
  }

  @Patch('update-password')
  @Authenticated()
  @ApiCookieAuth('helpcenter.sid')
  @ApiOperation({ summary: 'Đổi mật khẩu và kết thúc phiên hiện tại' })
  @ResponseMessage('Đổi mật khẩu thành công, vui lòng đăng nhập lại')
  async updatePassword(
    @Body() body: UpdatePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.updatePassword(req, body.currentPassword, body.newPassword);
    res.clearCookie(SESSION_COOKIE_NAME);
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
  @ResponseMessage('Đăng xuất thành công')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req);
    res.clearCookie(SESSION_COOKIE_NAME);
  }
}
