# Công việc triển khai

Checklist được tái lập theo mã nguồn backend ngày 2026-11-24: chưa có module Tenant RBAC, migration và schema role_permissions tương ứng trong workspace. Các công việc bên dưới cần được triển khai hoặc kiểm chứng trước khi đánh dấu hoàn tất.

## 1. Schema và tương thích dữ liệu cũ

- [x] 1.1 Mở rộng roles với tenant_id/timestamp và quan hệ tenant, thêm role_permissions(role_id, code), index users(role_id), unique theo tenant và partial unique role chung; xác minh bằng Prisma validate/generate và kiểm tra SQL migration không đổi users.role_id thành SET NULL.
- [x] 1.2 Viết migration mới giữ UUID/user liên kết của role cũ, thêm check cấm code ADMIN/SUPERADMIN cho role tenant và bỏ unique code toàn bảng sau ràng buộc thay thế; xác minh migration chạy trên PostgreSQL test có dữ liệu SUPERADMIN/ADMIN/EDITOR cũ và index ADMIN ACTIVE giữ hiệu lực.
- [x] 1.3 Bổ sung kiểm thử database với dữ liệu test riêng bằng công cụ hiện có cho unique cùng tenant/khác tenant, unique role chung, FK RESTRICT và cascade chỉ role_permissions; xác minh có lệnh chạy riêng và không dùng database ứng dụng cho fixture/dọn dữ liệu.
- [x] 1.4 Sửa lookup role chung trong users.repository, tenant-registrations.repository và script create-superadmin để có tenant_id null; xác minh test tạo ADMIN/EDITOR/kích hoạt và script vẫn chọn đúng role khi tồn tại role tenant code EDITOR.
- [x] 1.5 Viết phần migration/tương thích/quay lui trong docs/tenant-rbac.md; xác minh tài liệu nêu giữ UUID ADMIN, thứ tự triển khai và giới hạn quay lui sau khi có code trùng giữa tenant.

## 2. Module và phân quyền quản trị

- [x] 2.1 Tạo module tenant-rbac với hai controller mỏng cho prefix /api/v1/tenants/{tenant_id} và /api/v1/tenant, dùng chung service/repository/DTO, đăng ký AppModule; xác minh đủ tám thao tác trên mỗi nhóm route và Nest testing module dùng provider hiện có, không thêm dependency.
- [x] 2.2 Thêm resolver tenant đọc user hiện hành theo session.userId: SUPERADMIN chọn tenant qua path, ADMIN chỉ lấy user.tenant_id qua route không có tenant; xác minh ADMIN gọi route chọn tenant trả 403 kể cả tenant mình, tenant null trả 403, tenant_id trong query/body ADMIN trả 400 và session/cache tenant cũ không đổi phạm vi.
- [x] 2.3 Dùng resolvedTenantId trong helper phạm vi tenant/role/user và transaction khóa đăng ký, tenant, role, user; xác minh role chung/khác tenant trả 404, cursor không là nguồn chọn tenant và đọc lại người gọi/tenant ADMIN sau khóa trước thao tác ghi.
- [x] 2.4 Ghi ma trận người gọi và hai nhóm route trong docs/tenant-rbac.md; xác minh chỉ Swagger nhóm SUPERADMIN nhận path tenant_id, ADMIN lấy tenant từ đăng nhập và không nới quyền các API platform cũ.

## 3. Đọc snapshot và phân trang role

- [x] 3.1 Triển khai GET permissions đọc tenant_permissions theo display_order/code; xác minh test snapshot rỗng, snapshot khác cấu hình gói và cách ly tenant.
- [x] 3.2 Triển khai mã hóa/giải mã cursor có version, tenant, search, timestamp microsecond và UUID; xác minh test token sai, quá dài, sai tenant/search, limit 1–100 và query lạ trả 400.
- [x] 3.3 Triển khai GET roles keyset theo created_at/id với limit mặc định 20, lấy limit+1 và response items/nextCursor/hasMore; xác minh trên PostgreSQL với thời gian trùng/microsecond, xóa hàng mốc và trang cuối không lặp/bỏ sót.
- [x] 3.4 Viết Swagger và ví dụ GET permissions/roles trong docs/tenant-rbac.md; xác minh OpenAPI có cookie auth, query đúng, mặc định 20 và response envelope khớp HTTP test.

## 4. Tạo, chi tiết và cập nhật role

- [x] 4.1 Thêm DTO chuẩn hóa code/name, validation description/permissionCodes và cấm field lạ; xác minh test code đặc quyền, mã quyền trùng/sai case/ngoài snapshot, null sai chỗ và body PATCH rỗng.
- [x] 4.2 Triển khai POST roles trong transaction có khóa đăng ký/tenant trước validation snapshot; xác minh test tạo rỗng quyền, cùng code giữa tenant, trùng code cùng tenant trả 409 và rollback khi ghi quyền lỗi.
- [x] 4.3 Triển khai GET role detail với permissionCodes và effectivePermissionCodes; xác minh test role đúng tenant, role chung/khác tenant trả 404 và chi tiết giữ quyền cấu hình sau hạ gói.
- [x] 4.4 Triển khai PATCH role nguyên tử, giữ trường bỏ qua, thay toàn bộ quyền nếu được gửi và xử lý unique conflict; xác minh test code của chính role được giữ, trùng role khác không ghi đè, permissionCodes rỗng và PATCH metadata giữ quyền ngoài gói.
- [x] 4.5 Viết Swagger cùng ví dụ POST/GET detail/PATCH trong docs/tenant-rbac.md; xác minh HTTP test 201/200/400/404/409 và response không có dữ liệu xác thực.

## 5. Xóa cứng nguyên tử và chặn mọi status

- [x] 5.1 Triển khai DELETE roles với ids 1–100 UUID không trùng và kiểm tra đủ role đúng tenant trước ghi; xác minh test mảng rỗng, 101 ID, ID trùng khác hoa/thường và ID ngoài phạm vi không xóa một phần.
- [x] 5.2 Chặn khi EXISTS user tham chiếu role mà không có bộ lọc status/tenant user, giữ FK RESTRICT và map lỗi tham chiếu về 409; xác minh PostgreSQL test ACTIVE/INACTIVE/DELETED đều chặn và kiểm tra truy vấn không liệt kê status cố định.
- [x] 5.3 Xóa cả batch role không được dùng để cascade quyền, trả deletedCount; xác minh một role đang dùng chặn cả batch, lỗi ghi rollback toàn bộ và xóa thành công không thay snapshot/user.
- [x] 5.4 Viết Swagger DELETE có body và quy tắc chặn mọi status trong docs/tenant-rbac.md; xác minh OpenAPI/HTTP test khớp và tài liệu hướng dẫn gỡ/chuyển role trước khi xóa.

## 6. Gán và gỡ role hàng loạt

- [x] 6.1 Thêm DTO role_id/user_ids, khóa và đọc lại đủ user trước xử lý; xác minh batch 1–100, user thiếu/khác tenant/SUPERADMIN/ADMIN trả lỗi và rollback toàn bộ.
- [x] 6.2 Triển khai bulk-assign thay role cũ hoặc null bằng role tenant, giữ status/tenant và chỉ đếm user thực sự đổi; xác minh test từ EDITOR chung, role tenant, null, gán lại đúng role và user ACTIVE/INACTIVE/DELETED.
- [x] 6.3 Triển khai bulk-unassign gỡ đúng role_id, user null không đổi, user mang role khác gây 409 cả batch; xác minh không gỡ role mới bởi request cũ, giữ status/tenant và count chính xác.
- [x] 6.4 Dọn auth identity của user đích và tăng users:cache:version sau commit; xác minh list/detail user tải lại role mới, lỗi Redis không báo rollback và vẫn tiếp tục dọn các key còn lại.
- [x] 6.5 Viết Swagger và ví dụ hai API bulk trong docs/tenant-rbac.md; xác minh ví dụ role_id/user_ids, assignedCount/unassignedCount, thao tác không đổi và status giữ nguyên khớp HTTP test.

## 7. Quyền hiệu lực và auth hiện hành

- [x] 7.1 Thêm resolver đọc nhất quán user/role/snapshot và tính giao mã quyền trong một statement hoặc snapshot transaction; xác minh test giao/rỗng/role null/sai tenant và map chỉ chứa code hiệu lực với true.
- [x] 7.2 Tích hợp phần quyền hiện hành vào các luồng identity/currentSession mà không tin permissions/role từ session hoặc cache; xác minh /auth/me sau gán/gỡ/sửa quyền luôn phản ánh database dù cache/session cũ hoặc cache được ghi muộn.
- [x] 7.3 Giữ cookie và body auth hiện có, SUPERADMIN/ADMIN/EDITOR chung không tự được cấp snapshot; xác minh test login/me/logout và quyền quản trị RBAC không phụ thuộc permissions rỗng.
- [x] 7.4 Sau đổi code role, dọn identity của user tham chiếu và tăng version cache user; xác minh role code hiển thị mới và lỗi cache không cho quyền cũ có hiệu lực hoặc làm thất bại transaction đã commit.
- [x] 7.5 Kiểm chứng hạ/nâng/nâng lại qua luồng changePackage hiện có: giữ role_permissions/user, chỉ thay snapshot và giữ nghiệp vụ hạn mức/thời hạn; xác minh A/B/C -> A/B -> A/B/C/D cho hiệu lực A/B/C -> A/B -> A/B/C, không tự có D.
- [x] 7.6 Bổ sung test nguồn quyền database lỗi và Redis còn dữ liệu cũ; xác minh không fallback cấp quyền cũ và không yêu cầu đăng nhập lại sau thay role/gói.
- [x] 7.7 Cập nhật docs/tenant-rbac.md và docs/tenant-registration-lifecycle.md về giao quyền, cấu hình so với hiệu lực, session/cache và điểm tích hợp hạ tự động chưa triển khai; xác minh ví dụ khớp spec và không tuyên bố đã áp guard cho toàn bộ API cũ.

## 8. Kiểm chứng tích hợp trước review

- [x] 8.1 Chạy ma trận phân quyền cho tám thao tác ở cả hai nhóm route với SUPERADMIN, ADMIN, EDITOR, role tùy chỉnh, null, tài khoản không ACTIVE và session/tenant cũ; xác minh ADMIN không được gọi route chọn tenant kể cả tenant mình, không nhận tenant_id query/body, role/user/cursor khác tenant không vượt được phạm vi tài khoản đăng nhập và đúng mã 400/401/403/404.
- [x] 8.2 Chạy PostgreSQL concurrency test cho trùng code, xóa/gán role, hạ gói/sửa quyền và hai request bulk; xác minh FK/unique, thứ tự khóa, retry hữu hạn và rollback toàn bộ dựa trên dữ liệu commit thật.
- [x] 8.3 Chạy hồi quy users/tenant-registrations/auth, Prisma validate/generate, npm.cmd run build, npm.cmd run lint và npm.cmd test; xác minh hạn mức/ADMIN ACTIVE/tenant cố định/PATCH user 404 vẫn giữ nguyên và ghi rõ mọi kiểm tra chưa thể chạy.
- [x] 8.4 Rà soát OpenAPI và docs đối chiếu hai spec, chạy openspec.cmd validate add-tenant-rbac --strict; xác minh tám thao tác trên hai prefix, nguồn tenant tách theo người gọi, mọi status chặn xóa, mô hình nâng/hạ và giới hạn phạm vi đều nhất quán trước bàn giao review.

## Kết quả triển khai và kiểm chứng 2026-11-24

- Hoàn tất 38/38 task; đã đối chiếu lại trạng thái từng checkbox bằng openspec instructions apply.
- PostgreSQL 18.6 tạm ở localhost: migration với role/user cũ, unique/FK/cascade, HTTP RBAC và concurrency test đều qua. Schema fixture đã dọn; server PostgreSQL tạm đã dừng.
- Prisma validate/generate, build, lint, openspec validate --strict đều qua. Toàn bộ test: 307 qua, 5 bỏ qua (suite auth cần Redis thật và TEST_REDIS_URL); test script create-superadmin thêm 3/3 qua.
- Database ứng dụng chưa chạy migration. Cần triển khai theo thứ tự trong docs/tenant-rbac.md và review trước khi archive.
