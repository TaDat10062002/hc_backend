# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code | HTTP | Ý nghĩa / message |
| --- | --- | --- |
| `TENANT_INVALID_LIMIT` | 400 | Invalid limit. |
| `TENANT_EMAIL_OR_SLUG_ALREADY_EXISTS` | 409 | Tenant email or slug already exists. |
| `TENANT_INVALID_PAGINATION` | 400 | Invalid page or limit. |
| `TENANT_NOT_FOUND` | 404 | Tenant not found. |
| `TENANT_STATUS_NOT_ALLOWED` | 409 | Tenant status does not allow this operation. |
| `TENANT_INVALID_CURSOR` | 400 | Invalid tenant cursor. |
| `TENANT_EXCEEDED_ACTIVATION_NOT_ALLOWED` | 409 | Đổi tay tenant `EXCEEDED` sang `ACTIVE`; phải nâng gói. |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module. Không thay đổi điều kiện nghiệp vụ, thứ tự kiểm tra hoặc giao dịch.
