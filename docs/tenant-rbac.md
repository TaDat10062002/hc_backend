# Tenant RBAC

## Triển khai schema và dữ liệu cũ

1. Sao lưu database và kiểm tra ba role chung `SUPERADMIN`, `ADMIN`, `EDITOR` cùng UUID và các `users.role_id` đang tham chiếu. Kiểm tra index `users_one_active_admin_per_tenant` đang trỏ đến UUID thực tế của role `ADMIN` và vẫn chặn hai ADMIN ACTIVE trong một tenant.
2. Chạy migration `20261124050000_add_tenant_rbac` trước khi triển khai backend sử dụng role tenant. Migration thêm `roles.tenant_id`, thời gian tạo/cập nhật, `role_permissions` và index `users(role_id)`. Các role cũ giữ nguyên UUID, `tenant_id = NULL` và mọi liên kết user. Riêng UUID `ADMIN` phải giữ nguyên để index ADMIN ACTIVE tiếp tục có hiệu lực.
3. Migration tạo unique `(tenant_id, code)` và partial unique cho role chung trước khi bỏ unique code toàn bảng. Role tenant được phép trùng code với role chung `EDITOR`, nhưng không được dùng `ADMIN` hoặc `SUPERADMIN`. FK `users.role_id` vẫn là `ON DELETE RESTRICT`; chỉ `role_permissions` cascade khi xóa role.
4. Triển khai backend có lookup role chung với điều kiện `tenant_id IS NULL`, rồi mới cho phép tạo role tenant và gán cho user. Kiểm tra lại luồng tạo ADMIN/EDITOR, kích hoạt đăng ký và script tạo SUPERADMIN sau triển khai.

Migration không tự chuyển user đang mang `EDITOR` chung sang role tenant và không sửa snapshot quyền của tenant. Khi quay lui backend, không chạy bản cũ nếu đã có code trùng giữa các tenant hoặc giữa role tenant và role chung: lookup theo code đơn lẻ có thể chọn sai role. Muốn khôi phục unique code toàn bảng phải xử lý các code trùng và user đang tham chiếu role tenant trước, theo kế hoạch dữ liệu riêng. Không xóa role tenant đang được user tham chiếu để ép quay lui.

Để kiểm chứng migration, cung cấp `RBAC_TEST_DATABASE_URL` trỏ tới một database PostgreSQL dùng riêng cho kiểm thử, khác database trong `DATABASE_URL`, rồi chạy `npm.cmd run test:rbac-db`. Script tạo một schema tạm, chạy migration với fixture role/user cũ và xóa schema đó khi xong. Không dùng database ứng dụng cho fixture hoặc dọn dữ liệu test.

## API và phạm vi người gọi

Swagger tại `/api/v1/docs` phân nhóm theo vai trò: `Admin - Tenant RBAC` chứa tám API `/api/v1/tenant/...`; `Superadmin - Tenant RBAC` chứa tám API `/api/v1/tenants/{tenant_id}/...`. Các API platform khác có tiền tố nhóm `Superadmin - ...`; Authentication là nhóm dùng chung. Các nhóm được sắp theo tên để dễ tra cứu.

| Người gọi hiện hành | Prefix | Nguồn tenant |
| --- | --- | --- |
| SUPERADMIN chung, ACTIVE | `/api/v1/tenants/{tenant_id}` | UUID trên path |
| ADMIN chung, ACTIVE | `/api/v1/tenant` | `user.tenant_id` tra từ database theo `session.userId` |

ADMIN gọi prefix chọn tenant trả 403 kể cả tenant mình. SUPERADMIN gọi prefix tenant đăng nhập trả 403. ADMIN không có tenant trả 403. Session thiếu, tài khoản thiếu hoặc không ACTIVE trả 401. EDITOR, role tùy chỉnh và role null trả 403. Role quản trị phải là role chung (`roles.tenant_id IS NULL`); bản sao role/tenant/permissions trong session hoặc cache không quyết định phạm vi. Mọi query/body có trường không hỗ trợ, gồm `tenant_id`, trả 400. Các API platform cũ vẫn dùng chính sách SUPERADMIN hiện có.

Tám hậu tố dưới đây áp dụng cho cả hai prefix; cookie là `helpcenter.sid`. Response dùng `{ "success": true, "message": "Thành công", "data": ... }`. POST tạo role trả 201; các thao tác thành công khác trả 200.

| Method | Hậu tố | Input | data |
| --- | --- | --- | --- |
| GET | `/permissions` | Không query | Mảng snapshot: code/name/description/groupCode/displayOrder |
| GET | `/roles` | limit?, cursor?, search? | items/nextCursor/hasMore |
| POST | `/roles` | code/name/description?/permissionCodes | Chi tiết role |
| GET | `/roles/{id}` | UUID id | Chi tiết role |
| PATCH | `/roles/{id}` | Ít nhất một trường role | Chi tiết role |
| DELETE | `/roles` | `{ "ids": ["UUID"] }` | `{ "deletedCount": 1 }` |
| POST | `/roles/bulk-assign` | `{ "role_id": "UUID", "user_ids": ["UUID"] }` | `{ "assignedCount": 1 }` |
| POST | `/roles/bulk-unassign` | Cùng input bulk-assign | `{ "unassignedCount": 1 }` |

### Snapshot và cursor

GET permissions đọc `tenant_permissions` theo display_order rồi code, không thay bằng cấu hình gói. Tenant có snapshot rỗng trả `data: []`. GET roles mặc định limit 20, tối đa 100; search trim, tối đa 150 ký tự, tìm code/name không phân biệt hoa thường. Ví dụ `/api/v1/tenant/roles?limit=20&search=support`; dùng nextCursor cho trang tiếp theo với cùng search. Response ví dụ: `{ "items": [], "nextCursor": null, "hasMore": false }`.

Cursor base64url có version, tenant, search, timestamp sáu chữ số microsecond và UUID; tối đa 2048 ký tự. Mốc độc lập bản ghi nên xóa role cuối trang không làm hỏng trang tiếp. Cursor sai định dạng/tenant/search trả 400. Đổi search phải bỏ cursor; có thể đổi limit. Cursor không cấp quyền và không chọn tenant. Dữ liệu mới trước mốc xuất hiện khi tải lại từ đầu.

### Tạo, xem, sửa role

Ví dụ POST: `{ "code": "support", "name": "Support", "description": null, "permissionCodes": ["user.read"] }`. Code trim/viết hoa theo `[A-Z][A-Z0-9_]{0,99}`, cấm ADMIN/SUPERADMIN; name trim dài 1–150. permissionCodes bắt buộc khi tạo, có thể rỗng, không trùng và phải đúng case trong snapshot hiện hành. Code trùng cùng tenant trả 409; cùng code giữa tenant được phép. Role chung hoặc role tenant khác trả 404.

Chi tiết gồm id, tenant_id, code, name, description, createdAt, updatedAt, permissionCodes và effectivePermissionCodes; hai mảng mã quyền tăng dần theo code. Item danh sách chỉ có metadata. Response không chứa user, mật khẩu, hash hoặc session.

Ví dụ PATCH `{ "name": "Support mới" }` giữ code/description/quyền. `{ "description": null }` xóa mô tả. `{ "permissionCodes": [] }` xóa toàn bộ cấu hình quyền; khi gửi permissionCodes luôn thay toàn bộ, không merge. Body rỗng, null ở trường ngoài description hoặc quyền ngoài snapshot trả 400. PATCH metadata sau hạ gói giữ quyền cấu hình đang ngoài gói. Trùng code role khác trả 409 và rollback cả metadata/quyền; giữ code chính role được chấp nhận.

### Xóa và gán/gỡ hàng loạt

ids/user_ids gồm 1–100 UUID khác nhau sau chuẩn hóa chữ thường. Role/user thiếu hoặc khác tenant trả 404 và rollback toàn bộ. Role đích luôn phải thuộc tenant. Không cho gán/gỡ user đang mang ADMIN/SUPERADMIN. Bulk chỉ thay role_id và updated_at của user thực sự đổi, giữ tenant/status, không kiểm tra admission vì không tăng số user. Áp dụng cả ACTIVE/INACTIVE/DELETED. Gán lại đúng role trả assignedCount 0; gỡ user đã null trả unassignedCount 0. Gỡ user đang mang role khác trả 409 toàn batch, tránh request cũ gỡ role vừa được thay.

DELETE có body; bất kỳ user nào tham chiếu role đều chặn cả batch với 409, không lọc status hoặc tenant của user tham chiếu. Cần gỡ/chuyển role trước khi xóa, kể cả user DELETED. Xóa thành công cascade role_permissions, giữ snapshot và user. Mọi thao tác ghi chạy trong transaction; khóa đăng ký, tenant, role theo id rồi người gọi/user đích theo id; đọc lại quyền quản trị sau khóa. Deadlock/serialization conflict thử lại tối đa ba lần rồi trả 409.

## Quyền hiệu lực, session và cache

`effective_permissions = role_permissions ∩ tenant_permissions` chỉ cho role tenant khớp tenant user. Identity và `/api/v1/auth/me` trả map chỉ chứa code hiệu lực với true. Role null/sai tenant, snapshot rỗng và role chung SUPERADMIN/ADMIN/EDITOR trả map rỗng. Quyền quản trị RBAC xét bằng role hệ thống, không phụ thuộc map này.

Ví dụ role cấu hình A/B/C, snapshot A/B/C: hiệu lực A/B/C. Hạ snapshot thành A/B: cấu hình vẫn A/B/C, hiệu lực A/B. Nâng lại thành A/B/C/D: hiệu lực A/B/C, không tự có D. Nếu đã PATCH cấu hình bỏ C thì nâng lại cũng không phục hồi C.

Mỗi lần đọc identity lấy user/role/snapshot nhất quán từ database trong transaction RepeatableRead. Session/cached identity không là nguồn quyền; không cần đăng nhập lại sau đổi role/gói. Database lỗi không fallback quyền cũ. Sau commit bulk hoặc đổi code role, xóa auth identity liên quan và tăng users:cache:version. Lỗi Redis được ghi nhận và vẫn tiếp tục các key khác; không đảo ngược database đã commit. Hiển thị profile/list có thể cũ tới TTL khi Redis lỗi, còn quyền luôn đọc database.

Luồng changePackage giữ nguyên hạn mức, thời hạn và điều kiện nghiệp vụ; chỉ thay snapshot, không sửa role_permissions hoặc users.role_id. Hạ Pro tự động chưa triển khai: worker tương lai cần dùng cùng khóa đăng ký và giữ cấu hình role. Change này chưa áp guard permission mới lên toàn bộ API nghiệp vụ cũ.

## Kiểm chứng

Chạy `npm.cmd run test:rbac-db` cho migration và đặt `RBAC_TEST_DATABASE_URL` trước khi chạy `npm.cmd test -- src/modules/platform/tenant-rbac/tenant-rbac.integration.spec.ts` cho HTTP/PostgreSQL thật. Suite tạo schema tạm có tên ngẫu nhiên trong database test riêng và xóa sau chạy; từ chối dùng cùng database ứng dụng. Không đặt secret test trong Git.

## Kết quả kiểm chứng ngày 2026-11-24

Đã chạy migration trên PostgreSQL 18.6 tạm ở localhost, với database test riêng và schema ngẫu nhiên. Đã kiểm tra unique role tenant/role chung, giữ UUID/liên kết cũ, FK RESTRICT và cascade quyền; HTTP với Nest module/provider thật kiểm tra 16 route, ma trận người gọi, cursor microsecond/xóa hàng mốc, batch, giao quyền, đổi gói thật, lỗi Redis, rollback ghi quyền và các request đồng thời. Fixture chỉ được tạo/dọn trong database test.

Prisma validate/generate, build, lint và toàn bộ test đã chạy. Suite tích hợp auth với Redis thật được bỏ qua khi thiếu TEST_REDIS_URL; các test auth service/repository và HTTP RBAC vẫn chạy. Database ứng dụng chưa được migrate; bước triển khai migration thực hiện theo thứ tự ở đầu tài liệu.

## Dọn dữ liệu role theo yêu cầu ngày 2026-11-24

Đã xóa role EDITOR dùng chung khỏi database được cấu hình; role này không có user tham chiếu tại thời điểm xóa. Giữ nguyên UUID của ADMIN và SUPERADMIN, cả hai có tenant_id NULL. Thao tác được thực hiện trong transaction có khóa và kiểm tra lại mọi tham chiếu user trước khi xóa.

Đã xác nhận quy tắc trùng code cho cả POST và PATCH là trong cùng tenant: sau trim/viết hoa, code của role khác trong tenant trả HTTP 409; gửi lại code của chính role được chấp nhận; tenant khác được dùng cùng code. Test HTTP kiểm tra cập nhật xung đột không thay metadata/quyền.

API tạo user với role EDITOR hiện vẫn cần role EDITOR dùng chung; sau thao tác dọn dữ liệu này, yêu cầu tạo user EDITOR sẽ báo thiếu role. Việc dọn dữ liệu không thay hợp đồng tạo user hiện có.
