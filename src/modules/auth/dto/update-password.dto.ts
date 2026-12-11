import { IsString, Length, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class UpdatePasswordDto {
  @ApiProperty({
    description: 'Mật khẩu hiện tại của tài khoản đang đăng nhập.',
    example: 'current-password',
    format: 'password',
  })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({
    description:
      'Mật khẩu mới, dài từ 12 đến 128 ký tự. Đổi thành công sẽ hủy session hiện tại.',
    example: 'new-strong-password',
    minLength: 12,
    maxLength: 128,
    format: 'password',
  })
  @IsString()
  @Length(12, 128)
  newPassword: string;
}
