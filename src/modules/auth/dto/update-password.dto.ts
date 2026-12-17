import { IsString, Length, IsNotEmpty, Matches } from 'class-validator';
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
      'Mật khẩu mới, dài từ 12 đến 128 ký tự, có chữ thường, chữ hoa và ký tự đặc biệt. Đổi thành công sẽ hủy session hiện tại.',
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
