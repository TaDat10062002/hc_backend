import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({
    example: 'staff@example.com',
    description: 'Địa chỉ email của nhân viên.',
  })
  @IsEmail()
  email: string;

  @ApiProperty({
    example: 'your-password',
    description: 'Mật khẩu tài khoản.',
  })
  @IsString()
  @IsNotEmpty()
  @Length(12, 128, { message: 'Mật khẩu phải từ 12 đến 128 ký tự.' })
  @Matches(/[a-z]/, { message: 'Mật khẩu phải có chữ thường.' })
  @Matches(/[A-Z]/, { message: 'Mật khẩu phải có chữ hoa.' })
  @Matches(/[^A-Za-z0-9]/, { message: 'Mật khẩu phải có ký tự đặc biệt.' })
  password: string;
}
