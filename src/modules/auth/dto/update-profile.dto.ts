import { IsBoolean, IsString, Matches, ValidateIf } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProfileDto {
  @ApiPropertyOptional({
    description:
      'Tên hiển thị mới của chính tài khoản đang đăng nhập; không được để trống hoặc chỉ có khoảng trắng.',
    example: 'Nguyễn Văn A',
    minLength: 1,
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  name?: string;

  @ApiPropertyOptional({
    description:
      'true để xóa ảnh đại diện hiện tại; bỏ qua nếu đồng thời gửi file avatar. Ảnh mới gửi qua trường file `avatar` (multipart/form-data).',
    type: Boolean,
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  remove_avatar?: boolean;
}
