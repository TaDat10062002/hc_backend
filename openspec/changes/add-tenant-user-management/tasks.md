# Công việc

Theo yêu cầu người dùng: không chạy test database, không dùng Docker. Các kiểm thử dưới đây dùng mock/unit và HTTP contract; migration, độ chính xác truy vấn PostgreSQL và tính an toàn đồng thời chưa được kiểm chứng trên database thật.

## 1. Ràng buộc database và dữ liệu hiện có

- [x] 1.1 Thêm migration kiểm tra role ADMIN và tenant có nhiều ADMIN ACTIVE, tạo partial unique index với UUID ADMIN lấy từ môi trường; rà soát migration cho dữ liệu hợp lệ và dữ liệu xung đột, xác nhận SQL không tự đổi role/status.
- [x] 1.2 Thêm index truy vấn users theo tenant/status và created_at/id, cùng index tenant ACTIVE phục vụ cursor; rà soát SQL migration, chạy Prisma validate/generate và xác nhận không tắt RLS.
- [x] 1.3 Ghi tài liệu triển khai/rollback tại backend/docs/tenant-user-management.md, gồm kiểm tra dữ liệu cũ, quyền database và index phụ thuộc UUID ADMIN; đối chiếu với migration thực tế.

## 2. API tenant ACTIVE theo cursor

- [x] 2.1 Thêm DTO limit/cursor, codec có phiên bản và query keyset tenant ACTIVE giữ timestamp microsecond, lấy limit+1; test trang đầu/cuối/rỗng, trùng thời điểm, khác nhau dưới mili giây và hàng mốc không còn ACTIVE.
- [x] 2.2 Thêm GET /api/v1/tenants/active trước route :id, dùng authorize hiện có và response items/nextCursor/hasMore; test 401/403, cursor sai, limit ngoài 1–100, tham số lạ và không lẫn INACTIVE/DELETED.
- [x] 2.3 Cập nhật Swagger và tài liệu endpoint cursor, gồm ví dụ tải tiếp; chạy test tenants cũ để xác nhận API page, chi tiết, khôi phục tenant và cache hiện có không đổi hợp đồng.

## 3. Danh sách user và hợp đồng module

- [x] 3.1 Tạo platform/users với DTO, repository, service, controller và đăng ký AppModule; tích hợp SuperadminAuthService và phạm vi tenant user, test 401/403/404 và không cho thao tác tài khoản SUPERADMIN/không có tenant.
- [x] 3.2 Thêm GET /users và GET /users/:id, map trường công khai; test tìm tên/email không phân biệt hoa thường, status, tenant_id, pagination và mặc định created_at DESC/id DESC, không lộ password_hash.
- [x] 3.3 Thêm lọc created_from/to, updated_from/to theo ngày Việt Nam, dùng cùng bộ lọc items/count; test ngày sai, khoảng đảo, một cận, trọn ngày và timestamp microsecond ở ranh giới.
- [x] 3.4 Bổ sung Swagger danh sách/chi tiết và validation, ví dụ envelope/pagination; test response contract và các query sai, limit tối đa 100, offset không an toàn.

## 4. Tạo, cập nhật, chuyển tenant và mật khẩu

- [x] 4.1 Xây dựng transaction khóa đăng ký/tenant/user theo thứ tự ổn định, đọc lại tenant/role và retry hữu hạn khi tập khóa đã cũ; unit test thứ tự khóa, đọc lại điều kiện và retry; ghi rõ chưa kiểm chứng đồng thời trên PostgreSQL.
- [x] 4.2 Thêm POST /users với chuẩn hóa tên/email, hash mật khẩu, role ADMIN/EDITOR, ACTIVE mặc định; test tenant ACTIVE/đăng ký ACTIVE, thiếu gói, PENDING, max_users, email trùng kể cả DELETED và ADMIN ACTIVE trùng.
- [x] 4.3 Thêm PATCH /users/:id sửa một phần tên/email/avatar/role; test giữ trường không gửi, xóa avatar bằng null, từ chối body rỗng/field lạ/DELETED và loại chính user khi kiểm tra ADMIN trùng.
- [x] 4.4 Cho đổi tenant_id trong PATCH, chỉ khi role hiện tại không phải ADMIN; test chặn hạ role ADMIN kèm chuyển, chuyển EDITOR ACTIVE/INACTIVE, cùng tenant không tăng suất, tenant đích thiếu điều kiện và đổi role ADMIN cùng chuyển phải kiểm tra đích.
- [x] 4.5 Thêm PATCH /users/:id/password dùng argon2 và updated_at; test không cần mật khẩu cũ, chỉ ACTIVE/INACTIVE, validation 10–128, mật khẩu cũ thất bại ở lần đăng nhập mới và không lộ mật khẩu/hash trong response/log.
- [x] 4.6 Dọn cache identity sau commit cho thay đổi identity; test /me tải lại thông tin, lỗi Redis sau commit không bị mô tả là rollback; tài liệu nêu giới hạn TTL và không thu hồi toàn bộ session khi reset mật khẩu.
- [x] 4.7 Cập nhật Swagger và tài liệu create/update/transfer/password cùng ví dụ 400/404/409; kiểm tra test hợp đồng cho từng route và rollback không cập nhật một phần.

## 5. Trạng thái, xóa mềm và khôi phục

- [x] 5.1 Thêm PATCH /users/:id/status, DELETE /users/:id; test ACTIVE/INACTIVE, DELETED chỉ qua xóa mềm, giữ dữ liệu liên kết và cập nhật updated_at, chặn kích hoạt ADMIN khi có ADMIN ACTIVE khác.
- [x] 5.2 Thêm POST /users/:id/restore về ACTIVE; test tenant/đăng ký ACTIVE, thiếu/PENDING, hết suất, ADMIN ACTIVE trùng, user chưa xóa và user không tồn tại; xác nhận mọi lỗi giữ DELETED.
- [x] 5.3 Kiểm thử đồng thời tạo/đổi role/kích hoạt/khôi phục ADMIN và create/transfer/restore giành suất; dùng mock để xác nhận thứ tự kiểm tra, transaction và lỗi 409; ghi rõ chưa kiểm chứng bất biến đồng thời trên PostgreSQL.
- [x] 5.4 Kiểm thử tương tác với đổi gói hiện có và kích hoạt đăng ký, giữ khóa đăng ký chung và ánh xạ lỗi ADMIN unique; xác nhận hạ gói thủ công không đổi điều kiện và không tự sửa nghiệp vụ auto-downgrade-expired-pro.
- [x] 5.5 Cập nhật Swagger/tài liệu status/delete/restore, quy tắc count ACTIVE+INACTIVE và bảng lỗi; đối chiếu test cho các trạng thái biên và khôi phục ADMIN cũ.

## 6. Kiểm tra tích hợp trước bàn giao

- [x] 6.1 Chạy các test backend liên quan users/tenants/auth/registrations/response, backend build/lint theo script package.json; ghi rõ kết quả và giới hạn môi trường nếu chưa có PostgreSQL/Redis kiểm thử.
- [x] 6.2 Chạy luồng tích hợp API SUPERADMIN tạo user, sửa role, chuyển tenant, đặt mật khẩu, xóa/khôi phục; xác nhận tenant thiếu gói bị chặn, hạn mức dùng ACTIVE+INACTIVE và ADMIN ACTIVE duy nhất xuyên các API.
- [x] 6.3 Rà soát tài liệu và specs với hợp đồng cuối, kiểm tra OpenSpec validate --strict; xác nhận không có mật khẩu/hash trong response, tài liệu ví dụ hoặc log kiểm thử.
