# Đề xuất

## Vì sao

SUPERADMIN cần quản lý tài khoản thuộc mọi tenant để hỗ trợ vận hành, xem thông tin và đặt mật khẩu, đồng thời bảo đảm mỗi tenant chỉ có tối đa một ADMIN hoạt động và không tăng số người dùng vượt hạn mức gói. API danh sách tenant ACTIVE cần tải tiếp bằng cursor thay vì bị giới hạn ở 100 tenant đầu tiên.

Change này chỉ bao gồm backend. Tài liệu frontend sẽ được tạo riêng trong `frontend/openspec` khi bắt đầu làm frontend.

## Thay đổi

- Thêm API quản lý tenant user dành cho SUPERADMIN: tạo, xem chi tiết, chỉ xem thông tin sau khi tạo; chọn role ADMIN/EDITOR khi tạo, đổi trạng thái, xóa mềm, khôi phục về ACTIVE và đặt lại mật khẩu trực tiếp.
- Thêm POST /api/v1/users/bulk-delete cho SUPERADMIN xóa mềm từ 1 đến 100 user mỗi lần; danh sách ID không trùng nhau, xử lý nguyên tử và không xóa một phần khi có lỗi.
- Thêm POST /api/v1/users/bulk-restore cho SUPERADMIN khôi phục 1–100 user DELETED về ACTIVE trong một transaction; kiểm tra hạn mức và ADMIN ACTIVE cho cả batch, giữ tenant/role và không khôi phục một phần khi có lỗi.
- Danh sách user phân trang theo trang; tìm tên hoặc email; lọc tenant_id, trạng thái, khoảng ngày tạo và ngày cập nhật; mặc định created_at giảm dần, tiếp đến id giảm dần.
- Xóa endpoint PATCH /api/v1/users/:id; không cho chỉnh sửa tên/email/role/avatar/tenant sau khi tạo. Khi tạo hoặc khôi phục, tenant đích phải ACTIVE, có đăng ký ACTIVE và đủ hạn mức gói; số user tính hạn mức gồm ACTIVE và INACTIVE, kể cả ADMIN.
- Tenant của user được cố định sau khi tạo: SUPERADMIN không được chuyển user sang tenant khác với mọi role, kể cả ADMIN, EDITOR, role null hoặc user từng là ADMIN rồi được hạ xuống EDITOR. Không có ngoại lệ theo lịch sử role hay trạng thái user.
- Mỗi tenant có tối đa một ADMIN ACTIVE; kiểm tra khi tạo, kích hoạt và khôi phục, kể cả các request đồng thời.
- Thêm GET /api/v1/tenants/active phân trang cursor, chỉ lấy tenant ACTIVE, tối đa 100 bản ghi mỗi lần.

## Khả năng

### Khả năng mới

- `tenant-user-management`: Quản lý tài khoản tenant xuyên tenant, vòng đời, mật khẩu, role và hạn mức cho SUPERADMIN.
- `active-tenant-cursor-list`: Danh sách tenant ACTIVE bằng cursor phục vụ lựa chọn tenant.

### Khả năng được sửa

Không có spec chính trong openspec/specs ở thời điểm lập đề xuất. Hai khả năng trên bổ sung vào các module hiện có; không sửa artifact của change khác.

## Ảnh hưởng

- Backend: module platform/users mới, module tenants hiện có, phân quyền SUPERADMIN dùng chung, cache identity của auth và Swagger; dùng NestJS, Prisma, PostgreSQL, Redis và argon2 sẵn có.
- Database: dùng bảng users, roles, tenants, tenant_registrations, packages; bổ sung cơ chế ràng buộc một ADMIN ACTIVE và đồng bộ kiểm tra hạn mức. Migration không tự sửa role/trạng thái dữ liệu cũ khi phát hiện xung đột.
- Phối hợp với luồng kích hoạt và đổi gói hiện có để tránh request đồng thời phá vỡ ràng buộc. Change auto-downgrade-expired-pro chưa triển khai; giữ ngoại lệ hạ tự động cho phép tenant đang vượt hạn mức, nhưng chặn các thao tác tăng số user trong module mới.
- Không thêm quản lý tài khoản SUPERADMIN, xóa cứng, email mời user, ép đổi mật khẩu lần đầu, hay cơ chế thu hồi toàn bộ session mới trong change này.
