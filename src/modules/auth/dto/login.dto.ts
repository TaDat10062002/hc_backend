import { IsEmail, IsNotEmpty, IsString } from 'class-validator';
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
  password: string;
}
