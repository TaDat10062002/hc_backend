# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code                                  | HTTP | Ý nghĩa / message                                                                                                   |
| ------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------- |
| `SECTION_INVALID_PAGINATION`          | 400  | Invalid page or limit.                                                                                              |
| `SECTION_SAME_CATEGORY`               | 400  | Section is already in this category. Chuyển section vào chính category hiện tại.                                    |
| `SECTION_NOT_FOUND`                   | 404  | Section not found. ID không tồn tại, thuộc tenant khác, hoặc không ở đúng trạng thái (xem chi tiết, xóa vĩnh viễn). |
| `SECTION_CATEGORY_NOT_FOUND`          | 404  | Category not found. `categoryId` không tồn tại hoặc thuộc tenant khác.                                              |
| `SECTION_CATEGORY_DELETED`            | 409  | Category is deleted. Tạo hoặc chuyển vào category đã xóa, hoặc khôi phục section khi category cha đã xóa.           |
| `SECTION_STATUS_NOT_ALLOWED`          | 409  | Section status does not allow this operation. Sửa hoặc chuyển section đang trong thùng rác.                         |
| `SECTION_NAME_ALREADY_EXISTS`         | 409  | Section name already exists. Category đã có section chưa xóa trùng tên (không phân biệt hoa thường).                |
| `SECTION_SLUG_ALREADY_EXISTS`         | 409  | Section slug already exists. Category đã có section chưa xóa trùng slug.                                            |
| `SECTION_NAME_OR_SLUG_ALREADY_EXISTS` | 409  | Section name or slug already exists. Unique index từ chối khi ghi đồng thời.                                        |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module.
