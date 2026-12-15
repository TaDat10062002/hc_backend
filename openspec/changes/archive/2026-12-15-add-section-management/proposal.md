# Proposal

## Why

Bảng `sections` và các mã quyền `section.*` đã có, nhưng `SectionsController` vẫn là stub trả dữ liệu giả. Người dùng chưa thể tạo, tìm, chuyển hay dọn thùng rác section, trong khi section là tầng trung gian giữa category và article.

## What Changes

- Thay stub `workspace/sections` bằng module thật theo mẫu `workspace/categories` (controller / service / repository / dto / errors / docs / test).
- API section: xem chi tiết; danh sách phân trang có lọc `status`, `categoryId` và tìm theo tên; thùng rác; tạo; sửa; xóa mềm theo lô; khôi phục theo lô; chuyển sang category khác; xóa vĩnh viễn một section và xóa vĩnh viễn theo lô.
- Tên và slug section MUST không trùng trong cùng một category (bỏ qua section `DELETED`). `created_by` và `updated_by` lấy từ user đăng nhập.
- Xóa mềm, khôi phục và xóa vĩnh viễn theo lô, mỗi lô tối đa 100 section/request.
- Chuyển section phải kiểm tra trùng tên và slug ở category đích trước khi chuyển.
- Khôi phục section chỉ được khi category cha có status khác `DELETED`.
- **Sửa module category:** xóa mềm category kéo theo xóa mềm các section còn sống của nó; xóa vĩnh viễn category kéo theo xóa vĩnh viễn các section của nó trong cùng transaction (dữ liệu section mất hẳn, phải ghi rõ trong mô tả API).
- Không đổi schema: dùng lại migration `20261215020000_add_sections`.
- Ngoài phạm vi: sắp xếp section (không có `position`), `DELETE /trash` (dọn cả thùng rác), API public, article.

## Capabilities

### New Capabilities
- `section-management`: quản lý section trong category của một tenant: xem, tìm, tạo, sửa, chuyển category, thùng rác, khôi phục và xóa vĩnh viễn.

### Modified Capabilities
- `category-management`: xóa mềm và xóa vĩnh viễn category kéo theo section của nó.

## Impact

- Code: `src/modules/workspace/sections/*` (viết mới), `src/modules/workspace/categories/categories.repository.ts` và service (cascade, khóa tenant cho xóa mềm và purge), test của hai module, `workspace.spec.ts`.
- API: 10 route `workspace/sections`; `DELETE /workspace/sections/trash` của stub bị bỏ (lý do trong `design.md`).
- Dữ liệu: không có migration mới. Không có quyền mới trong catalog.
