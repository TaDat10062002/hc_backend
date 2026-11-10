import { IsString, IsUrl, Matches, ValidateIf } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProfileDto {
  @ApiPropertyOptional({
    description: 'Tên hiển thị mới của chính tài khoản đang đăng nhập; không được để trống hoặc chỉ có khoảng trắng.',
    example: 'Nguyễn Văn A',
    minLength: 1,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  name?: string;

  @ApiPropertyOptional({
    description: 'URL HTTP(S) của ảnh đại diện. Gửi null để xóa ảnh đại diện; bỏ qua trường này để giữ nguyên.',
    example: 'https://example.com/avatars/user-1.png',
    type: String,
    nullable: true,
    format: 'uri',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  avatar_url?: string | null;
}
