# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code | HTTP | Ý nghĩa / message |
| --- | --- | --- |
| `USER_ROLE_NOT_FOUND` | 404 | Role not found. |
| `USER_SUPERADMIN_NOT_ALLOWED` | 400 | SUPERADMIN cannot be assigned to a tenant user. |
| `USER_TENANT_CHANGE_NOT_ALLOWED` | 409 | User cannot change tenant. |
| `USER_NOT_FOUND` | 404 | User not found. |
| `USER_STATUS_NOT_ALLOWED` | 409 | User status does not allow this operation. |
| `USER_TENANT_NOT_FOUND` | 404 | Tenant not found. |
| `USER_TENANT_NOT_ACTIVE` | 409 | Tenant and registration must be ACTIVE. |
| `USER_TENANT_PACKAGE_MISSING` | 409 | Tenant package is missing. |
| `USER_LIMIT_REACHED` | 409 | Tenant user limit reached. |
| `USER_REQUESTED_ROLE_MISSING` | 409 | Requested role is missing. |
| `USER_ACTIVE_ADMIN_ALREADY_EXISTS` | 409 | Tenant already has an ACTIVE ADMIN. |
| `USER_CONCURRENT_MODIFICATION` | 409 | User changed concurrently. Please retry. |
| `USER_INVALID_PAGINATION` | 400 | Invalid page or limit. |
| `USER_EMPTY_UPDATE` | 400 | Update body must not be empty. |
| `USER_EMAIL_ALREADY_EXISTS` | 409 | User email already exists. |
| `USER_SELF_ACTION_NOT_ALLOWED` | 409 | ADMIN tự khóa, tự xóa hoặc tự đặt mật khẩu qua `/tenant/users`. |
| `USER_ADMIN_ROLE_NOT_ALLOWED` | 400 | ADMIN tạo user với role ADMIN qua `/tenant/users`. |
| `USER_TENANT_NOT_EXCEEDED` | 409 | Chọn user giữ lại khi tenant không `EXCEEDED`. |
| `USER_RETAINED_LIMIT_EXCEEDED` | 409 | Số user chọn (cộng ADMIN) vượt giới hạn gói. |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module. Không thay đổi điều kiện nghiệp vụ, thứ tự kiểm tra hoặc giao dịch.
