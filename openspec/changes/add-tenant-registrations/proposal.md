# Đề xuất

## Vì sao

SUPERADMIN cần ghi nhận gói của tenant tại một nơi duy nhất trước khi có quy trình kích hoạt. Hiện quan hệ này nằm ở `tenants.package_id` và chưa có bảng lưu đăng ký cùng trạng thái.

## Thay đổi gì

- Thêm bản ghi `tenant_registrations` liên kết một tenant với một gói, mặc định `PENDING`; mỗi tenant chỉ có tối đa một bản ghi đăng ký tại một thời điểm.
- Xóa `tenants.package_id`; quan hệ tenant–gói chỉ được lưu tại `tenant_registrations`. API tenant không còn nhận hoặc trả `packageId`; chọn và đổi gói qua API đăng ký.
- Cung cấp API cho SUPERADMIN tạo, xem danh sách, xem chi tiết, đổi gói và xóa cứng đăng ký `PENDING`. Tạo trùng cho cùng tenant, kể cả chọn gói khác, trả `409`.
- Trả email hiện tại của tenant (`tenantEmail`) và thông tin gói trong dữ liệu đăng ký: `id`, `code`, `name`, `description`, `maxUsers`.
- Chưa cung cấp thao tác chuyển sang `ACTIVE` hoặc API public cho tenant tự đăng ký.

## Năng lực

### Năng lực mới

- `tenant-registration-management`: Quản lý yêu cầu đăng ký gói cho tenant, vòng đời `PENDING` hiện tại và dữ liệu gói đi kèm.

### Năng lực thay đổi

Không có đặc tả năng lực chính hiện hữu cần sửa; dự án chưa có spec đã đồng bộ trong `openspec/specs/`.

## Tác động

- Backend NestJS: module, DTO, API `/api/v1/tenant-registrations`, xác thực SUPERADMIN và Swagger.
- Prisma/PostgreSQL: enum trạng thái, bảng đăng ký, khóa ngoại tenant/gói, ràng buộc duy nhất trên `tenant_id` và bỏ FK/cột `tenants.package_id`.
- API tenant: bỏ `packageId` khỏi tạo, cập nhật và response; các request còn gửi trường này sẽ bị từ chối theo validation hiện có. Đây là thay đổi hợp đồng API.
- API gói: kiểm tra quan hệ qua đăng ký khi sửa/xóa gói; không còn kiểm tra `tenants.package_id`.
- Theo thông tin hiện tại, hai tenant trong database đều có `package_id = null`, nên không cần chuyển dữ liệu gói cũ. Migration phải dừng nếu phát hiện giá trị khác null trước lúc bỏ cột.
