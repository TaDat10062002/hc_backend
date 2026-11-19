# Thiết kế

## Bối cảnh

Xem `proposal.md` và đặc tả. `tenant_registrations` có một đăng ký cho mỗi tenant, tham chiếu gói qua `package_id`; mã gói được chuẩn hóa chữ hoa và là duy nhất. Quyền tenant là bản sao theo tenant. API sửa hiện tại chỉ cho `PENDING`; kích hoạt khóa hàng đăng ký rồi tạo ADMIN và quyền trong giao dịch. Migration của change kích hoạt còn một tác vụ chưa hoàn tất.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đổi gói sau kích hoạt với kiểm tra và cập nhật quyền nhất quán, sử dụng xác thực SUPERADMIN hiện có.

**Ngoài phạm vi:** Thanh toán, cấp lại ADMIN, thay đổi cách kích hoạt, sửa gói `PENDING` và thực thi giới hạn user trong các luồng khác ngoài hạ gói.

## Quyết định

1. **Hợp đồng:** `POST /api/v1/tenant-registrations/:id/upgrade` bắt buộc nhận body `{ started_at, ended_at }` là ISO 8601 có múi giờ và ngày bắt đầu không sau ngày kết thúc; thiếu/sai ngày trả `400`. `POST /api/v1/tenant-registrations/:id/downgrade` giữ hợp đồng không body. ID UUID; thành công trả mapper hiện có (`startedAt`, `endedAt`), UUID sai trả `400`, thiếu đăng ký/gói đích trả `404`, sai điều kiện trả `409`. Giữ xác thực SUPERADMIN và hợp đồng sửa `PENDING`.
2. **Giao dịch:** Khóa hàng đăng ký bằng `SELECT ... FOR UPDATE`, đọc lại trạng thái và mã gói sau khóa. Tra gói đích bằng mã duy nhất `HC_PRO` hoặc `HC_FREE`; khi hạ gói, đếm user `ACTIVE` và `INACTIVE` của tenant và so sánh với `max_users` của `HC_FREE`, không tính `DELETED`. Nếu vượt giới hạn, trả `409` yêu cầu xóa bớt user và không đổi dữ liệu. Đọc quyền qua `package_permissions` và `system_permissions`; xóa quyền cũ trong `tenant_permissions`, ghi bản sao quyền đích và cập nhật `package_id`, `updated_at` trong cùng transaction. Nếu bất kỳ bước nào lỗi, rollback. Hai request tuần tự hóa trên cùng hàng; request sau kiểm tra trạng thái mới. Không dùng API sửa thông thường vì API đó dành cho `PENDING`.
3. **Thời hạn và dữ liệu:** Nâng Pro lưu hai ngày từ body. Hạ Free đặt `started_at` bằng thời điểm server xử lý, `ended_at = NULL`. Cập nhật thời hạn trong cùng transaction với gói và quyền; không thay `status` hay user, không gọi lại kích hoạt. Quyền tenant được thay hoàn toàn, kể cả khi tập quyền đích rỗng. Gói đích thiếu thì từ chối, không tự tạo.
4. **Frontend và database:** Modal nâng gói bắt buộc chọn đủ hai ngày; modal hạ gói giữ nguyên UI. Migration `20261119020000_allow_open_ended_free_period` cho phép có ngày bắt đầu và ngày kết thúc null; không sửa dữ liệu hiện có. Áp dụng migration trước khi triển khai.

## Rủi ro / Đánh đổi

- [Quyền tùy chỉnh hiện có bị thay] → Đây là hành vi đã xác nhận: quyền sau chuyển khớp gói đích.
- [Các change kích hoạt và chuyển gói cùng tác động đăng ký] → Dùng chung khóa hàng, giữ nguyên mã kích hoạt; kiểm thử cạnh tranh và hồi quy.
- [Gói đích chưa tồn tại] → Trả lỗi rõ ràng, không đổi dữ liệu; vận hành cần tạo mã `HC_FREE` và `HC_PRO` trước.
- [Gói HC_FREE có giới hạn user thấp hơn số user hiện tại] → Từ chối hạ gói và yêu cầu xóa bớt user; không tự thay đổi user.
- [User được thêm hoặc thay đổi trạng thái đồng thời với hạ gói] → Khi module user được bổ sung, các thao tác làm tăng số user được tính phải phối hợp khóa hoặc cơ chế đồng bộ tương đương với hạ gói để không vượt giới hạn do cạnh tranh.

## Triển khai

1. Hoàn tất và áp dụng migration của `activate-tenant-registration` trước; kiểm tra gói `HC_FREE` và `HC_PRO` tồn tại.
2. Triển khai backend, kiểm thử điều kiện, giới hạn user, quyền, rollback, cạnh tranh và hồi quy kích hoạt.
3. Khi rollback ứng dụng, giữ nguyên dữ liệu đã chuyển; không tự đảo gói hoặc quyền vì có thể làm mất thay đổi sau đó.
