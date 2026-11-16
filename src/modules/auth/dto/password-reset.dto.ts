import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({
    description:
      'Email của tài khoản cần khôi phục. Phản hồi không tiết lộ email có tài khoản hay không.',
    example: 'staff@example.com',
    format: 'email',
  })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    description:
      'Token 64 ký tự hex lấy từ tham số token trong liên kết gửi qua Gmail. Token có hiệu lực 15 phút và chỉ dùng một lần.',
    example: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    minLength: 64,
    maxLength: 64,
    pattern: '^[a-f0-9]{64}$',
  })
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  token: string;

  @ApiProperty({
    description: 'Mật khẩu mới, dài từ 12 đến 128 ký tự.',
    example: 'new-strong-password',
    minLength: 10,
    maxLength: 128,
    format: 'password',
  })
  @IsString()
  @Length(10, 128)
  newPassword: string;
}
