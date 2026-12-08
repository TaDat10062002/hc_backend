# Mã lỗi HTTP chung

Bộ lọc lỗi trả `code` ở cấp cao nhất trong response. Với lỗi 4xx đã có mã nghiệp vụ, mã đó được ưu tiên; nếu không, các status sau có mã chung:

| HTTP | Code |
| --- | --- |
| 400 | `BAD_REQUEST` |
| 401 | `UNAUTHORIZED` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` |
| 429 | `TOO_MANY_REQUESTS` |
| 500–599 | `INTERNAL_SERVER_ERROR` |

Lỗi có mã chung dùng thông báo thân thiện tiếng Việt tương ứng. Lỗi validation vẫn giữ chi tiết trường trong `data.errors`. Lỗi 5xx luôn dùng mã và thông báo chung, không trả mã hoặc chi tiết nội bộ (ngoại lệ duy nhất: `AUTHZ_IDENTITY_UNAVAILABLE` của 503). Các status khác chưa có mã chung vẫn giữ hành vi hiện tại.
