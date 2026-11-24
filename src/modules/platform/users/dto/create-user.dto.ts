import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, IsUUID, Length } from 'class-validator';
import { trim, email } from '../utils/user-transforms.js';

export class CreateUserDto {
  @ApiProperty({ example: 'Nguyễn An' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'an@example.com' })
  @Transform(email)
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 10, maxLength: 128, writeOnly: true })
  @IsString()
  @Length(10, 128)
  password: string;

  @ApiProperty({ format: 'uuid' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  tenant_id: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'ID of a role belonging to the target tenant or a system role other than SUPERADMIN. Replaces role; tenant_id is still required.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  )
  @IsUUID()
  role_id: string;
}
