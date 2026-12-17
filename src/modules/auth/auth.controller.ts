import {
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service.js';
import { Public } from './decorators/public.decorator.js';
import {
  SESSION_COOKIE_NAME,
  SessionService,
} from './services/session.service.js';
import { LoginDto } from './dto/login.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdatePasswordDto } from './dto/update-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import {
  AVATAR_MAX_BYTES,
  type UploadedAvatar,
} from './services/avatar.service.js';
import { PasswordResetService } from './services/password-reset.service.js';
import { ResponseMessage } from '../../common/response/response-message.decorator.js';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

@Controller('auth')
@ApiTags('Authentication')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @Post('login')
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

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Yêu cầu liên kết đặt lại mật khẩu' })
  @ResponseMessage(
    'Nếu tài khoản hợp lệ, liên kết đặt lại mật khẩu sẽ được gửi',
  )
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    await this.passwordReset.request(body.email);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đặt lại mật khẩu bằng liên kết' })
  @ResponseMessage('Đặt lại mật khẩu thành công')
  async resetPassword(@Body() body: ResetPasswordDto) {
    await this.passwordReset.reset(body.token, body.newPassword);
  }

  @Get('me')
  @ApiServiceUnavailableResponse({
    description:
      'Tạm thời không kiểm tra được phiên (AUTHZ_IDENTITY_UNAVAILABLE).',
  })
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
      id: identity?.id,
      email: identity?.email,
      name: identity?.name,
      avatar_url: identity?.avatar_url,
      tenantId: identity?.tenantId,
      tenantName: identity?.tenantName,
      role: identity?.role,
      permissions: identity?.permissions,
    };
  }

  @Patch('update-profile')
  @UseInterceptors(
    FileInterceptor('avatar', {
      // +1 byte so a file just over 1MB reaches the service and gets a coded error.
      limits: { fileSize: AVATAR_MAX_BYTES + 1, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Tên hiển thị mới.' },
        avatar: {
          type: 'string',
          format: 'binary',
          description: 'Ảnh đại diện JPG, JPEG hoặc PNG, tối đa 1MB.',
        },
        remove_avatar: {
          type: 'boolean',
          description: 'true để xóa ảnh đại diện hiện tại.',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ, hoặc ảnh sai định dạng (AUTH_AVATAR_INVALID_TYPE) / lớn hơn 1MB (AUTH_AVATAR_TOO_LARGE).',
  })
  @ApiUnauthorizedResponse({
    description: 'Phiên không hợp lệ hoặc đã hết hạn.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Không kiểm tra được phiên (AUTHZ_IDENTITY_UNAVAILABLE) hoặc kho lưu trữ ảnh không khả dụng (STORAGE_UNAVAILABLE).',
  })
  @ApiCookieAuth('helpcenter.sid')
  @ApiOperation({ summary: 'Cập nhật hồ sơ cá nhân (tên và ảnh đại diện)' })
  @ResponseMessage('Cập nhật hồ sơ thành công')
  async updateProfile(
    @Body() body: UpdateProfileDto,
    @UploadedFile() file: UploadedAvatar | undefined,
    @Req() req: Request,
  ) {
    const identity = await this.auth.updateProfile(req, {
      name: body.name,
      remove_avatar: body.remove_avatar,
      file,
    });
    return { name: identity.name, avatar_url: identity.avatar_url };
  }

  @Patch('update-password')
  @ApiUnauthorizedResponse({
    description: 'Phiên không hợp lệ hoặc đã hết hạn.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Tạm thời không kiểm tra được phiên (AUTHZ_IDENTITY_UNAVAILABLE).',
  })
  @ApiCookieAuth('helpcenter.sid')
  @ApiOperation({ summary: 'Đổi mật khẩu và kết thúc phiên hiện tại' })
  @ResponseMessage('Đổi mật khẩu thành công, vui lòng đăng nhập lại')
  async updatePassword(
    @Body() body: UpdatePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.updatePassword(req, body.currentPassword, body.newPassword);
    res.clearCookie(SESSION_COOKIE_NAME, this.sessions.cookieOptions);
  }

  @Post('logout')
  @ApiServiceUnavailableResponse({
    description:
      'Tạm thời không kiểm tra được phiên (AUTHZ_IDENTITY_UNAVAILABLE).',
  })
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
    res.clearCookie(SESSION_COOKIE_NAME, this.sessions.cookieOptions);
  }
}
