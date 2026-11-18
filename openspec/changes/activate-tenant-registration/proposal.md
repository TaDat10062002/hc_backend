# Đề xuất

## Vì sao

Đăng ký gói của tenant hiện dừng ở `PENDING`, chưa có thao tác cấp tài khoản quản trị và bộ quyền để tenant sử dụng dịch vụ. Cần một bước kích hoạt nguyên tử để trạng thái đăng ký, thời hạn sử dụng, tài khoản ADMIN và quyền của tenant luôn nhất quán.

## Thay đổi

- Thêm API chỉ dành cho SUPERADMIN đang hoạt động: `POST /api/v1/tenant-registrations/:id/active`, nhận khoảng ngày từ client khi kích hoạt.
- Thêm `started_at`, `ended_at` cho đăng ký; khi `ACTIVE` phải có cả hai ngày và `started_at <= ended_at`.
- Khi kích hoạt, tạo user role `ADMIN` cho tenant bằng tên và email hiện tại của tenant; mật khẩu ban đầu cố định `123456789` được băm trước khi lưu.
- Thêm `tenant_permissions` và sao chép tập quyền của gói từ `package_permissions` cùng thông tin trong `system_permissions` cho tenant.
- Trả đầy đủ dữ liệu kích hoạt và tài khoản vừa tạo cho UI, gồm mật khẩu ban đầu ở response kích hoạt thành công; không trả bản băm mật khẩu.
- Bổ sung thao tác kích hoạt trên trang quản lý đăng ký tenant: chọn hai ngày với giờ phút mặc định `00:00`.
- Giữ các thao tác tạo, sửa và xóa đăng ký hiện có theo quy tắc `PENDING`; không thêm luồng đặt lại mật khẩu trong change này.

## Năng lực

### Năng lực mới

- `tenant-registration-activation`: Kích hoạt đăng ký, ghi thời hạn, khởi tạo ADMIN và lưu bộ quyền tenant theo gói.

### Năng lực được sửa đổi

Không có đặc tả chính hiện hành trong `openspec/specs/` cần sửa. Đặc tả thuộc change `add-tenant-registrations` đã giới hạn phạm vi change đó trước bước kích hoạt; năng lực mới mô tả hành vi bổ sung.

## Tác động

- Backend NestJS: controller, service, repository, DTO và Swagger của `tenant-registrations`.
- PostgreSQL/Prisma: hai cột thời gian, bảng `tenant_permissions`, ràng buộc dữ liệu và migration.
- Auth: tài khoản ADMIN mới dùng bảng `users`, `roles` và thuật toán Argon2 đã có. Email trùng trên `users.email` cần được xử lý thành xung đột; không thêm dependency mới.
- Frontend `tenant-registrations`: thêm thao tác kích hoạt, form thời hạn, kiểu dữ liệu response và màn hình kết quả; không đổi các luồng CRUD hiện có. Mật khẩu cố định dễ đoán là rủi ro bảo mật đã được chấp nhận cho giai đoạn này; luồng đổi hoặc đặt lại mật khẩu sẽ được thiết kế sau.
