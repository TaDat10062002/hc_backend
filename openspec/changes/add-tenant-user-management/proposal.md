# Đề xuất

## Vì sao

SUPERADMIN cần quản lý tài khoản thuộc mọi tenant để hỗ trợ vận hành, cập nhật thông tin và mật khẩu, đồng thời bảo đảm mỗi tenant chỉ có tối đa một ADMIN hoạt động và không tăng số người dùng vượt hạn mức gói. Bộ chọn tenant cần tải tiếp bằng cursor thay vì bị giới hạn ở 100 tenant đầu tiên.

## Thay đổi

- Thêm API quản lý tenant user dành cho SUPERADMIN: tạo, xem chi tiết, cập nhật thông tin và role ADMIN/EDITOR, đổi trạng thái, xóa mềm, khôi phục về ACTIVE và đặt lại mật khẩu trực tiếp.
- Danh sách user phân trang theo trang; tìm tên hoặc email; lọc tenant_id, trạng thái, khoảng ngày tạo và ngày cập nhật; mặc định created_at giảm dần, tiếp đến id giảm dần.
- Chỉ user không phải ADMIN được chuyển tenant. Khi tạo, chuyển vào hoặc khôi phục, tenant đích phải ACTIVE, có đăng ký ACTIVE và đủ hạn mức gói; số user tính hạn mức gồm ACTIVE và INACTIVE, kể cả ADMIN.
- Mỗi tenant có tối đa một ADMIN ACTIVE; kiểm tra khi tạo, đổi role, kích hoạt và khôi phục, kể cả các request đồng thời.
- Thêm GET /api/v1/tenants/active phân trang cursor, chỉ lấy tenant ACTIVE, tối đa 100 bản ghi mỗi lần; bộ chọn tenant của module user dùng API này.
- Thêm màn hình quản lý user trong khu vực SUPERADMIN với các thao tác và bộ lọc tương ứng.

## Khả năng

### Khả năng mới

- `tenant-user-management`: Quản lý tài khoản tenant xuyên tenant, vòng đời, mật khẩu, role và hạn mức cho SUPERADMIN.
- `active-tenant-cursor-list`: Danh sách tenant ACTIVE bằng cursor phục vụ lựa chọn tenant.

### Khả năng được sửa

Không có spec chính trong openspec/specs ở thời điểm lập đề xuất. Hai khả năng trên bổ sung vào các module hiện có; không sửa artifact của change khác.

## Ảnh hưởng

- Backend: module platform/users mới, module tenants hiện có, phân quyền SUPERADMIN dùng chung, cache identity của auth và Swagger; dùng NestJS, Prisma, PostgreSQL, Redis và argon2 sẵn có.
- Database: dùng bảng users, roles, tenants, tenant_registrations, packages; bổ sung cơ chế ràng buộc một ADMIN ACTIVE và đồng bộ kiểm tra hạn mức. Migration không tự sửa role/trạng thái dữ liệu cũ khi phát hiện xung đột.
- Frontend: feature users, route/menu SUPERADMIN, bộ chọn tenant cursor; dùng client API và component UI hiện có. Không đổi hợp đồng API hoặc state của feature cũ.
- Phối hợp với luồng kích hoạt và đổi gói hiện có để tránh request đồng thời phá vỡ ràng buộc. Change auto-downgrade-expired-pro chưa triển khai; giữ ngoại lệ hạ tự động cho phép tenant đang vượt hạn mức, nhưng chặn các thao tác tăng số user trong module mới.
- Không thêm quản lý tài khoản SUPERADMIN, xóa cứng, email mời user, ép đổi mật khẩu lần đầu, hay cơ chế thu hồi toàn bộ session mới trong change này.
