# Mã lỗi auth

Response lỗi nghiệp vụ auth giữ nguyên HTTP status và các trường hiện có, đồng thời thêm trường `code` ở cấp cao nhất. Frontend nên ánh xạ theo `code`, không phụ thuộc vào `message`.

| Code | Ý nghĩa |
| --- | --- |
| `AUTH_INVALID_CREDENTIALS` | Sai email hoặc mật khẩu. |
| `AUTH_ACCOUNT_UNAVAILABLE` | Email và mật khẩu đúng nhưng trạng thái user không cho phép đăng nhập. |
| `AUTH_TENANT_INACTIVE` | Email và mật khẩu đúng nhưng tenant đang ngừng hoạt động. |
| `AUTH_TENANT_DELETED` | Email và mật khẩu đúng nhưng tenant đã bị xóa. |
| `AUTH_TENANT_LIMIT_EXCEEDED` | Email và mật khẩu đúng, user còn hoạt động nhưng tenant vượt giới hạn gói và user không phải ADMIN hay được giữ lại. |
| `AUTH_INVALID_CURRENT_PASSWORD` | Mật khẩu hiện tại không đúng khi đổi mật khẩu. |
| `AUTH_INVALID_SESSION` | Phiên không hợp lệ hoặc tài khoản không còn hoạt động. |
| `AUTH_SESSION_UNAVAILABLE` | Không thể truy cập phiên khi đăng nhập. |
| `AUTH_INVALID_RESET_LINK` | Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. |
| `AUTHZ_ROLE_REQUIRED` | (403) Không đúng role hệ thống mà endpoint yêu cầu. |
| `AUTHZ_PERMISSION_DENIED` | (403) Thiếu mã quyền mà endpoint yêu cầu. |
| `AUTHZ_IDENTITY_UNAVAILABLE` | (503) Tạm thời không nạp được identity; client có thể thử lại. |

Lỗi validation vẫn trả về danh sách lỗi trường trong `data.errors`; lỗi khác có thể không có `code`. Yêu cầu quên mật khẩu luôn trả về thông báo chung như trước.
