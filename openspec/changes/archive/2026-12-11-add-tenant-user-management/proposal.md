# Đề xuất

## Vì sao

SUPERADMIN cần quản lý tài khoản thuộc mọi tenant để hỗ trợ vận hành, xem thông tin và đặt mật khẩu, đồng thời bảo đảm mỗi tenant chỉ có tối đa một ADMIN hoạt động và không tăng số người dùng vượt hạn mức gói. API danh sách tenant ACTIVE cần tải tiếp bằng cursor thay vì bị giới hạn ở 100 tenant đầu tiên.

ADMIN của tenant cũng cần tự quản lý user trong tenant của mình, và không được đọc hay thao tác trên user của tenant khác.

Change này chỉ bao gồm backend, trừ việc hiển thị và lọc `RETAINED` trên frontend. Tài liệu frontend sẽ được tạo riêng trong `frontend/openspec` khi bắt đầu làm frontend.

## Thay đổi

- Thêm API quản lý tenant user dành cho SUPERADMIN: tạo, xem chi tiết, đổi tên; chọn role bằng role_id khi tạo (không đổi được sau đó), đổi trạng thái, xóa mềm, khôi phục về ACTIVE và đặt lại mật khẩu trực tiếp. POST /api/v1/users nhận role_id là UUID thay cho role ADMIN/EDITOR cố định; tra role trong database, cho phép role thuộc tenant đích hoặc role hệ thống không phải SUPERADMIN, không tự gán role mặc định.
- Phạm vi chỉnh body tạo user chỉ là thay role thành role_id; giữ name, email, password và tenant_id như hiện tại. Frontend chọn role qua API cursor role theo tenant_id; backend vẫn nhận tenant_id trong body, không suy ra tenant từ role_id. Mọi xử lý của luồng tạo ADMIN giữ nguyên.
- Thêm POST /api/v1/users/bulk-delete cho SUPERADMIN xóa mềm từ 1 đến 100 user mỗi lần; danh sách ID không trùng nhau, xử lý nguyên tử và không xóa một phần khi có lỗi.
- Thêm POST /api/v1/users/bulk-restore cho SUPERADMIN khôi phục 1–100 user DELETED về ACTIVE trong một transaction; kiểm tra hạn mức và ADMIN ACTIVE cho cả batch, giữ tenant/role và không khôi phục một phần khi có lỗi.
- Thêm nhóm API /api/v1/tenant/users cho ADMIN quản lý user thuộc tenant của mình (danh sách, chi tiết, tạo, trạng thái, mật khẩu, xóa, khôi phục, đơn và hàng loạt). Bộ lọc tenant_id lấy từ identity phía server và luôn được áp dụng; client không gửi được tenant_id. ADMIN đặt được mật khẩu cho user khác trong tenant; không xem hoặc thao tác được trên tài khoản ADMIN khác, không được tự khóa, tự xóa hoặc tự đặt mật khẩu của mình qua API này và không được tạo user với role ADMIN. API /api/v1/users của SUPERADMIN giữ nguyên.
- Danh sách user phân trang theo trang; tìm tên hoặc email; lọc tenant_id và trạng thái; mặc định created_at giảm dần, tiếp đến id giảm dần.
- PATCH /api/v1/users/:id chỉ đổi name; không cho sửa email/role/avatar/tenant sau khi tạo, kể cả SUPERADMIN. Khi tạo hoặc khôi phục, tenant đích phải ACTIVE, có đăng ký ACTIVE và đủ hạn mức gói; số user tính hạn mức gồm ACTIVE, INACTIVE và RETAINED, kể cả ADMIN.
- Tenant của user được cố định sau khi tạo: SUPERADMIN không được chuyển user sang tenant khác với mọi role, kể cả ADMIN, EDITOR, role tùy chỉnh, role null ở mọi trạng thái.
- Mỗi tenant có tối đa một ADMIN ACTIVE; kiểm tra khi tạo, kích hoạt và khôi phục, kể cả các request đồng thời.
- Giữ nguyên logic tạo ADMIN: role_id trỏ đến ADMIN vẫn chịu điều kiện tenant/gói, hạn mức và ràng buộc ADMIN ACTIVE hiện có; luồng kích hoạt đăng ký tenant tiếp tục tự tra role hệ thống ADMIN và tạo tài khoản như hiện tại, không yêu cầu client truyền role_id.
- Thêm GET /api/v1/tenants/active phân trang cursor, chỉ lấy tenant ACTIVE, tối đa 100 bản ghi mỗi lần.
- Thêm trạng thái user `RETAINED` và PUT /api/v1/tenant/users/retained để ADMIN của tenant `EXCEEDED` chọn user được giữ lại trong giới hạn gói. User không được chọn không bị ghi gì.
- Nâng gói đủ chỗ, hoặc SUPERADMIN bật tenant không vượt giới hạn sang `ACTIVE`, đưa `RETAINED` về `ACTIVE`.
- **BREAKING**: SUPERADMIN không đổi được tenant `EXCEEDED` sang `ACTIVE` bằng tay; bật tenant khác mà vẫn vượt giới hạn gói thì tenant thành `EXCEEDED`.
- Phần chọn user giữ lại gồm thêm việc frontend hiển thị và lọc `RETAINED` (bảng chọn user trên UI ADMIN làm sau). Luật đăng nhập theo trạng thái thuộc change `add-tenant-session-auth`.

## Khả năng

### Khả năng mới

- `tenant-user-management`: Quản lý tài khoản tenant xuyên tenant, vòng đời, mật khẩu, role và hạn mức cho SUPERADMIN (mọi tenant) và ADMIN (chỉ tenant của mình).
- `retained-user-selection`: ADMIN chọn user được giữ lại khi tenant vượt giới hạn gói.
- `active-tenant-cursor-list`: Danh sách tenant ACTIVE bằng cursor phục vụ lựa chọn tenant.

### Khả năng được sửa

Không có spec chính trong openspec/specs ở thời điểm lập đề xuất. Các khả năng trên bổ sung vào các module hiện có; không sửa artifact của change khác.

## Ảnh hưởng

- Backend: module platform/users mới, module tenants hiện có, guard phân quyền dùng chung (change add-api-authorization), cache identity của auth và Swagger; dùng NestJS, Prisma, PostgreSQL, Redis và argon2 sẵn có.
- Database: dùng bảng users, roles, tenants, tenant_registrations, packages; bổ sung cơ chế ràng buộc một ADMIN ACTIVE và đồng bộ kiểm tra hạn mức. Migration không tự sửa role/trạng thái dữ liệu cũ khi phát hiện xung đột.
- Phối hợp với luồng kích hoạt và đổi gói hiện có để tránh request đồng thời phá vỡ ràng buộc. Change auto-downgrade-expired-pro chưa triển khai; giữ ngoại lệ hạ tự động cho phép tenant đang vượt hạn mức, nhưng chặn các thao tác tăng số user trong module mới.
- Không thêm quản lý tài khoản SUPERADMIN, xóa cứng, email mời user, ép đổi mật khẩu lần đầu, hay cơ chế thu hồi toàn bộ session mới trong change này.

- Phần `RETAINED`: migration thêm giá trị vào enum `user_status`; module users, tenants, tenant-registrations; types và nhãn user trên frontend. Phụ thuộc `add-tenant-registrations-management` và bổ sung quy tắc "chuyển gói không sửa user" của change đó: nâng gói đủ chỗ có đổi `RETAINED` về `ACTIVE`.
