# Vòng đời đăng ký gói

Các API dưới đây yêu cầu session của tài khoản `ACTIVE` có role `SUPERADMIN`.

| Thao tác | API | Điều kiện và kết quả |
| --- | --- | --- |
| Kích hoạt gói ban đầu | `POST /api/v1/tenant-registrations/:id/active` | Đăng ký `PENDING`; `HC_FREE` gửi `{}`, lưu hai ngày là `null`; `HC_PRO` bắt buộc gửi `startedAt`, `endedAt` hợp lệ, có múi giờ và ngày bắt đầu không sau ngày kết thúc. Tạo ADMIN, sao chép quyền gói và chuyển sang `ACTIVE` trong cùng transaction. |
| Nâng Free → Pro | `POST /api/v1/tenant-registrations/:id/upgrade` | Đăng ký `ACTIVE`, gói `HC_FREE`; body bắt buộc có `started_at`, `ended_at` là ISO 8601 có múi giờ, bắt đầu không sau kết thúc. Chuyển sang `HC_PRO`, lưu thời hạn đã chọn và thay quyền theo gói đích. |
| Hạ Pro → Free | `POST /api/v1/tenant-registrations/:id/downgrade` | Đăng ký `ACTIVE`, gói `HC_PRO`; không gửi body. Đặt `started_at` bằng thời điểm xử lý trên BE, `ended_at = NULL`. Số user `ACTIVE` và `INACTIVE` không được vượt `max_users` của `HC_FREE`; không tính `DELETED`. Vượt giới hạn trả `409`, giữ nguyên dữ liệu. |

Chuyển gói giữ nguyên trạng thái đăng ký và user; cập nhật gói, thời hạn và quyền trong cùng transaction. CRUD đăng ký `PENDING` vẫn giữ nguyên. Response vẫn dùng `startedAt`, `endedAt`; body upgrade dùng `started_at`, `ended_at`. Thiếu ngày, ngày sai hoặc bắt đầu sau kết thúc trả `400`, không đổi dữ liệu.

Áp dụng migration `20261119010000_allow_undated_tenant_activation` và `20261119020000_allow_open_ended_free_period` trước khi triển khai. Đăng ký chỉ có hai trạng thái `PENDING`, `ACTIVE`. `PENDING` có hai ngày null; `ACTIVE` có thể có hai ngày null hoặc ngày bắt đầu với ngày kết thúc nullable; nếu có ngày kết thúc thì bắt đầu không được sau kết thúc. Kích hoạt ban đầu giữ nguyên: `HC_FREE` lưu hai ngày null, gói khác yêu cầu đủ hai ngày.

API kích hoạt ban đầu chỉ nhận `PENDING`; nâng/hạ gói chỉ nhận `ACTIVE`. Schema, mapper, bộ lọc và Swagger sử dụng đúng hai trạng thái trên.

## Tích hợp quyền tenant RBAC

Role tenant lưu cấu hình trong role_permissions; quyền hiệu lực là giao với tenant_permissions hiện hành. changePackage chỉ thay snapshot trong transaction có khóa đăng ký, giữ role/user/quyền cấu hình. Ví dụ cấu hình A/B/C: snapshot A/B/C → A/B → A/B/C/D cho hiệu lực A/B/C → A/B → A/B/C, không tự cấp D. Mỗi lần đọc identity/auth/me đọc database nhất quán, không dùng quyền session/cache cũ và không yêu cầu đăng nhập lại. Lỗi Redis không duy trì quyền đã thu hồi.

Hạ Pro tự động chưa triển khai. Worker tương lai phải dùng cùng khóa đăng ký, giữ cấu hình role và để resolver đọc snapshot đã commit. Guard permission trên toàn bộ API cũ không thuộc change này. Chi tiết hợp đồng trong [tenant-rbac.md](tenant-rbac.md).
