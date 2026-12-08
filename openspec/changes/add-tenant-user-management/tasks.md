# Công việc

Theo yêu cầu người dùng: không chạy test database, không dùng Docker. Các kiểm thử dưới đây dùng mock/unit và HTTP contract; migration, độ chính xác truy vấn PostgreSQL và tính an toàn đồng thời chưa được kiểm chứng trên database thật.

## 1. Ràng buộc database và dữ liệu hiện có

- [x] 1.1 Thêm migration kiểm tra role ADMIN và tenant có nhiều ADMIN ACTIVE, tạo partial unique index với UUID ADMIN lấy từ môi trường; rà soát migration cho dữ liệu hợp lệ và dữ liệu xung đột, xác nhận SQL không tự đổi role/status.
- [x] 1.2 Thêm index truy vấn users theo tenant/status và created_at/id, cùng index tenant ACTIVE phục vụ cursor; rà soát SQL migration, chạy Prisma validate/generate và xác nhận không tắt RLS.

## 2. API tenant ACTIVE theo cursor

- [x] 2.1 Thêm DTO limit/cursor, codec có phiên bản và query keyset tenant ACTIVE giữ timestamp microsecond, lấy limit+1; test trang đầu/cuối/rỗng, trùng thời điểm, khác nhau dưới mili giây và hàng mốc không còn ACTIVE.
- [x] 2.2 Thêm GET /api/v1/tenants/active trước route :id, dùng authorize hiện có và response items/nextCursor/hasMore; test 401/403, cursor sai, limit ngoài 1–100, tham số lạ và không lẫn INACTIVE/DELETED.
- [x] 2.3 Cập nhật Swagger và tài liệu endpoint cursor, gồm ví dụ tải tiếp; chạy test tenants cũ để xác nhận API page, chi tiết, khôi phục tenant và cache hiện có không đổi hợp đồng.

## 3. Danh sách user và hợp đồng module

- [x] 3.1 Tạo platform/users với DTO, repository, service, controller và đăng ký AppModule; tích hợp SuperadminAuthService và phạm vi tenant user, test 401/403/404 và không cho thao tác tài khoản SUPERADMIN/không có tenant.
- [x] 3.2 Thêm GET /users và GET /users/:id, map trường công khai; test tìm tên/email không phân biệt hoa thường, status, tenant_id, pagination và mặc định created_at DESC/id DESC, không lộ password_hash.
- [x] 3.4 Bổ sung Swagger danh sách/chi tiết và validation, ví dụ envelope/pagination; test response contract và các query sai, limit tối đa 100, offset không an toàn.

## 4. Tạo, xem chi tiết và mật khẩu

- [x] 4.8 Xác minh không chuyển tenant với mọi role ADMIN/EDITOR/tùy chỉnh/null; PATCH chứa tenant_id trả 400 và không cập nhật một phần. Kiểm tra các thao tác status/password/delete/restore đơn và hàng loạt giữ tenant_id; không có API chuyển tenant.

- [x] 4.1 Xây dựng transaction khóa đăng ký/tenant/user theo thứ tự ổn định, đọc lại tenant/role và retry hữu hạn khi tập khóa đã cũ; unit test thứ tự khóa, đọc lại điều kiện và retry; ghi rõ chưa kiểm chứng đồng thời trên PostgreSQL.
- [x] 4.2 Cập nhật POST /users để DTO/service/repository nhận role_id UUID bắt buộc thay role ADMIN/EDITOR cố định; tra role bằng id trong transaction, cho phép role cùng tenant hoặc role hệ thống không phải SUPERADMIN, lưu đúng users.role_id và không tự gán role mặc định. Giữ chuẩn hóa tên/email, hash mật khẩu, response và ACTIVE mặc định; test role tùy chỉnh, role hệ thống, role thiếu/khác tenant trả 404, SUPERADMIN trả 400, tenant ACTIVE/đăng ký ACTIVE, thiếu gói, PENDING, max_users, email trùng kể cả DELETED và ADMIN ACTIVE trùng. Đánh dấu lại chưa hoàn tất vì hợp đồng tạo user đã đổi sang role_id.
- [x] 4.3 PATCH /users/:id chỉ nhận name; role_id, role và các field khác trả 400, user DELETED trả 409; test không gọi repository ghi dữ liệu khi body sai. Cập nhật Swagger và mã lỗi.
- [x] 4.5 Thêm PATCH /users/:id/password dùng argon2 và updated_at; test không cần mật khẩu cũ, chỉ ACTIVE/INACTIVE, validation 10–128, mật khẩu cũ thất bại ở lần đăng nhập mới và không lộ mật khẩu/hash trong response/log.
- [x] 4.6 Dọn cache identity sau commit cho thay đổi identity; test /me tải lại thông tin, lỗi Redis sau commit không bị mô tả là rollback; tài liệu nêu giới hạn TTL và không thu hồi toàn bộ session khi reset mật khẩu.
- [x] 4.7 Cập nhật Swagger và tài liệu create/detail/password cùng ví dụ 400/404/409; body create dùng role_id UUID lấy từ database, bỏ enum role ADMIN/EDITOR và ví dụ body cũ, ghi rõ phạm vi role và response giữ nguyên. Kiểm tra test hợp đồng cho từng route và rollback không cập nhật một phần.

## 5. Trạng thái, xóa mềm và khôi phục

- [x] 5.1 Thêm PATCH /users/:id/status, DELETE /users/:id; test ACTIVE/INACTIVE, DELETED chỉ qua xóa mềm, giữ dữ liệu liên kết và cập nhật updated_at, chặn kích hoạt ADMIN khi có ADMIN ACTIVE khác.
- [x] 5.2 Thêm POST /users/:id/restore về ACTIVE; test tenant/đăng ký ACTIVE, thiếu/PENDING, hết suất, ADMIN ACTIVE trùng, user chưa xóa và user không tồn tại; xác nhận mọi lỗi giữ DELETED.
- [x] 5.3 Kiểm thử đồng thời tạo/kích hoạt/khôi phục ADMIN và create/restore giành suất; POST create chọn ADMIN qua role_id vẫn áp dụng kiểm tra tenant/gói, hạn mức và ADMIN ACTIVE như trước. Kiểm thử hồi quy luồng kích hoạt đăng ký không nhận thêm role_id, vẫn tự tra role hệ thống ADMIN, giữ tài khoản/mật khẩu, snapshot quyền, response và rollback hiện tại. Dùng mock để xác nhận thứ tự kiểm tra, transaction và lỗi 409; ghi rõ chưa kiểm chứng bất biến đồng thời trên PostgreSQL.
- [x] 5.4 Kiểm thử tương tác với đổi gói hiện có và kích hoạt đăng ký, giữ khóa đăng ký chung và ánh xạ lỗi ADMIN unique; xác nhận hạ gói thủ công không đổi điều kiện và không tự sửa nghiệp vụ auto-downgrade-expired-pro.
- [x] 5.5 Cập nhật Swagger/tài liệu status/delete/restore, quy tắc count ACTIVE+INACTIVE và bảng lỗi; đối chiếu test cho các trạng thái biên và khôi phục ADMIN cũ.

## 6. Kiểm tra tích hợp trước bàn giao

- [x] 6.1 Chạy các test backend liên quan users/tenants/auth/registrations/response, backend build/lint theo script package.json; ghi rõ kết quả và giới hạn môi trường nếu chưa có PostgreSQL/Redis kiểm thử.
- [x] 6.2 Chạy luồng tích hợp API SUPERADMIN tạo user, xem chi tiết, đặt mật khẩu, xóa/khôi phục; xác nhận tenant thiếu gói bị chặn, hạn mức dùng ACTIVE+INACTIVE và ADMIN ACTIVE duy nhất xuyên các API.
Theo yêu cầu người dùng, bỏ task 6.3.

## 7. Bổ sung API xóa mềm hàng loạt

- [x] 7.1 Thêm POST /api/v1/users/bulk-delete và DTO chỉ nhận ids gồm 1–100 UUID không trùng nhau, dùng phân quyền SUPERADMIN và phạm vi tenant user hiện có; kiểm thử 401/403, thiếu hoặc sai kiểu ids, mảng rỗng, 100/101 phần tử, UUID sai, ID trùng và field lạ.
- [x] 7.2 Thêm transaction nguyên tử cho toàn bộ batch một hoặc nhiều tenant; khóa đăng ký/tenant/user theo thứ tự cố định, đọc lại dữ liệu và retry hữu hạn khi tập khóa thiếu; trả 404 cho ID không tồn tại/ngoài phạm vi, 409 cho user DELETED khi mọi ID trong phạm vi. Chuyển ACTIVE/INACTIVE sang DELETED, cập nhật updated_at, giữ liên kết; kiểm thử rollback toàn bộ và không thêm điều kiện tenant/đăng ký ACTIVE hay hạn mức.
- [x] 7.3 Trả 200 với envelope data { deletedCount: N }; dọn cache identity từng user sau commit, tiếp tục khi một lần dọn cache lỗi và giữ chính sách TTL 60 giây. Kiểm thử response, không dọn cache trước commit, không báo rollback khi Redis lỗi và không lộ mật khẩu/hash.
- [x] 7.4 Cập nhật Swagger với body, giới hạn 100, tính nguyên tử, response và lỗi 400/404/409; chạy unit/HTTP contract liên quan, build/lint theo script dự án và OpenSpec validate --strict. Không chạy test database hoặc Docker; ghi rõ giới hạn kiểm chứng đồng thời trên PostgreSQL.

## 8. Đồng bộ hợp đồng body tạo user bằng role_id

Chỉ thay role trong body hiện tại thành role_id; giữ name, email, password, tenant_id và toàn bộ xử lý của luồng tạo ADMIN. Frontend dùng API cursor role theo tenant_id hiện có; backend không suy ra tenant từ role_id và không đổi API cursor role.

- [x] 8.1 Đối chiếu DTO POST /users chỉ nhận đủ name, email, password, tenant_id, role_id UUID; trim name, trim/hạ chữ email, chuẩn hóa UUID chữ thường và giữ mật khẩu 10–128 ký tự. Unit/HTTP contract test thiếu từng trường, role_id null/sai UUID, field role cũ kể cả gửi kèm role_id hợp lệ, confirmPassword và trường lạ đều trả 400; kiểm tra response role giữ hợp đồng hiện tại. Swagger và tài liệu ghi rõ confirmPassword chỉ dùng tại giao diện; việc đổi payload frontend được lập trong frontend/openspec riêng.

## 9. Khôi phục user hàng loạt về ACTIVE

- [x] 9.1 Thêm POST /users/bulk-restore với DTO ids 1–100 UUID không trùng, SUPERADMIN, response restoredCount và cache sau commit; kiểm thử HTTP 400/401/403, 1/100/101 ID, trường lạ, UUID trùng và lỗi Redis không chặn các ID khác.
- [x] 9.2 Tái sử dụng khóa batch, khôi phục toàn bộ trong một transaction, kiểm tra DELETED, điều kiện tiếp nhận, tổng hạn mức và ADMIN ACTIVE kể cả cùng batch; kiểm thử nhiều tenant, 404/409, rollback lỗi user sau, retry hữu hạn và giữ liên kết. Không dùng database/Docker.
- [x] 9.3 Cập nhật Swagger/tài liệu bulk restore; chạy test liên quan, build/lint và OpenSpec validate --strict, ghi rõ chưa kiểm chứng đồng thời trên PostgreSQL thật.

## 10. API cho ADMIN với phạm vi tenant bắt buộc

Cần guard của change add-api-authorization.

- [x] 10.1 Gắn identity vào request trong guard và thêm param decorator trong auth/decorators để controller đọc id và tenantId; kiểm thử lấy giá trị từ identity, không từ session.
- [x] 10.2 Thêm tham số phạm vi bắt buộc cho repository/service users và AND tenant_id vào mọi truy vấn đọc, đếm, khóa và batch; /users truyền phạm vi toàn platform; test /users hiện có giữ nguyên kết quả.
- [x] 10.3 Đưa phạm vi vào key cache danh sách và chi tiết; test SUPERADMIN làm nóng cache rồi ADMIN tenant khác vẫn nhận 404.
- [x] 10.4 Thêm TenantUsersController /tenant/users với @Roles('ADMIN') và DTO tạo/danh sách riêng không có tenant_id, mỗi DTO một file; test 401/403, gửi tenant_id trả 400.
- [x] 10.5 Chặn ADMIN tự khóa/tự xóa/tự đặt mật khẩu (409), vẫn cho đặt mật khẩu user khác trong tenant, và tạo role ADMIN (400); thêm USER_SELF_ACTION_NOT_ALLOWED, USER_ADMIN_ROLE_NOT_ALLOWED vào errors và ERROR_CODES.md; test cả bulk-delete rollback.
- [x] 10.6 Test cô lập tenant cho từng route (đơn và bulk, role_id tenant khác); cập nhật Swagger; chạy test, build và openspec validate --strict.
- [x] 10.7 GET /tenant/users và /tenant/users/:id không trả tài khoản role ADMIN; test danh sách, total, tìm kiếm, chi tiết 404 và SUPERADMIN vẫn thấy.
- [x] 10.8 Chặn ADMIN ghi lên tài khoản ADMIN khác (404, đơn và bulk); thao tác lên chính mình vẫn 409.

## 11. Chọn user giữ lại khi tenant EXCEEDED

Lưu ý: ghi chú không chạy test database ở đầu file áp dụng cho các mục 1–10; mục 11 có kiểm tra trên database.

- [ ] 11.1 Thêm `RETAINED` vào `user_status` (schema, migration) và sinh lại client; kiểm tra `migrate status` sau khi áp dụng.
- [x] 11.2 Cho lọc và trả `RETAINED` ở API user (DTO, Swagger); tính `RETAINED` vào mọi chỗ đếm giới hạn; kiểm thử đếm khi thêm, khôi phục user và khi chuyển gói.
- [x] 11.3 Thêm `PUT /api/v1/tenant/users/retained` với DTO, mã lỗi, Swagger và tài liệu lỗi; kiểm thử mọi scenario chọn và từ chối, rollback.
- [x] 11.4 Đưa `RETAINED` về `ACTIVE` khi nâng gói gỡ `EXCEEDED`; kiểm thử nâng đủ chỗ và không đủ chỗ.
- [x] 11.5 Khi đổi trạng thái tenant sang `ACTIVE`, đếm giới hạn trong cùng transaction: vượt thì ghi `EXCEEDED`, không vượt thì đưa `RETAINED` về `ACTIVE`; làm mới cache; kiểm thử cả hai trường hợp, đường xóa rồi khôi phục và rollback.
- [x] 11.6 Hiển thị và lọc `RETAINED` ở các danh sách user trên frontend, xử lý mã lỗi mới, không đổi logic gọi API và state; chạy build frontend.
- [ ] 11.7 Chạy toàn bộ test và build backend; thử trên database việc hạ gói, chọn user, đăng nhập, nâng gói (cần task 6.1, 6.2 của `add-tenant-session-auth`).
- [x] 11.8 Chặn API trạng thái tenant chuyển `EXCEEDED` sang `ACTIVE` (409), thêm mã lỗi, Swagger và tài liệu lỗi, frontend xử lý mã lỗi; kiểm thử không thay đổi tenant và user.
