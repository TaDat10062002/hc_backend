# Phân trang role theo tenant

Hai prefix `/api/v1/tenant` (ADMIN) và `/api/v1/tenants/{tenant_id}` (SUPERADMIN) có cùng hai endpoint đọc role. Response dùng envelope `{ success, message, data }`.

| Endpoint            | Query                                                    | `data`                                                                            | Mục đích                                                                                                           |
| ------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /roles`        | `page` mặc định 1, `items_per_page` mặc định 20 (1–100), `search` | `{ items, pagination: { page, limit, total, totalPages, hasPrevious, hasNext } }` | Bảng quản lý; chỉ role thuộc tenant.                                                                               |
| `GET /roles/cursor` | `items_per_page` mặc định 20 (1–100), `cursor`, `search`          | `{ items, nextCursor, hasMore }`                                                  | Chọn role khi tạo user; mỗi response có role hệ thống ADMIN (`tenant_id: null`) và tối đa `items_per_page` role của tenant. |

Hai danh sách role tenant sắp theo `created_at DESC, id DESC` và tìm theo code/name không phân biệt hoa thường. Cursor gắn với tenant và chuỗi search nên không thể dùng lại cho tenant/search khác. ADMIN được đặt đầu mỗi trang cursor, kể cả khi search không khớp tên/code ADMIN; client cần loại trùng theo `id` khi nối các trang. `nextCursor` chỉ đánh dấu vị trí role tenant, không tính ADMIN. Nếu role hệ thống ADMIN chưa được cấu hình, cursor trả 404 thay vì trả danh sách thiếu ADMIN.

Ví dụ `GET /api/v1/tenants/{tenant_id}/roles?page=2&items_per_page=5` trả `pagination.page=2` và `pagination.total` là tổng role của tenant. `GET /api/v1/tenants/{tenant_id}/roles/cursor?items_per_page=100` trả ADMIN cùng tối đa 100 role tenant, và dùng `nextCursor` cho lần tải tiếp.
