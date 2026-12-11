# Mã lỗi nghiệp vụ

Response lỗi nghiệp vụ bổ sung `code` ở cấp cao nhất; giữ nguyên HTTP status và message hiện có.

| Code | HTTP | Ý nghĩa / message |
| --- | --- | --- |
| `TENANT_REGISTRATION_NOT_FOUND` | 404 | Tenant registration not found. |
| `TENANT_REGISTRATION_PACKAGE_CHANGE_NOT_ALLOWED` | 409 | Invalid source package or registration status. |
| `TENANT_REGISTRATION_UPGRADE_DATES_REQUIRED` | 400 | started_at and ended_at are required for upgrade. |
| `TENANT_REGISTRATION_PACKAGE_DATES_REQUIRED` | 400 | startedAt and endedAt are required for this package. |
| `TENANT_REGISTRATION_PACKAGE_NOT_FOUND` | 400 hoặc 404 | Không tìm thấy gói khi cập nhật (400) hoặc chuyển gói (404). |
| `TENANT_REGISTRATION_DOWNGRADE_USER_LIMIT` | 409 | Số user vượt giới hạn gói đích. |
| `TENANT_REGISTRATION_INVALID_DATES` | 400 | started_at and ended_at are required; started_at must be before or equal to ended_at. |
| `TENANT_REGISTRATION_ALREADY_EXISTS` | 409 | Tenant already has a registration. |
| `TENANT_REGISTRATION_TENANT_OR_PACKAGE_NOT_FOUND` | 400 | Tenant or package not found. |
| `TENANT_REGISTRATION_INVALID_PAGINATION` | 400 | Invalid page or limit. |
| `TENANT_REGISTRATION_UPDATE_NOT_ALLOWED` | 409 | Only pending registrations can be updated. |
| `TENANT_REGISTRATION_DELETE_NOT_ALLOWED` | 409 | Only pending registrations can be deleted. |
| `TENANT_REGISTRATION_INVALID_DATE_RANGE` | 400 | startedAt must be before or equal to endedAt. |
| `TENANT_REGISTRATION_ACTIVATION_NOT_ALLOWED` | 409 | Only pending registrations can be activated. |
| `TENANT_REGISTRATION_ACTIVATION_CONFLICT` | 409 | Admin email, ACTIVE tenant ADMIN or tenant permission already exists. |

Lỗi xác thực, phân quyền, UUID và validation dùng cơ chế chung; lỗi hệ thống không dùng mã nghiệp vụ của module. Không thay đổi điều kiện nghiệp vụ, thứ tự kiểm tra hoặc giao dịch.
