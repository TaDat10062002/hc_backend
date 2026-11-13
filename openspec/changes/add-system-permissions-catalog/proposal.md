# Đề xuất

## Vì sao

SUPERADMIN cần danh mục quyền đầy đủ, ổn định để chọn bằng checkbox khi tạo gói Helpcenter. Hiện chưa có bảng `system_permissions` dành riêng cho mục đích này.

## Thay đổi

- Tạo một bảng độc lập `system_permissions` và seed cố định 36 mã quyền cơ bản, nhãn tiếng Việt, mô tả, nhóm hiển thị và thứ tự. Không tạo quan hệ với các bảng hiện có.
- Cung cấp duy nhất `GET /api/v1/system-permissions` cho tài khoản SUPERADMIN đang hoạt động, trả đầy đủ 36 bản ghi theo thứ tự ổn định để UI hiển thị checkbox.
- Danh mục phản ánh cấu trúc `category → section → article`, quyền quản lý phân quyền tenant con trong tương lai, và các quyền xóa mềm/khôi phục category, section.
- Quyền xóa mềm và khôi phục category, section chỉ là các mục trong danh sách checkbox. Change này không định nghĩa hoặc triển khai hành vi của bất kỳ quyền nào trong 36 mã, không tạo module category, section, article, tenant con, gói dịch vụ hoặc cơ chế áp dụng quyền của gói.

## Năng lực

### Năng lực mới

- `system-permission-catalog`: Lưu và cung cấp danh mục quyền Helpcenter độc lập cho SUPERADMIN.

### Năng lực sửa đổi

Không có.

## Ảnh hưởng

- Thêm model Prisma và migration chỉ tạo, khởi tạo `system_permissions`.
- Thêm một module NestJS chỉ đọc và một route GET kiểm tra session cùng role SUPERADMIN tại endpoint. Không kích hoạt 36 quyền được liệt kê hoặc thêm guard toàn cục. Không thêm thư viện mới.
