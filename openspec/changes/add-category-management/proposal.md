# Proposal

## Why

Category là tầng đầu của cấu trúc `category → section → article`, nhưng các endpoint `/api/v1/workspace/categories` hiện chỉ là stub và database chưa có bảng nào. Tenant cần quản lý được category trước khi làm section, article và trang public helpcenter.

## What Changes

- Thêm bảng `categories` theo tenant, với status `PUBLIC`, `PRIVATE`, `DELETED` và tên icon Lucide.
- Ghi nhận người tạo, người cập nhật và người xóa mềm; mọi thao tác ghi đưa category lên đầu danh sách quản trị.
- Tạo, xem chi tiết, sửa category. Category mới luôn là `PRIVATE`.
- Danh sách có phân trang, search theo tên, lọc theo status; thùng rác là danh sách riêng.
- Xóa mềm, khôi phục (về `PRIVATE`) và xóa vĩnh viễn theo lô, tối đa 100 ID mỗi lần.
- API cho admin cập nhật thứ tự hiển thị, dùng cho trang public sau này. Chưa có API trả danh sách theo thứ tự đó.
- **BREAKING** (chỉ với route stub): bỏ `DELETE /categories/:id`, `POST /categories/:id/restore`, `DELETE /categories/:id/purge` và `DELETE /categories/trash`; thay bằng các route theo lô.

Ngoài phạm vi: section, article, giao diện frontend, API và trang public.

## Capabilities

### New Capabilities

- `category-management`: quản lý vòng đời, tìm kiếm, phân trang và thứ tự category của một tenant.

### Modified Capabilities

- `api-authorization`: categories không còn nằm trong nhóm endpoint workspace stub.

## Impact

- Database: một migration thêm bảng `categories` và enum `category_status`. Không đổi bảng cũ ngoài quan hệ Prisma trên `tenants` và `users`.
- Code: `src/modules/workspace/categories/`, `src/modules/workspace/test/workspace.spec.ts`.
- Quyền: dùng lại các mã `category.*` đã có, không seed thêm.
- Không thêm dependency.
