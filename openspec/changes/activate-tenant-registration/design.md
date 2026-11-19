# Thiết kế

## Bối cảnh

Xem `proposal.md` và `specs/tenant-registration-activation/spec.md`. Backend dùng NestJS, Prisma, PostgreSQL; `tenant_registrations` hiện chỉ được tạo/sửa/xóa ở trạng thái `PENDING`. Bảng `users` yêu cầu `email` duy nhất toàn hệ thống, `name`, `password_hash`; role `ADMIN` đã được seed trong `roles`. `system_permissions.code` là khóa chính, `package_permissions` chứa `(package_id, permission_code)`. Frontend đã có trang quản lý đăng ký, service và form xem/sửa đăng ký.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Một lần kích hoạt tạo đủ trạng thái, thời hạn, ADMIN và bản sao quyền; mọi trường hợp lỗi giữ dữ liệu cũ. Trang quản lý cho phép nhập thời hạn và hiển thị kết quả ngay sau thành công.

**Ngoài phạm vi:** Tự tính ngày hết hạn theo gói, đổi gói sau kích hoạt, thực thi kiểm tra quyền tenant, cấp thêm user, gửi email hoặc đặt lại mật khẩu, chỉnh sửa quyền tenant sau kích hoạt.

## Quyết định

Cập nhật hiện hành: `HC_FREE` kích hoạt bằng body `{}`, lưu `started_at` và `ended_at` là `null`; chỉ `HC_PRO` hiển thị hai ô chọn ngày bắt buộc. Các mô tả thời hạn bên dưới áp dụng cho Pro. Migration `20261119010000_allow_undated_tenant_activation` thay ràng buộc cũ bằng quy tắc hai ngày cùng null hoặc cùng có giá trị hợp lệ đối với `ACTIVE`; `PENDING` vẫn có hai ngày null. Backend kiểm tra lại gói trong transaction sau khi khóa hàng; nâng Pro nhận thời hạn từ body upgrade; hạ Free đặt bắt đầu hiện tại và kết thúc null theo migration `20261119020000_allow_open_ended_free_period`.

1. **Hợp đồng API.** Dùng `POST /api/v1/tenant-registrations/:id/active`, `ParseUUIDPipe`; body bắt buộc có `startedAt`, `endedAt` là ISO 8601 có `Z` hoặc offset, ngày bằng nhau hợp lệ. Response kích hoạt trả `{ registration, admin, permissions }`. Các API đọc đăng ký thêm `startedAt`, `endedAt` (null nếu `PENDING`) và không đọc/trả mật khẩu. Dùng `Cache-Control: no-store` cho response kích hoạt.
2. **Lược đồ và ràng buộc.** Thêm `started_at`, `ended_at` kiểu `timestamptz(6)` nullable. Migration thêm `CHECK`: `PENDING` có cả hai null; `ACTIVE` có cả hai ngày với `started_at <= ended_at`. Bảng `tenant_permissions` gồm `tenant_id UUID`, `permission_code varchar(100)`, `name varchar(150)`, `description text`, `group_code varchar(40)`, `display_order integer`, khóa chính `(tenant_id, permission_code)` và FK tenant `ON DELETE RESTRICT`. Giữ dữ liệu quyền dưới dạng bản sao, không đặt FK từ `tenant_permissions.permission_code` tới danh mục.
3. **Tạo user.** Lấy `tenants.name`, `tenants.email` hiện tại; tra role `ADMIN` theo `code`, dùng `role_id` của role đó và `tenant_id` từ đăng ký. Băm `123456789` bằng Argon2 đang có; không lưu plaintext và không trả `password_hash`. `users.email` unique là lớp bảo vệ cuối: nếu email đã thuộc user khác, trả `409` và không tái sử dụng hoặc chuyển user đó sang tenant mới. Không bổ sung luồng email hay reset. Mật khẩu cố định là yêu cầu giai đoạn này, dù dễ đoán.
4. **Giao dịch và cạnh tranh.** Service xác thực SUPERADMIN và kiểm tra định dạng ngày trước khi gọi repository. Repository dùng interactive transaction, khóa hàng đăng ký `SELECT ... FOR UPDATE` rồi đọc trạng thái. Kích hoạt chỉ chấp nhận `PENDING`; tạo ADMIN, sao chép quyền và cập nhật trạng thái/ngày trong cùng transaction. Khóa đăng ký tuần tự hóa các thao tác cùng ID; mọi lỗi rollback. Gói đang tham chiếu không thể sửa bộ quyền theo luồng hiện có.
5. **Xử lý lỗi.** Lỗi UUID/body/ngày trả `400`; không có đăng ký trả `404`; đã kích hoạt hoặc email đã tồn tại trả `409`. Nếu không tìm thấy role `ADMIN`, coi là lỗi cấu hình server và rollback, không tạo role mới âm thầm. Các lỗi DB khác không được chuyển thành thành công một phần. Không ghi mật khẩu plaintext vào log hoặc response lỗi.
6. **Tích hợp UI.** Hàng `PENDING` mở hai ô `type="date"` và client chuyển ngày đã chọn thành `00:00` theo múi giờ thiết bị rồi gửi ISO 8601. Sau kích hoạt, làm mới danh sách và hiển thị ADMIN cùng `initialPassword` trong dialog tạm, xóa khi đóng. API lỗi giữ form và hiển thị lỗi.

## Rủi ro / Đánh đổi

- [Mật khẩu ban đầu giống nhau và dễ đoán] → Giới hạn route cho SUPERADMIN, chỉ trả plaintext trên response thành công, không cache/ghi log và hiển thị trong dialog tạm. Đổi mật khẩu hoặc onboarding an toàn cần change riêng.
- [Email tenant đã được dùng ở bảng `users`] → Trả `409`, rollback toàn bộ; không tự gộp tài khoản vì `users.email` là unique toàn hệ thống.
- [Hai request kích hoạt cùng ID] → Khóa hàng đăng ký trong transaction và kiểm tra lại `PENDING` sau khi lấy khóa.
- [DB đã có đăng ký `ACTIVE` được tạo thủ công nhưng chưa có ngày] → Kiểm tra dữ liệu trước migration; migration phải dừng để xử lý rõ dữ liệu đó thay vì gán ngày tùy ý.
- [Ảnh chụp quyền không tự đổi khi danh mục hoặc gói thay đổi về sau] → Đây là chủ đích của bảng `tenant_permissions`; luồng cập nhật quyền tenant cần đặc tả riêng.

## Kế hoạch migration

1. Kiểm tra đăng ký `ACTIVE` hiện có; nếu có bản ghi thiếu ngày, quyết định dữ liệu trước khi áp dụng `CHECK`, không tự backfill.
2. Thêm cột thời gian, bảng `tenant_permissions`, FK/khóa chính/check trong một migration; cập nhật Prisma schema và generate client. Áp dụng migration trước khi triển khai API mới.
3. Triển khai backend và frontend, kiểm tra kích hoạt thành công, rollback, request đồng thời và việc UI chỉ hiển thị mật khẩu từ response kích hoạt.
4. Nếu rollback ứng dụng, giữ bảng và cột mới để không làm mất quyền và thời hạn đã kích hoạt; chỉ gỡ schema sau khi có kế hoạch chuyển dữ liệu rõ ràng.
