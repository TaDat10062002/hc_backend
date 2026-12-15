# Tasks

## 1. Database

- [x] 1.1 Thêm model `categories` và enum `category_status` vào `prisma/schema.prisma`, viết migration SQL đủ index, FK người thao tác và RLS theo design; xác nhận `prisma validate`, `prisma generate` và `migrate deploy` chạy được.
- [x] 1.2 Chạy `migrate dev --create-only` sau khi áp dụng; xác nhận không sinh lệnh DROP index rồi xóa migration thử.

## 2. Tạo, xem, sửa

- [x] 2.1 Viết hàm chuẩn hóa tên, slug và chuỗi search; xác nhận unit test gồm tiếng Việt có `đ`, hai dạng Unicode và slug rỗng.
- [x] 2.2 Tạo DTO, repository, service, mã lỗi và thay stub `POST`, `GET :id`, `PATCH :id`; xác nhận test cho các scenario tạo, sửa, xem, trùng tên/slug, `createdBy`/`updatedBy` và category của tenant khác.

## 3. Danh sách

- [x] 3.1 Làm `GET /categories` và `GET /categories/trash` với phân trang, search, lọc status; xác nhận test cho các scenario danh sách, tìm kiếm và thùng rác.

## 4. Thao tác theo lô và sắp xếp

- [x] 4.1 Làm `bulk`, `bulk-restore`, `bulk-purge` và bỏ các route stub đơn lẻ cùng `DELETE trash`; xác nhận test cho giới hạn 100, ID bị bỏ qua, khôi phục trùng không đổi bản ghi nào, và `deleted_by` được ghi khi xóa, xóa trắng khi khôi phục.
- [x] 4.2 Làm `PATCH /categories/reorder`; xác nhận test cho các scenario sắp xếp, `updated_at`/`updated_by` được ghi và đầu danh sách đúng thứ tự vừa sắp.

## 5. Tài liệu và tích hợp

- [x] 5.1 Cập nhật `workspace.spec.ts` để bỏ categories khỏi nhóm stub, giữ kiểm tra 401/403 cho các route category mới; xác nhận test pass.
- [x] 5.2 Thêm Swagger (tag `Workspace - Categories`) và `categories/docs/ERROR_CODES.md`; xác nhận route hiện đúng trên trang Swagger admin.
- [x] 5.3 Chạy `npm test`, `npm run lint`, `npm run build`; tất cả phải pass.
