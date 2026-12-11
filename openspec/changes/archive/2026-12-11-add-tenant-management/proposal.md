# Đề xuất

## Vì sao

Backend đã lưu tenant và quan hệ tenant–gói nhưng chưa có API quản trị tenant. Cần cung cấp CRUD có phân trang, xóa mềm, khôi phục và đổi trạng thái cho SUPERADMIN mà vẫn giữ dữ liệu cùng quan hệ hiện có.

## Thay đổi

- Thêm API tạo, liệt kê có phân trang, xem chi tiết và cập nhật thông tin tenant.
- Thêm API đổi trạng thái `ACTIVE`/`INACTIVE`, xóa mềm bằng trạng thái `DELETED` và khôi phục tenant đã xóa.
- Bảo vệ toàn bộ API bằng session hợp lệ, tài khoản `ACTIVE` và role `SUPERADMIN` lấy từ dữ liệu tài khoản hiện tại; tái sử dụng luồng authorize hiện có.
- Kiểm tra tên, slug và tham chiếu gói theo schema; duy trì tính duy nhất của slug kể cả với tenant đã xóa mềm.
- Bổ sung email bắt buộc, duy nhất cho tenant; cần gán email cho tenant hiện có trước khi ràng buộc database thành `NOT NULL`.

## Khả năng

### Khả năng mới

- `tenant-management`: Quản lý vòng đời và thông tin tenant qua API dành cho SUPERADMIN.

### Khả năng được sửa

Không có.

## Ảnh hưởng

- Backend NestJS: module tenants, DTO, repository, service, controller, đăng ký trong `AppModule`, tài liệu Swagger và kiểm thử.
- PostgreSQL/Prisma: dùng bảng `tenants`, enum `tenant_status` và FK `package_id` hiện có; không cần migration cho phương án khôi phục về `INACTIVE`.
- API mới dưới `/api/v1/tenants`; không đổi hợp đồng các endpoint auth hoặc packages hiện có.
