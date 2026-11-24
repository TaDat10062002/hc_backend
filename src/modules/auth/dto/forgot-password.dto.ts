import { IsEmail } from 'class-validator';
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
