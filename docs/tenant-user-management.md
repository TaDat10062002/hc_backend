# Quyết định API hiện tại

Đã xóa endpoint PATCH /api/v1/users/:id khỏi controller và Swagger; request trả 404 và không ghi dữ liệu. Không cho chỉnh sửa thông tin user sau khi tạo. Các endpoint trạng thái, mật khẩu, xóa và khôi phục giữ nguyên. Quyết định này thay thế các mô tả PATCH sửa thông tin bên dưới.

# Quản lý tài khoản tenant (backend)

## Khôi phục user hàng loạt về ACTIVE

`POST /api/v1/users/bulk-restore` yêu cầu SUPERADMIN ACTIVE. Body chỉ nhận `ids`: từ 1 đến 100 UUID không trùng nhau (không phân biệt chữ hoa/thường), giống bulk-delete:

```json
{ "ids": ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"] }
```

Thành công trả HTTP 200:

```json
{ "success": true, "message": "Users restored successfully", "data": { "restoredCount": 2 } }
```

Chỉ khôi phục user DELETED có tenant và không mang role SUPERADMIN; role null được giữ nguyên. Tất cả user trong batch chuyển thẳng về ACTIVE, giữ tenant/role và dữ liệu liên kết, cập nhật updated_at. Mỗi tenant phải ACTIVE, có đăng ký ACTIVE, gói tồn tại và đủ suất cho toàn bộ batch sau khôi phục; số suất gồm ACTIVE + INACTIVE. Tenant chỉ có tối đa một ADMIN ACTIVE, kể cả ADMIN cùng được khôi phục trong batch.

- 400: thiếu/sai kiểu ids, mảng rỗng, quá 100 UUID, UUID sai/trùng hoặc field lạ (kể cả status).
- 401/403: session/tài khoản không hợp lệ hoặc thiếu quyền SUPERADMIN.
- 404: user không tồn tại/ngoài phạm vi hoặc thiếu tenant; kiểm tra đủ phạm vi user trước trạng thái.
- 409: có user chưa DELETED, tenant/đăng ký/gói không đủ điều kiện, hết hạn mức, xung đột ADMIN hoặc hết số lần retry đồng thời.

Batch được xử lý trong một transaction, khóa đăng ký/tenant/user theo thứ tự cố định và đọc lại dữ liệu. Mọi lỗi trước commit rollback toàn bộ, kể cả khi đã khôi phục một user thuộc tenant khác; không có thành công một phần. Sau commit mới dọn cache identity từng user. Nếu Redis lỗi, API vẫn thành công và tiếp tục dọn các ID còn lại; cache cũ tuân theo TTL 60 giây hiện có.

Kiểm thử HTTP và mock transaction kiểm tra rollback, hạn mức gộp, xung đột hai ADMIN trong batch, cache và retry. Không chạy database/Docker; chưa kiểm chứng tính an toàn đồng thời trên PostgreSQL thật.

## Xóa mềm hàng loạt user

`POST /api/v1/users/bulk-delete` yêu cầu session của SUPERADMIN ACTIVE. Body chỉ nhận `ids`, gồm 1–100 UUID không trùng nhau (không phân biệt chữ hoa/thường):

```json
{
  "ids": [
    "11111111-1111-4111-8111-111111111111",
    "22222222-2222-4222-8222-222222222222"
  ]
}
```

Thành công trả HTTP 200:

```json
{
  "success": true,
  "message": "Users deleted successfully",
  "data": { "deletedCount": 2 }
}
```

Xử lý toàn bộ danh sách trong một transaction, kể cả user thuộc nhiều tenant. Chỉ user có tenant, không phải SUPERADMIN và đang ACTIVE/INACTIVE được xóa; ADMIN và role null vẫn thuộc phạm vi. Thao tác chuyển status sang DELETED, cập nhật updated_at, giữ nguyên tenant/role và dữ liệu liên kết, giải phóng hạn mức. Không yêu cầu tenant hoặc đăng ký ACTIVE hay còn suất để xóa.

- 400: thiếu/sai kiểu ids, mảng rỗng, quá 100 phần tử, UUID sai, ID trùng (kể cả khác chữ hoa/thường) hoặc trường lạ.
- 401/403: session/tài khoản không hợp lệ hoặc không đủ quyền SUPERADMIN.
- 404: có ít nhất một user không tồn tại hoặc ngoài phạm vi; ưu tiên kiểm tra đầy đủ phạm vi trước trạng thái.
- 409: mọi ID trong phạm vi nhưng có user đã DELETED, hoặc hết số lần retry khi dữ liệu thay đổi đồng thời.

Mọi lỗi trước commit rollback toàn bộ, không xóa một phần hoặc tự chia batch. Khóa đăng ký theo tenant_id, tenant theo id rồi user theo id tăng dần; đọc lại dữ liệu sau khóa, retry tối đa 3 lần nếu tập khóa thay đổi. Sau commit, dọn cache identity từng user; lỗi Redis không làm thất bại thao tác đã ghi và vẫn tiếp tục dọn các user còn lại. Cache cũ hết hạn theo TTL 60 giây hiện có.

Kiểm thử dùng unit/mock transaction và HTTP contract, không chạy database hoặc Docker. Mock rollback và thứ tự truy vấn không chứng minh khóa hay tính an toàn đồng thời trên PostgreSQL thực tế.

## Triển khai và rollback

Migration `20261120070000_unique_active_tenant_admin` đọc UUID từ `roles.code = 'ADMIN'` tại từng môi trường. Migration khóa ghi bảng roles/users, dừng nếu thiếu ADMIN hoặc tenant có nhiều ADMIN ACTIVE, và không tự sửa role/trạng thái dữ liệu cũ. Migration tạo partial unique index `users_one_active_admin_per_tenant`; ADMIN INACTIVE/DELETED và user không có tenant không thuộc predicate.

Trước triển khai, vận hành cần kiểm tra role ADMIN và các tenant xung đột bằng truy vấn sau. Không chạy migration trước khi xử lý xung đột bằng quyết định vận hành riêng:

```sql
SELECT id FROM roles WHERE code = 'ADMIN';
SELECT u.tenant_id, count(*) FROM users u JOIN roles r ON r.id = u.role_id
WHERE r.code = 'ADMIN' AND u.status = 'ACTIVE' AND u.tenant_id IS NOT NULL
GROUP BY u.tenant_id HAVING count(*) > 1;
```

Tài khoản migration phải có quyền tạo index, khóa bảng, đọc roles/users và thấy toàn bộ dữ liệu dưới RLS (owner không bị FORCE RLS hoặc quyền BYPASSRLS thích hợp). Không tắt RLS. Chọn thời điểm ít ghi vì kiểm tra/index khóa ghi users. Không thay UUID ADMIN sau migration; nếu phải thay, cập nhật predicate bằng migration riêng trong cùng đợt triển khai.

Migration `20261120071000_tenant_user_query_indexes` bổ sung index users theo tenant/status, created_at/id và partial index tenant ACTIVE theo created_at/id. Hai partial index được quản lý bằng SQL, không biểu diễn thành index đầy đủ trong Prisma schema.

Khi triển khai thực tế: áp dụng migration theo quy trình dự án, generate Prisma client, triển khai backend và đối chiếu Swagger. Rollback backend về bản trước không tự đảo dữ liệu user đã ghi. Chỉ bỏ index qua migration rollback được kiểm soát khi cần: `users_one_active_admin_per_tenant`, `users_tenant_id_status_idx`, `users_created_at_id_idx`, `tenants_active_created_at_id_idx`. Bỏ index ADMIN sẽ bỏ lớp bảo vệ đồng thời; không xóa user/role để rollback.

## Giới hạn kiểm chứng

Theo yêu cầu người dùng, không chạy test database hoặc Docker và không áp migration vào database trong phiên triển khai mã nguồn. Unit test với mock kiểm tra nhánh nghiệp vụ, thứ tự khóa và HTTP contract; không chứng minh được hành vi migration, microsecond PostgreSQL hoặc tính an toàn đồng thời trên database thật.

## API tenant ACTIVE

`GET /api/v1/tenants/active?limit=100` yêu cầu session của SUPERADMIN ACTIVE, trả envelope `success/message/data` hiện có. `data` gồm `items`, `nextCursor`, `hasMore`; mỗi item gồm id/name/email/slug/status/createdAt/updatedAt. Khi `hasMore=true`, gửi nguyên `nextCursor` vào query `cursor` của lần gọi kế tiếp, ví dụ `GET /api/v1/tenants/active?limit=100&cursor=<nextCursor>`. Hết dữ liệu: `nextCursor=null`, `hasMore=false`. Không có tổng số trang/bản ghi.

API chỉ lọc tenant ACTIVE, không kiểm tra gói. Giới hạn mỗi lần 1–100 (mặc định 100), không nhận tham số khác. Token có phiên bản, UUID và thời gian đủ 6 chữ số thập phân; sai token/limit/query trả 400, thiếu session trả 401, thiếu quyền trả 403. Thứ tự created_at DESC/id DESC; vẫn tải tiếp được khi tenant mốc đổi trạng thái hoặc bị xóa. Không cache và không cam kết snapshot cố định giữa các lần gọi. API tenant theo page, chi tiết, khôi phục và cache cũ giữ nguyên hợp đồng.

## API user cho SUPERADMIN

Mọi route dưới `/api/v1/users` yêu cầu session và tài khoản SUPERADMIN đang ACTIVE từ dữ liệu hiện tại. Chỉ quản lý user có tenant và không có role SUPERADMIN; role null vẫn nằm trong phạm vi. Trả 404 cho tài khoản ngoài phạm vi. Các response dùng envelope hiện có và chỉ trả id/name/email/avatar_url/tenant_id/role/status/createdAt/updatedAt; không trả mật khẩu hoặc bản băm.

| Phương thức | Route                 | Nội dung                                                                                                                                        |
| ----------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| GET         | `/users`              | page mặc định 1, limit mặc định 10/tối đa 100, search tên/email không phân biệt hoa thường, status, tenant_id, created_from/to, updated_from/to |
| GET         | `/users/:id`          | Chi tiết, kể cả DELETED                                                                                                                         |
| POST        | `/users`              | name, email, password, tenant_id, role ADMIN/EDITOR; tạo ACTIVE                                                                                 |
| PATCH       | `/users/:id`          | name/email/avatar_url/role/tenant_id; chỉ sửa trường gửi; avatar_url=null xóa avatar                                                            |
| PATCH       | `/users/:id/status`   | ACTIVE hoặc INACTIVE cho user chưa xóa                                                                                                          |
| DELETE      | `/users/:id`          | Xóa mềm về DELETED, không xóa liên kết                                                                                                          |
| POST        | `/users/:id/restore`  | Chỉ DELETED, khôi phục về ACTIVE, giữ tenant/role                                                                                               |
| PATCH       | `/users/:id/password` | newPassword dài 10–128, không cần mật khẩu cũ; data trả `{ "success": true }`                                                                   |

Ví dụ lọc: `GET /api/v1/users?page=1&limit=10&search=an&created_from=2026-11-20&created_to=2026-11-20`. Khoảng ngày gồm trọn ngày theo Asia/Ho_Chi_Minh, được đổi thành UTC từ `2026-11-19T17:00:00Z` đến trước `2026-11-20T17:00:00Z`, giữ được các hàng microsecond ở cuối ngày. Các bộ lọc kết hợp AND, cùng điều kiện cho items/count. Mặc định bỏ DELETED, sắp xếp created_at DESC/id DESC. `data` gồm items và pagination: page, limit, total, totalPages, hasPrevious, hasNext.

Ví dụ sửa một phần: `PATCH /api/v1/users/:id` với `{ "name": "Nguyễn An", "avatar_url": null }`. Không gửi lại trường không đổi. Body rỗng, field lạ, role ngoài ADMIN/EDITOR, null cho trường bắt buộc hoặc ngày lịch sai trả 400. Email được trim/hạ chữ và duy nhất cả user DELETED; tên được trim. Không nhận email_verified_at, status hoặc password qua route sửa thông tin.

Tạo/chuyển vào/khôi phục chỉ được tiếp nhận khi tenant ACTIVE, đăng ký ACTIVE, gói tồn tại và còn suất. Count gồm mọi ACTIVE và INACTIVE, kể cả ADMIN; không tính DELETED. Thiếu tenant trả 404; tenant/gói không đủ điều kiện hoặc đầy/vượt hạn mức trả 409. Cùng tenant không tăng suất; sửa thông tin/role và đổi ACTIVE/INACTIVE không kiểm tra lại điều kiện tiếp nhận. Không tự thay gói hoặc kích hoạt tenant/đăng ký.

User đang là ADMIN không được chuyển tenant, kể cả hạ role cùng request. EDITOR ACTIVE/INACTIVE được chuyển khi tenant đích đủ điều kiện; nếu đồng thời đổi sang ADMIN, kiểm tra ADMIN ACTIVE tại đích. Tạo/đổi role/kích hoạt/khôi phục ADMIN đều chỉ thành công nếu không có ADMIN ACTIVE khác, loại chính ID đang sửa. ADMIN INACTIVE/DELETED không chiếm vị trí ADMIN ACTIVE. Khôi phục lỗi giữ nguyên DELETED; không cập nhật một phần.

| Mã  | Ví dụ thông báo                              | Ý nghĩa                                                           |
| --- | -------------------------------------------- | ----------------------------------------------------------------- |
| 400 | `Invalid page or limit.`                     | Query/body sai hoặc khoảng ngày đảo                               |
| 401 | `Sign in to manage users.`                   | Thiếu session, tài khoản mất hoặc không ACTIVE                    |
| 403 | `Only SUPERADMIN accounts can manage users.` | Không đủ quyền                                                    |
| 404 | `User not found.` / `Tenant not found.`      | Không có tài nguyên hoặc ngoài phạm vi                            |
| 409 | `User email already exists.`                 | Email đã được sử dụng, kể cả DELETED                              |
| 409 | `Tenant user limit reached.`                 | Không còn suất tiếp nhận                                          |
| 409 | `Tenant already has an ACTIVE ADMIN.`        | Xung đột ADMIN ACTIVE                                             |
| 409 | `User status does not allow this operation.` | DELETED phải khôi phục trước khi sửa; restore chỉ áp dụng DELETED |
| 409 | `User changed concurrently. Please retry.`   | Hết số lần retry hữu hạn khi tập khóa/transaction thay đổi        |

Mọi ghi user dùng transaction, khóa đăng ký theo tenant_id tăng dần, tenant theo id tăng dần, rồi user; đọc lại tenant/role sau khóa. Nếu user đã chuyển tenant thì rollback và xác định lại tập khóa, tối đa 3 lần. Điều kiện tiếp nhận được kiểm tra sau khóa đăng ký dùng chung với đổi gói/kích hoạt; khóa SHARE gói trong lúc kiểm tra max_users. Partial unique index bảo vệ ADMIN, kể cả đường kích hoạt đăng ký. Hạ gói thủ công giữ nguyên quy tắc cũ. Không thay change hạ gói tự động chưa triển khai; tenant vượt Free sau hạ tự động vẫn bị chặn thao tác tăng user ở module này.

Sau commit thay đổi thông tin/role/tenant/status/khôi phục, xóa `auth:identity:<userId>` để `/me` tải lại. Nếu Redis lỗi, thao tác ghi vẫn thành công; log chỉ nêu lỗi dọn cache, không ghi input hay thông tin nhạy cảm. Cache cũ có TTL tối đa 60 giây; request cũ đang chạy có thể ghi lại cache trong giới hạn đó. Không hứa thu hồi session tức thời.

Đặt mật khẩu dùng argon2, chỉ cho ACTIVE/INACTIVE, không đổi role/tenant/status, không ghi input vào log. Mật khẩu mới áp dụng lần đăng nhập tiếp theo; session đang tồn tại vẫn theo chính sách hiện hành. Không thêm thu hồi toàn bộ session, email mật khẩu hoặc ép đổi mật khẩu.

## Kết quả xác minh mã nguồn

- `npm test`: 216 test đạt, 5 test Redis integration hiện có được bỏ qua vì không cấu hình `TEST_REDIS_URL`.
- `npm run build`, `npm run lint`, `npm run prisma:validate`, `npm run prisma:generate`: đạt.
- `openspec validate add-tenant-user-management --strict`: đạt.
- Test HTTP với controller/service/repository thật và Prisma mô phỏng kiểm tra xuyên API: tenant thiếu gói, tạo user, đổi role, chặn chuyển ADMIN, chuyển EDITOR, đổi mật khẩu, tính suất ACTIVE+INACTIVE, xóa/khôi phục, email DELETED còn được giữ và ADMIN ACTIVE duy nhất.
- Test auth xác minh `/me` tải lại sau xóa cache, mật khẩu cũ không còn đăng nhập được, mật khẩu mới có hiệu lực và session hiện hữu vẫn dùng được. Test lỗi ghi xác minh không đưa thông tin mật khẩu/bản băm vào response hoặc log.
- Không chạy test database hoặc Docker; không áp migration. Test lịch chạy đồng thời dùng mock tuần tự hóa, không chứng minh khóa/index trên PostgreSQL thực tế.V? d? l?c: `GET /api/v1/users?page=1&limit=10&status=ACTIVE&tenant_id=33333333-3333-4333-8333-333333333333`. T?m ki?m theo t?n ho?c email (b? kho?ng tr?ng ??u/cu?i) k?t h?p AND v?i hai b? l?c, c?ng ?i?u ki?n cho items/count. M?c ??nh b? DELETED, s?p x?p created_at DESC/id DESC. `data` g?m items v? pagination: page, limit, total, totalPages, hasPrevious, hasNext. C?c tham s? l?c ng?y kh?ng ???c h? tr? v? tr? 400.

Đã xóa endpoint PATCH /api/v1/users/:id khỏi controller và Swagger; request trả 404 và không ghi dữ liệu. Không cho chỉnh sửa thông tin user sau khi tạo. Các endpoint trạng thái, mật khẩu, xóa và khôi phục giữ nguyên. Quyết định này thay thế các mô tả PATCH sửa thông tin bên dưới.

# Quản lý tài khoản tenant (backend)

## Khôi phục user hàng loạt về ACTIVE

`POST /api/v1/users/bulk-restore` yêu cầu SUPERADMIN ACTIVE. Body chỉ nhận `ids`: từ 1 đến 100 UUID không trùng nhau (không phân biệt chữ hoa/thường), giống bulk-delete:

```json
{ "ids": ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"] }
```

Thành công trả HTTP 200:

```json
{ "success": true, "message": "Users restored successfully", "data": { "restoredCount": 2 } }
```

Chỉ khôi phục user DELETED có tenant và không mang role SUPERADMIN; role null được giữ nguyên. Tất cả user trong batch chuyển thẳng về ACTIVE, giữ tenant/role và dữ liệu liên kết, cập nhật updated_at. Mỗi tenant phải ACTIVE, có đăng ký ACTIVE, gói tồn tại và đủ suất cho toàn bộ batch sau khôi phục; số suất gồm ACTIVE + INACTIVE. Tenant chỉ có tối đa một ADMIN ACTIVE, kể cả ADMIN cùng được khôi phục trong batch.

- 400: thiếu/sai kiểu ids, mảng rỗng, quá 100 UUID, UUID sai/trùng hoặc field lạ (kể cả status).
- 401/403: session/tài khoản không hợp lệ hoặc thiếu quyền SUPERADMIN.
- 404: user không tồn tại/ngoài phạm vi hoặc thiếu tenant; kiểm tra đủ phạm vi user trước trạng thái.
- 409: có user chưa DELETED, tenant/đăng ký/gói không đủ điều kiện, hết hạn mức, xung đột ADMIN hoặc hết số lần retry đồng thời.

Batch được xử lý trong một transaction, khóa đăng ký/tenant/user theo thứ tự cố định và đọc lại dữ liệu. Mọi lỗi trước commit rollback toàn bộ, kể cả khi đã khôi phục một user thuộc tenant khác; không có thành công một phần. Sau commit mới dọn cache identity từng user. Nếu Redis lỗi, API vẫn thành công và tiếp tục dọn các ID còn lại; cache cũ tuân theo TTL 60 giây hiện có.

Kiểm thử HTTP và mock transaction kiểm tra rollback, hạn mức gộp, xung đột hai ADMIN trong batch, cache và retry. Không chạy database/Docker; chưa kiểm chứng tính an toàn đồng thời trên PostgreSQL thật.

## Xóa mềm hàng loạt user

`POST /api/v1/users/bulk-delete` yêu cầu session của SUPERADMIN ACTIVE. Body chỉ nhận `ids`, gồm 1–100 UUID không trùng nhau (không phân biệt chữ hoa/thường):

```json
{
  "ids": [
    "11111111-1111-4111-8111-111111111111",
    "22222222-2222-4222-8222-222222222222"
  ]
}
```

Thành công trả HTTP 200:

```json
{
  "success": true,
  "message": "Users deleted successfully",
  "data": { "deletedCount": 2 }
}
```

Xử lý toàn bộ danh sách trong một transaction, kể cả user thuộc nhiều tenant. Chỉ user có tenant, không phải SUPERADMIN và đang ACTIVE/INACTIVE được xóa; ADMIN và role null vẫn thuộc phạm vi. Thao tác chuyển status sang DELETED, cập nhật updated_at, giữ nguyên tenant/role và dữ liệu liên kết, giải phóng hạn mức. Không yêu cầu tenant hoặc đăng ký ACTIVE hay còn suất để xóa.

- 400: thiếu/sai kiểu ids, mảng rỗng, quá 100 phần tử, UUID sai, ID trùng (kể cả khác chữ hoa/thường) hoặc trường lạ.
- 401/403: session/tài khoản không hợp lệ hoặc không đủ quyền SUPERADMIN.
- 404: có ít nhất một user không tồn tại hoặc ngoài phạm vi; ưu tiên kiểm tra đầy đủ phạm vi trước trạng thái.
- 409: mọi ID trong phạm vi nhưng có user đã DELETED, hoặc hết số lần retry khi dữ liệu thay đổi đồng thời.

Mọi lỗi trước commit rollback toàn bộ, không xóa một phần hoặc tự chia batch. Khóa đăng ký theo tenant_id, tenant theo id rồi user theo id tăng dần; đọc lại dữ liệu sau khóa, retry tối đa 3 lần nếu tập khóa thay đổi. Sau commit, dọn cache identity từng user; lỗi Redis không làm thất bại thao tác đã ghi và vẫn tiếp tục dọn các user còn lại. Cache cũ hết hạn theo TTL 60 giây hiện có.

Kiểm thử dùng unit/mock transaction và HTTP contract, không chạy database hoặc Docker. Mock rollback và thứ tự truy vấn không chứng minh khóa hay tính an toàn đồng thời trên PostgreSQL thực tế.

## Triển khai và rollback

Migration `20261120070000_unique_active_tenant_admin` đọc UUID từ `roles.code = 'ADMIN'` tại từng môi trường. Migration khóa ghi bảng roles/users, dừng nếu thiếu ADMIN hoặc tenant có nhiều ADMIN ACTIVE, và không tự sửa role/trạng thái dữ liệu cũ. Migration tạo partial unique index `users_one_active_admin_per_tenant`; ADMIN INACTIVE/DELETED và user không có tenant không thuộc predicate.

Trước triển khai, vận hành cần kiểm tra role ADMIN và các tenant xung đột bằng truy vấn sau. Không chạy migration trước khi xử lý xung đột bằng quyết định vận hành riêng:

```sql
SELECT id FROM roles WHERE code = 'ADMIN';
SELECT u.tenant_id, count(*) FROM users u JOIN roles r ON r.id = u.role_id
WHERE r.code = 'ADMIN' AND u.status = 'ACTIVE' AND u.tenant_id IS NOT NULL
GROUP BY u.tenant_id HAVING count(*) > 1;
```

Tài khoản migration phải có quyền tạo index, khóa bảng, đọc roles/users và thấy toàn bộ dữ liệu dưới RLS (owner không bị FORCE RLS hoặc quyền BYPASSRLS thích hợp). Không tắt RLS. Chọn thời điểm ít ghi vì kiểm tra/index khóa ghi users. Không thay UUID ADMIN sau migration; nếu phải thay, cập nhật predicate bằng migration riêng trong cùng đợt triển khai.

Migration `20261120071000_tenant_user_query_indexes` bổ sung index users theo tenant/status, created_at/id và partial index tenant ACTIVE theo created_at/id. Hai partial index được quản lý bằng SQL, không biểu diễn thành index đầy đủ trong Prisma schema.

Khi triển khai thực tế: áp dụng migration theo quy trình dự án, generate Prisma client, triển khai backend và đối chiếu Swagger. Rollback backend về bản trước không tự đảo dữ liệu user đã ghi. Chỉ bỏ index qua migration rollback được kiểm soát khi cần: `users_one_active_admin_per_tenant`, `users_tenant_id_status_idx`, `users_created_at_id_idx`, `tenants_active_created_at_id_idx`. Bỏ index ADMIN sẽ bỏ lớp bảo vệ đồng thời; không xóa user/role để rollback.

## Giới hạn kiểm chứng

Theo yêu cầu người dùng, không chạy test database hoặc Docker và không áp migration vào database trong phiên triển khai mã nguồn. Unit test với mock kiểm tra nhánh nghiệp vụ, thứ tự khóa và HTTP contract; không chứng minh được hành vi migration, microsecond PostgreSQL hoặc tính an toàn đồng thời trên database thật.

## API tenant ACTIVE

`GET /api/v1/tenants/active?limit=100` yêu cầu session của SUPERADMIN ACTIVE, trả envelope `success/message/data` hiện có. `data` gồm `items`, `nextCursor`, `hasMore`; mỗi item gồm id/name/email/slug/status/createdAt/updatedAt. Khi `hasMore=true`, gửi nguyên `nextCursor` vào query `cursor` của lần gọi kế tiếp, ví dụ `GET /api/v1/tenants/active?limit=100&cursor=<nextCursor>`. Hết dữ liệu: `nextCursor=null`, `hasMore=false`. Không có tổng số trang/bản ghi.

API chỉ lọc tenant ACTIVE, không kiểm tra gói. Giới hạn mỗi lần 1–100 (mặc định 100), không nhận tham số khác. Token có phiên bản, UUID và thời gian đủ 6 chữ số thập phân; sai token/limit/query trả 400, thiếu session trả 401, thiếu quyền trả 403. Thứ tự created_at DESC/id DESC; vẫn tải tiếp được khi tenant mốc đổi trạng thái hoặc bị xóa. Không cache và không cam kết snapshot cố định giữa các lần gọi. API tenant theo page, chi tiết, khôi phục và cache cũ giữ nguyên hợp đồng.

## API user cho SUPERADMIN

Mọi route dưới `/api/v1/users` yêu cầu session và tài khoản SUPERADMIN đang ACTIVE từ dữ liệu hiện tại. Chỉ quản lý user có tenant và không có role SUPERADMIN; role null vẫn nằm trong phạm vi. Trả 404 cho tài khoản ngoài phạm vi. Các response dùng envelope hiện có và chỉ trả id/name/email/avatar_url/tenant_id/role/status/createdAt/updatedAt; không trả mật khẩu hoặc bản băm.

| Phương thức | Route                 | Nội dung                                                                                                                                        |
| ----------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| GET         | `/users`              | page mặc định 1, limit mặc định 10/tối đa 100, search tên/email không phân biệt hoa thường, status, tenant_id, created_from/to, updated_from/to |
| GET         | `/users/:id`          | Chi tiết, kể cả DELETED                                                                                                                         |
| POST        | `/users`              | name, email, password, tenant_id, role ADMIN/EDITOR; tạo ACTIVE                                                                                 |
| PATCH       | `/users/:id`          | name/email/avatar_url/role/tenant_id; chỉ sửa trường gửi; avatar_url=null xóa avatar                                                            |
| PATCH       | `/users/:id/status`   | ACTIVE hoặc INACTIVE cho user chưa xóa                                                                                                          |
| DELETE      | `/users/:id`          | Xóa mềm về DELETED, không xóa liên kết                                                                                                          |
| POST        | `/users/:id/restore`  | Chỉ DELETED, khôi phục về ACTIVE, giữ tenant/role                                                                                               |
| PATCH       | `/users/:id/password` | newPassword dài 10–128, không cần mật khẩu cũ; data trả `{ "success": true }`                                                                   |

Ví dụ lọc: `GET /api/v1/users?page=1&limit=10&search=an&created_from=2026-11-20&created_to=2026-11-20`. Khoảng ngày gồm trọn ngày theo Asia/Ho_Chi_Minh, được đổi thành UTC từ `2026-11-19T17:00:00Z` đến trước `2026-11-20T17:00:00Z`, giữ được các hàng microsecond ở cuối ngày. Các bộ lọc kết hợp AND, cùng điều kiện cho items/count. Mặc định bỏ DELETED, sắp xếp created_at DESC/id DESC. `data` gồm items và pagination: page, limit, total, totalPages, hasPrevious, hasNext.

Ví dụ sửa một phần: `PATCH /api/v1/users/:id` với `{ "name": "Nguyễn An", "avatar_url": null }`. Không gửi lại trường không đổi. Body rỗng, field lạ, role ngoài ADMIN/EDITOR, null cho trường bắt buộc hoặc ngày lịch sai trả 400. Email được trim/hạ chữ và duy nhất cả user DELETED; tên được trim. Không nhận email_verified_at, status hoặc password qua route sửa thông tin.

Tạo/chuyển vào/khôi phục chỉ được tiếp nhận khi tenant ACTIVE, đăng ký ACTIVE, gói tồn tại và còn suất. Count gồm mọi ACTIVE và INACTIVE, kể cả ADMIN; không tính DELETED. Thiếu tenant trả 404; tenant/gói không đủ điều kiện hoặc đầy/vượt hạn mức trả 409. Cùng tenant không tăng suất; sửa thông tin/role và đổi ACTIVE/INACTIVE không kiểm tra lại điều kiện tiếp nhận. Không tự thay gói hoặc kích hoạt tenant/đăng ký.

User đang là ADMIN không được chuyển tenant, kể cả hạ role cùng request. EDITOR ACTIVE/INACTIVE được chuyển khi tenant đích đủ điều kiện; nếu đồng thời đổi sang ADMIN, kiểm tra ADMIN ACTIVE tại đích. Tạo/đổi role/kích hoạt/khôi phục ADMIN đều chỉ thành công nếu không có ADMIN ACTIVE khác, loại chính ID đang sửa. ADMIN INACTIVE/DELETED không chiếm vị trí ADMIN ACTIVE. Khôi phục lỗi giữ nguyên DELETED; không cập nhật một phần.

| Mã  | Ví dụ thông báo                              | Ý nghĩa                                                           |
| --- | -------------------------------------------- | ----------------------------------------------------------------- |
| 400 | `Invalid page or limit.`                     | Query/body sai hoặc khoảng ngày đảo                               |
| 401 | `Sign in to manage users.`                   | Thiếu session, tài khoản mất hoặc không ACTIVE                    |
| 403 | `Only SUPERADMIN accounts can manage users.` | Không đủ quyền                                                    |
| 404 | `User not found.` / `Tenant not found.`      | Không có tài nguyên hoặc ngoài phạm vi                            |
| 409 | `User email already exists.`                 | Email đã được sử dụng, kể cả DELETED                              |
| 409 | `Tenant user limit reached.`                 | Không còn suất tiếp nhận                                          |
| 409 | `Tenant already has an ACTIVE ADMIN.`        | Xung đột ADMIN ACTIVE                                             |
| 409 | `User status does not allow this operation.` | DELETED phải khôi phục trước khi sửa; restore chỉ áp dụng DELETED |
| 409 | `User changed concurrently. Please retry.`   | Hết số lần retry hữu hạn khi tập khóa/transaction thay đổi        |

Mọi ghi user dùng transaction, khóa đăng ký theo tenant_id tăng dần, tenant theo id tăng dần, rồi user; đọc lại tenant/role sau khóa. Nếu user đã chuyển tenant thì rollback và xác định lại tập khóa, tối đa 3 lần. Điều kiện tiếp nhận được kiểm tra sau khóa đăng ký dùng chung với đổi gói/kích hoạt; khóa SHARE gói trong lúc kiểm tra max_users. Partial unique index bảo vệ ADMIN, kể cả đường kích hoạt đăng ký. Hạ gói thủ công giữ nguyên quy tắc cũ. Không thay change hạ gói tự động chưa triển khai; tenant vượt Free sau hạ tự động vẫn bị chặn thao tác tăng user ở module này.

Sau commit thay đổi thông tin/role/tenant/status/khôi phục, xóa `auth:identity:<userId>` để `/me` tải lại. Nếu Redis lỗi, thao tác ghi vẫn thành công; log chỉ nêu lỗi dọn cache, không ghi input hay thông tin nhạy cảm. Cache cũ có TTL tối đa 60 giây; request cũ đang chạy có thể ghi lại cache trong giới hạn đó. Không hứa thu hồi session tức thời.

Đặt mật khẩu dùng argon2, chỉ cho ACTIVE/INACTIVE, không đổi role/tenant/status, không ghi input vào log. Mật khẩu mới áp dụng lần đăng nhập tiếp theo; session đang tồn tại vẫn theo chính sách hiện hành. Không thêm thu hồi toàn bộ session, email mật khẩu hoặc ép đổi mật khẩu.

## Kết quả xác minh mã nguồn

- `npm test`: 216 test đạt, 5 test Redis integration hiện có được bỏ qua vì không cấu hình `TEST_REDIS_URL`.
- `npm run build`, `npm run lint`, `npm run prisma:validate`, `npm run prisma:generate`: đạt.
- `openspec validate add-tenant-user-management --strict`: đạt.
- Test HTTP với controller/service/repository thật và Prisma mô phỏng kiểm tra xuyên API: tenant thiếu gói, tạo user, đổi role, chặn chuyển ADMIN, chuyển EDITOR, đổi mật khẩu, tính suất ACTIVE+INACTIVE, xóa/khôi phục, email DELETED còn được giữ và ADMIN ACTIVE duy nhất.
- Test auth xác minh `/me` tải lại sau xóa cache, mật khẩu cũ không còn đăng nhập được, mật khẩu mới có hiệu lực và session hiện hữu vẫn dùng được. Test lỗi ghi xác minh không đưa thông tin mật khẩu/bản băm vào response hoặc log.
- Không chạy test database hoặc Docker; không áp migration. Test lịch chạy đồng thời dùng mock tuần tự hóa, không chứng minh khóa/index trên PostgreSQL thực tế.
