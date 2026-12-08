# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code                                      | HTTP | Ý nghĩa / message                             |
| ----------------------------------------- | ---- | --------------------------------------------- |
| `TENANT_RBAC_TENANT_NOT_FOUND`            | 404  | Tenant not found.                             |
| `TENANT_RBAC_ROLE_NOT_FOUND`              | 404  | Role not found.                               |
| `TENANT_RBAC_PERMISSION_OUTSIDE_SNAPSHOT` | 400  | Permission is outside the tenant snapshot.    |
| `TENANT_RBAC_PERMISSION_NOT_ASSIGNABLE`   | 400  | User and role permissions cannot be assigned. |
| `TENANT_RBAC_CONCURRENT_MODIFICATION`     | 409  | Concurrent change. Please retry.              |
| `TENANT_RBAC_ROLE_CODE_ALREADY_EXISTS`    | 409  | Role code already exists.                     |
| `TENANT_RBAC_ROLE_IN_USE`                 | 409  | Role is referenced by a user.                 |
| `TENANT_RBAC_EMPTY_UPDATE`                | 400  | At least one field is required.               |
| `TENANT_RBAC_USER_NOT_FOUND`              | 404  | User not found.                               |
| `TENANT_RBAC_USER_HAS_DIFFERENT_ROLE`     | 409  | User has a different role.                    |
| `TENANT_RBAC_INVALID_CURSOR`              | 400  | Invalid role cursor.                          |
| `TENANT_RBAC_INVALID_PAGINATION`          | 400  | Invalid page or limit.                        |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module. Không thay đổi điều kiện nghiệp vụ, thứ tự kiểm tra hoặc giao dịch.
