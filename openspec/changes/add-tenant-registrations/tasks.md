# Công việc

## 1. Lưu dữ liệu đăng ký

- [x] 1.1 Thêm enum, model Prisma và migration cho `tenant_registrations`, khóa ngoại tenant/gói, mặc định `PENDING` và unique `tenant_id`; bỏ FK/cột `tenants.package_id` sau kiểm tra dữ liệu khác null; xác minh Prisma validate và migration có đủ ràng buộc, dừng khi cột cũ có dữ liệu.
- [x] 1.2 Sinh lại Prisma client và thêm kiểm thử repository cho tạo trùng cùng tenant, gồm hai request đồng thời; xác minh một bản ghi được tạo và request còn lại nhận lỗi unique có thể ánh xạ sang `409`.

## 2. Chuyển API tenant sang nguồn dữ liệu mới

- [x] 2.1 Gỡ `packageId` khỏi DTO tạo/cập nhật, repository, mapper response và Swagger của module tenants; xác minh test tạo/PUT/GET/list không còn trường này, body cũ có `packageId` trả `400`, và các trường tenant khác giữ hành vi hiện có.
- [x] 2.2 Cập nhật kiểm thử xóa mềm/khôi phục tenant để xác minh đăng ký liên quan còn nguyên; kiểm tra Swagger tenant không còn mô tả `packageId`.

## 3. API quản lý đăng ký

- [x] 3.1 Thêm module, DTO, controller, service và repository cho tạo đăng ký với `tenantId`, `packageId`; dùng kiểm tra SUPERADMIN hiện có và ánh xạ lỗi `400`/`409`; xác minh test API cho `201`, `400`, `401`, `403`, `409` và bản ghi mới là `PENDING`.
- [x] 3.2 Thêm danh sách phân trang, lọc `tenantId`/`status` và xem chi tiết với email tenant cùng thông tin gói; xác minh test `200`, `400`, `404`, thứ tự, pagination, `tenantEmail` thay đổi theo tenant và đủ `id`, `code`, `name`, `description`, `maxUsers` của gói.
- [x] 3.3 Thêm API đổi `packageId` chỉ khi `PENDING` với điều kiện ghi tại DB; xác minh test trả thông tin gói mới, giữ tenant/trạng thái, trả `400`/`404`/`409` đúng trường hợp và không ghi sau khi trạng thái đổi đồng thời.
- [x] 3.4 Thêm API xóa cứng chỉ khi `PENDING` với điều kiện xóa tại DB; xác minh test `200`/`404`/`409`, tenant và gói còn nguyên, và có thể tạo đăng ký mới sau khi xóa.
- [x] 3.5 Bổ sung Swagger cho toàn bộ API đăng ký và response mẫu; xác minh tài liệu thể hiện `tenantEmail`, dữ liệu gói, các lỗi, và không có route chuyển `ACTIVE` hoặc đăng ký public.

## 4. Bảo vệ gói có đăng ký

- [x] 4.1 Thay kiểm tra `tenants.package_id` bằng quan hệ đăng ký trong luồng sửa gói `INACTIVE`; xác minh test gói có đăng ký `PENDING`/`ACTIVE` trả `409`, gói không có đăng ký vẫn sửa được và request đồng thời không phá điều kiện.
- [x] 4.2 Cập nhật điều kiện xóa và thông điệp lỗi của API gói theo quan hệ đăng ký; xác minh test `409` giữ nguyên gói/đăng ký, còn gói `INACTIVE` không có đăng ký vẫn xóa được và Swagger phản ánh điều kiện mới.
