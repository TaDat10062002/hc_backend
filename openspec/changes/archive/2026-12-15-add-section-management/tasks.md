## 1. Dùng chung

- [x] 1.1 Chuyển `utils/text.ts` của category sang `src/common/utils/text.ts`, sửa import trong category (DTO, service, test), test `text.spec.ts` đi theo.

## 2. Module section

- [x] 2.1 `errors/section-errors.ts` với `SectionErrorCode` và `sectionError`; `docs/ERROR_CODES.md`.
- [x] 2.2 DTO: `create-section`, `update-section`, `move-section`, `list-trashed-sections-query`, `list-sections-query`.
- [x] 2.3 `sections.repository.ts`: `sectionSelect` (kèm `category {id,name,status}`), `write()`, `findById`, `list`, `create`, `update`, `move`, `softDelete`, `restore`, `purge`, `purgeMany`, kiểm tra category cha, `assertUnique` theo `category_id`.
- [x] 2.4 `sections.service.ts`: `detail`, `create`, `update`, `move`, `findOne`, `list`, `listTrash`, phân trang, `deleteMany`, `restoreMany`, `purgeMany`, `purge`; đổi `P2002` thành 409.
- [x] 2.5 `sections.controller.ts`: thay stub bằng 10 route, giữ `GET :id`, bỏ `DELETE trash`, route tĩnh trước `:id`, Swagger và `@ResponseMessage` theo category.
- [x] 2.6 `sections.module.ts`: đăng ký service và repository; kiểm tra `workspace.module.ts`.

## 3. Cascade ở category

- [x] 3.1 `CategoriesRepository.softDelete` chạy trong `write()` và xóa mềm các section sống của category.
- [x] 3.2 `CategoriesRepository.purge` chạy trong `write()` và xóa vĩnh viễn section của category trước khi xóa category.
- [x] 3.3 Cập nhật mô tả Swagger của `bulk-delete` và `bulk-purge` category, ghi rõ cascade và mất dữ liệu.

## 4. Kiểm thử

- [x] 4.1 `sections.controller.spec.ts`: quyền, route (gồm `GET :id`), validation (status, `categoryId` khi sửa, quá 100 ID, `items_per_page=101`).
- [x] 4.2 `sections.integration.spec.ts`: trùng tên và slug trong category, cùng tên khác category, bỏ qua `DELETED`, `created_by` và `updated_by`, move (trùng ở đích, đích đã xóa, cùng category), restore (category cha xóa, trùng, hai bản trong lô), purge và bulk-purge (chỉ `DELETED`, bỏ qua ID khác, quá 100 ID), xem chi tiết (404 khi `DELETED` hoặc tenant khác), cô lập tenant.
- [x] 4.3 Test category: xóa mềm cascade (giữ nguyên section đã xóa từ trước), restore category không khôi phục section, purge cascade và rollback khi lỗi.
- [x] 4.4 Sửa `workspace/test/workspace.spec.ts` cho các route stub đã bỏ.

## 5. Hoàn tất

- [x] 5.1 Chạy lint, build, toàn bộ test; `openspec validate add-section-management --strict`.
