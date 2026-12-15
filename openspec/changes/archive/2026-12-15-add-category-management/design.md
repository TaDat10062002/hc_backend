# Design

## Context

Xem `proposal.md`. Controller `workspace/categories` đã gắn sẵn guard và mã quyền. Module mới đi theo cấu trúc controller / service / repository / dto / errors của `platform/tenants`. Đây là module nghiệp vụ tenant đầu tiên, nên cách cô lập tenant ở đây sẽ được section và article dùng lại.

## Goals / Non-Goals

**Goals:**
- Mọi truy vấn đều giới hạn theo `tenantId` của identity, không nhận `tenant_id` từ client.
- Phân trang và định dạng phản hồi giống danh sách tenant.

**Non-Goals:**
- Cache Redis. Danh sách category nhỏ; thêm sau nếu đo thấy chậm.
- Category lồng nhau, API public, section.

## Decisions

### Bảng `categories`

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | `gen_random_uuid()` |
| `tenant_id` | uuid NOT NULL | FK `tenants.id`, ON DELETE RESTRICT |
| `name` | varchar(150) NOT NULL | |
| `name_search` | varchar(150) NOT NULL | tên bỏ dấu, chữ thường |
| `slug` | varchar(180) NOT NULL | |
| `description` | varchar(1000) NULL | |
| `icon` | varchar(64) NULL | tên icon Lucide |
| `status` | `category_status` NOT NULL | `PUBLIC`, `PRIVATE`, `DELETED`; default `PRIVATE` |
| `position` | integer NOT NULL | thứ tự trên trang public |
| `created_at`, `updated_at` | timestamptz(6) NOT NULL | |
| `created_by`, `updated_by` | uuid NOT NULL | FK `users.id`, ON DELETE RESTRICT |
| `deleted_by` | uuid NULL | FK `users.id`; chỉ có giá trị khi `DELETED` |

- Unique `(tenant_id, lower(name))` và `(tenant_id, slug)`, cả hai `WHERE status <> 'DELETED'`.
- Unique `(tenant_id, id)` để section sau này khai báo FK kèm tenant.
- Index `(tenant_id, updated_at DESC, position, id)` và `(tenant_id, position)`.
- Bật row level security như `tenants` và `users`.

Người thao tác lấy từ `identity.id`. Xóa mềm ghi `deleted_by`, khôi phục đưa về `NULL`; thời điểm xóa là `updated_at`, không thêm `deleted_at`. FK trỏ thẳng `users.id` vì user chỉ bị xóa mềm.

Một cột `status` chứa cả `DELETED`, giống `tenants` và `users`. Phương án tách `deleted_at` bị loại để thống nhất với code cũ; đổi lại khôi phục luôn về `PRIVATE`.

Index theo `lower(name)` không biểu diễn được trong `schema.prisma`, nên viết bằng SQL trong migration.

### Route

| Route | Quyền |
|---|---|
| `POST /workspace/categories` | `category.create` |
| `GET /workspace/categories` | `category.read` |
| `GET /workspace/categories/trash` | `category.trash.read` |
| `GET /workspace/categories/:id` | `category.read` |
| `PATCH /workspace/categories/reorder` | `category.reorder` |
| `PATCH /workspace/categories/:id` | `category.update` |
| `DELETE /workspace/categories/bulk` | `category.delete` |
| `POST /workspace/categories/bulk-restore` | `category.restore` |
| `DELETE /workspace/categories/bulk-purge` | `category.purge` |

Ba route theo lô dùng `BulkDeleteDto` (`selectedIds`) và trả `{ count }`. ID không đúng trạng thái bị bỏ qua, giống bulk delete của tenants và packages. Route tĩnh phải khai báo trước route `:id`.

Bỏ `DELETE /trash`: nó xóa không giới hạn số lượng, trái với giới hạn 100.

### Sắp xếp danh sách và `position`

Danh sách quản trị xếp theo `updated_at DESC, position ASC, id`, nên bản ghi vừa tạo, sửa, khôi phục hoặc sắp xếp nằm đầu. `position` là thứ tự riêng cho trang public. Change này chỉ cập nhật `position` qua `reorder`, không có API trả danh sách theo `position`; việc đó làm cùng trang public.

`reorder` nhận `orderedIds` (tối đa 100), lấy tập `position` hiện có của đúng các category đó rồi gán lại theo thứ tự gửi lên. Cách này dùng được trên từng trang mà không cần tải toàn bộ danh sách. Phương án bắt gửi đủ mọi ID bị loại vì không đi cùng phân trang. `reorder` cũng là cập nhật: mọi ID gửi lên nhận cùng một `updated_at` và `updated_by`, nên chúng nằm đầu danh sách quản trị theo đúng thứ tự vừa sắp.

Category tạo mới và khôi phục nhận `position = max + 1`.

### Trùng tên và đồng thời

Mọi thao tác ghi chạy trong transaction và khóa dòng tenant (`SELECT ... FOR UPDATE`), giống `tenant-rbac`. Nhờ vậy kiểm tra trùng trước khi ghi và cách tính `position` không bị race. Unique index là chốt chặn cuối, lỗi `P2002` đổi thành 409.

Kiểm tra trước cho phép trả mã lỗi riêng cho tên và slug. Tên được chuẩn hóa NFC và gộp khoảng trắng trước khi lưu, vì cùng một chữ tiếng Việt có thể gửi lên ở dạng tổ hợp khác nhau.

### Slug, search và icon

Một hàm chuẩn hóa dùng chung: bỏ dấu (gồm `đ/Đ`), chữ thường. Slug thêm bước đổi ký tự ngoài `a-z0-9` thành `-`, gộp và cắt `-` ở hai đầu. `name_search` giữ khoảng trắng. Phương án dùng extension `unaccent` bị loại để khỏi phụ thuộc quyền tạo extension.

`icon` chỉ kiểm tra định dạng kebab-case, không giữ danh sách icon để backend không phải cập nhật theo Lucide.

## Risks / Trade-offs

- [`prisma migrate dev` có thể coi index `lower(name)` là lệch schema] → chạy `migrate dev --create-only` sau khi áp dụng và kiểm tra không sinh lệnh DROP.
- [Chưa có API đọc theo `position`, client không lấy được thứ tự hiển thị hiện tại ngoài trường `position` trong từng bản ghi] → bổ sung khi làm trang public.
- [`reorder` chỉ hoán vị trong các ID gửi lên, tối đa 100] → chấp nhận.
- [Client đổi slug khi đổi tên nên link public cũ sẽ hỏng] → chấp nhận; không lưu slug cũ và không redirect.

## Migration Plan

Deploy migration (chỉ thêm mới) rồi deploy code. Rollback bằng cách deploy lại code cũ; bảng mới để nguyên không ảnh hưởng gì.
