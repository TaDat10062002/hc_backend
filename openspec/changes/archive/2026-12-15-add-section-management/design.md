# Design

## Context

Xem `proposal.md`. Bảng `sections` đã có trong `schema.prisma` và migration `20261215020000_add_sections` (FK ghép `(tenant_id, category_id)` tới `categories`, unique một phần theo `category_id`). `SectionsController` là stub; module `workspace/categories` là mẫu: controller / service / repository / dto / errors / docs / test, ghi trong `write()` khóa dòng tenant, trùng tên kiểm tra trước rồi `P2002` là chốt chặn cuối.

## Goals / Non-Goals

**Goals:**
- Section đi đúng pattern category để người đọc code chuyển qua lại không phải học lại.
- Bất biến: category `DELETED` thì mọi section của nó là `DELETED`.

**Non-Goals:**
- Sắp xếp section, API public, article.
- Khôi phục section khi khôi phục category.

## Decisions

### Database

Không thêm migration. Schema hiện tại đủ: unique `(category_id, lower(name))` và `(category_id, slug)` đều `WHERE status <> 'DELETED'`, index `(tenant_id, updated_at DESC, id)` cho danh sách và thùng rác, index `(tenant_id, category_id)` cho lọc theo category. `deleted_by` và `updated_at` thay cho `deleted_at`, như category.

### Route

| Route | Quyền | Ghi chú |
|---|---|---|
| `POST /workspace/sections` | `section.create` | trả 201 |
| `GET /workspace/sections` | `section.read` | `page`, `items_per_page`, `search`, `status`, `categoryId` |
| `GET /workspace/sections/trash` | `section.trash.read` | `page`, `items_per_page`, `search`, `categoryId` |
| `GET /workspace/sections/:id` | `section.read` | 404 nếu không có hoặc `DELETED` |
| `PATCH /workspace/sections/:id` | `section.update` | |
| `POST /workspace/sections/:id/move` | `section.move` | body `{ categoryId }` |
| `DELETE /workspace/sections/bulk` | `section.delete` | `BulkDeleteDto`, trả `{ count }` |
| `POST /workspace/sections/bulk-restore` | `section.restore` | `BulkDeleteDto`, trả `{ count }` |
| `DELETE /workspace/sections/bulk-purge` | `section.purge` | `BulkDeleteDto`, trả `{ count }`, bỏ qua ID không ở `DELETED` |
| `DELETE /workspace/sections/:id/purge` | `section.purge` | một section, 404 nếu không ở `DELETED` |

Route tĩnh (`trash`, `bulk`, `bulk-restore`, `bulk-purge`) khai báo trước `:id`. Route `DELETE /trash` của stub bị bỏ (xóa không giới hạn, trái với giới hạn 100, giống lý do category bỏ nó). `GET /:id` được giữ như category. Các route stub còn lại đổi tên cho đúng mẫu (`DELETE :id` và `POST :id/restore` thay bằng bản theo lô). Mã quyền không đổi. Controller bỏ `stubResponse`, thêm `@ApiCookieAuth`, `@ResponseMessage`, ví dụ Swagger như category; mô tả `purge` của category ghi rõ cascade xóa section.

### Response

Chi tiết và item của danh sách có cùng dạng, gồm `id`, `name`, `slug`, `description`, `status`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`, `deletedBy`, và `category: { id, name, status }`. `category.status` cho UI biết section trong thùng rác có khôi phục được ngay hay phải khôi phục category trước.

### DTO

- `ListTrashedSectionsQueryDto` (`page`, `items_per_page`, `search`, `categoryId` là UUID) và `ListSectionsQueryDto` kế thừa, thêm `status` `PUBLIC|PRIVATE`.
- `CreateSectionDto`: `categoryId`, `name`, `slug`, `description`. `UpdateSectionDto`: `name`, `slug`, `description`, `status`. `MoveSectionDto`: `categoryId`. Global `ValidationPipe` đang từ chối trường lạ, nên `status`, `created_by`, `categoryId` ở update trả 400 như category.
- `toName`, `toSlug`, `toSearchText` dùng lại từ `categories/utils/text.ts`. Vì đây là hàm dùng chung hai module, chuyển sang `common/utils/text.ts` và để category import từ đó; không copy.

### Ghi đồng thời

Mọi thao tác ghi section chạy trong `write()`: transaction + `SELECT ... FOR UPDATE` trên dòng tenant. Trong đó, trước khi ghi, đọc category đích và kiểm tra trùng; `P2002` đổi thành 409 `SECTION_NAME_OR_SLUG_ALREADY_EXISTS`. Vì xóa mềm và purge của category cũng đi qua khóa tenant (xem dưới), "xóa category" và "tạo, chuyển, khôi phục section vào category đó" không thể chạy chen nhau. Khóa theo tenant thay vì theo category để giữ một thứ tự khóa duy nhất, không có deadlock. Đổi lại các ghi của một tenant xếp hàng; chấp nhận vì tần suất thấp, giống category.

### Kiểm tra category cha

Một hàm dùng chung trong repository đọc category theo `(tenant_id, id)`:
- không có → 404 `SECTION_CATEGORY_NOT_FOUND` (gồm cả category tenant khác);
- `DELETED` → 409 `SECTION_CATEGORY_DELETED`.

Áp dụng cho create và move. Restore dùng truy vấn một lần cho cả lô.

### Chuyển section

Trong `write()`: đọc section (không có → 404; `DELETED` → 409 `SECTION_STATUS_NOT_ALLOWED`); category đích bằng category hiện tại → 400 `SECTION_SAME_CATEGORY`; kiểm tra category đích; kiểm tra trùng tên rồi slug ở đích (dùng lại `assertUnique` với `category_id` đích); cập nhật `category_id`, `updated_by`, `updated_at`. Status giữ nguyên. Phương án tự đổi slug khi trùng bị loại: người dùng phải thấy xung đột và tự đổi tên trước.

### Khôi phục theo lô

Trong `write()`: lấy các section `DELETED` trong lô; nếu có section mà category cha `DELETED` → 409 `SECTION_CATEGORY_DELETED`; kiểm tra trùng bằng một truy vấn gộp các dòng sống của những category liên quan cùng các dòng sắp khôi phục, `GROUP BY category_id, lower(name)` và `GROUP BY category_id, slug` (giống `findRestoreConflicts` của category nhưng nhóm thêm theo `category_id`); sau đó `UPDATE` về `PRIVATE`, `deleted_by = NULL`, `updated_by`, `updated_at`. Thứ tự kiểm tra: category cha trước, trùng tên, trùng slug.

### Cascade từ category

Sửa `CategoriesRepository`, giữ nguyên route và response:
- `softDelete`: chuyển vào `write()`. Chọn các ID category đang sống trong lô, `updateMany` categories như cũ, rồi `updateMany` sections có `category_id` thuộc các ID đó và `status <> 'DELETED'` sang `DELETED` với `updated_by = deleted_by = actor`, cùng `now`. Section đã `DELETED` không bị chạm nên giữ `deleted_by` và `updated_at` cũ. Trả `count` của category.
- `purge`: chuyển vào `write()`. Chọn các ID category `DELETED` trong lô, `deleteMany` sections của chúng, rồi `deleteMany` categories. Cùng transaction nên lỗi giữa chừng không xóa gì. Phương án chặn bằng 409 khi còn section bị loại vì người dùng đã chọn cascade.
- `restore` không đổi: không động tới section. Bất biến vẫn đúng vì khôi phục category chỉ làm category sống, section còn `DELETED`.

### Mã lỗi

`SectionErrorCode` trong `errors/section-errors.ts`, cùng hàm `sectionError(code, message, status)` như `categoryError`, và `docs/ERROR_CODES.md`: `SECTION_INVALID_PAGINATION` (400), `SECTION_SAME_CATEGORY` (400), `SECTION_NOT_FOUND` (404), `SECTION_CATEGORY_NOT_FOUND` (404), `SECTION_CATEGORY_DELETED` (409), `SECTION_STATUS_NOT_ALLOWED` (409), `SECTION_NAME_ALREADY_EXISTS`, `SECTION_SLUG_ALREADY_EXISTS`, `SECTION_NAME_OR_SLUG_ALREADY_EXISTS` (409).

### Danh sách và thùng rác

Cùng hàm `page()` như category: kiểm tra `page`, `items_per_page` (1–100), `search` qua `name_search contains` có escape `%`, `_`, `\`. Danh sách lọc `status` hoặc `{ not: 'DELETED' }`; thùng rác lọc `DELETED`; cả hai thêm `category_id` nếu có `categoryId`. Sắp `updated_at DESC, id ASC`, khớp index. Thùng rác "xóa mới nhất trước" nhờ `updated_at` được đặt cùng lúc với xóa.

## Risks / Trade-offs

- [Cascade xóa vĩnh viễn làm mất section mà người dùng không chọn trực tiếp] → ghi rõ trong mô tả Swagger của `bulk-purge` category và trong delta spec; client nên cảnh báo trước khi gọi.
- [Sửa `softDelete` và `purge` của category làm hai thao tác này chậm hơn và xếp hàng theo tenant] → lô tối đa 100; chấp nhận.
- [Section có thể `PUBLIC` dưới category `PRIVATE`] → ngoài phạm vi; xử lý khi làm trang public.
- [Khi thêm article, FK article → section `RESTRICT` sẽ làm cascade purge lỗi] → change article phải mở rộng cascade; ghi trong tasks của change đó.
- [Dữ liệu cũ: category `DELETED` đã có section sống] → bảng `sections` mới tạo trong cùng đợt, chưa có dữ liệu; không cần backfill.

## Migration Plan

Không có migration mới; deploy code. Rollback bằng deploy lại code cũ (stub); dữ liệu section đã tạo vẫn nằm trong bảng.
