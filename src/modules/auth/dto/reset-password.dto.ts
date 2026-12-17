import { IsString, Length, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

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
    description:
      'Mật khẩu mới, dài từ 12 đến 128 ký tự, có chữ thường, chữ hoa và ký tự đặc biệt.',
    example: 'new-strong-password',
    minLength: 12,
    maxLength: 128,
    format: 'password',
  })
  @IsString()
  @Length(12, 128, { message: 'Mật khẩu phải từ 12 đến 128 ký tự.' })
  @Matches(/[a-z]/, { message: 'Mật khẩu phải có chữ thường.' })
  @Matches(/[A-Z]/, { message: 'Mật khẩu phải có chữ hoa.' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Mật khẩu phải có ký tự đặc biệt.' })
  newPassword: string;
}
