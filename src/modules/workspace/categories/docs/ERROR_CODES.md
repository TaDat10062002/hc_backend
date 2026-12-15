# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code                                   | HTTP | Ý nghĩa / message                                                                                                    |
| -------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------- |
| `CATEGORY_INVALID_PAGINATION`          | 400  | Invalid page or limit.                                                                                               |
| `CATEGORY_NOT_FOUND`                   | 404  | Category not found. ID không tồn tại, thuộc tenant khác, hoặc category đã xóa ở thao tác cần category còn hoạt động. |
| `CATEGORY_STATUS_NOT_ALLOWED`          | 409  | Category status does not allow this operation. Sửa category đang trong thùng rác.                                    |
| `CATEGORY_NAME_ALREADY_EXISTS`         | 409  | Category name already exists. Tenant đã có category chưa xóa trùng tên (không phân biệt hoa thường).                 |
| `CATEGORY_SLUG_ALREADY_EXISTS`         | 409  | Category slug already exists. Tenant đã có category chưa xóa trùng slug.                                             |
| `CATEGORY_NAME_OR_SLUG_ALREADY_EXISTS` | 409  | Category name or slug already exists. Unique index từ chối khi ghi đồng thời.                                        |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module. Không thay đổi điều kiện nghiệp vụ, thứ tự kiểm tra hoặc giao dịch.
