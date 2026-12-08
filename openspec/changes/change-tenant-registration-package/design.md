# Thiết kế

## Bối cảnh

Xem `proposal.md` và đặc tả. `tenant_registrations` có một đăng ký cho mỗi tenant, tham chiếu gói qua `package_id`; mã gói được chuẩn hóa chữ hoa và là duy nhất. Quyền tenant là bản sao theo tenant. API sửa hiện tại chỉ cho `PENDING`; kích hoạt khóa hàng đăng ký rồi tạo ADMIN và quyền trong giao dịch. Migration của change kích hoạt còn một tác vụ chưa hoàn tất.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đổi gói sau kích hoạt với kiểm tra và cập nhật quyền nhất quán, sử dụng xác thực SUPERADMIN hiện có.

**Ngoài phạm vi:** Thanh toán, cấp lại ADMIN, thay đổi cách kích hoạt, sửa gói `PENDING` và thay đổi cách các luồng user thực thi giới hạn; tự gỡ `EXCEEDED` khi xóa bớt user.

## Quyết định

1. **Hợp đồng:** `POST /api/v1/tenant-registrations/:id/upgrade` bắt buộc nhận body `{ started_at, ended_at }` là ISO 8601 có múi giờ và ngày bắt đầu không sau ngày kết thúc; thiếu/sai ngày trả `400`. `POST /api/v1/tenant-registrations/:id/downgrade` giữ hợp đồng không body. ID UUID; thành công trả mapper hiện có (`startedAt`, `endedAt`), UUID sai trả `400`, thiếu đăng ký/gói đích trả `404`, sai điều kiện trả `409`. Giữ xác thực SUPERADMIN và hợp đồng sửa `PENDING`.
2. **Giao dịch:** Khóa hàng đăng ký bằng `SELECT ... FOR UPDATE`, đọc lại trạng thái và mã gói sau khóa. Tra gói đích bằng mã duy nhất `HC_PRO` hoặc `HC_FREE`; Khóa thêm hàng tenant, đếm user `ACTIVE` và `INACTIVE` (không tính `DELETED`) và so sánh với `max_users` của gói đích theo quyết định 5. Đọc quyền qua `package_permissions` và `system_permissions`; xóa quyền cũ trong `tenant_permissions`, ghi bản sao quyền đích và cập nhật `package_id`, `updated_at` trong cùng transaction. Nếu bất kỳ bước nào lỗi, rollback. Hai request tuần tự hóa trên cùng hàng; request sau kiểm tra trạng thái mới. Không dùng API sửa thông thường vì API đó dành cho `PENDING`.
3. **Thời hạn và dữ liệu:** Nâng Pro lưu hai ngày từ body. Hạ Free đặt `started_at` bằng thời điểm server xử lý, `ended_at = NULL`. Cập nhật thời hạn trong cùng transaction với gói và quyền; không thay trạng thái đăng ký hay user, không gọi lại kích hoạt. Quyền tenant được thay hoàn toàn, kể cả khi tập quyền đích rỗng. Gói đích thiếu thì từ chối, không tự tạo.
4. **Frontend và database:** Modal nâng gói bắt buộc chọn đủ hai ngày; modal hạ gói giữ nguyên UI. Migration `20261119020000_allow_open_ended_free_period` cho phép có ngày bắt đầu và ngày kết thúc null; không sửa dữ liệu hiện có. Áp dụng migration trước khi triển khai.
5. **Cờ `EXCEEDED`:** Thêm giá trị `EXCEEDED` vào enum `tenant_status` bằng migration. Hạ gói vượt giới hạn chuyển tenant `ACTIVE` thành `EXCEEDED`; nâng gói đủ chỗ chuyển `EXCEEDED` về `ACTIVE`; `INACTIVE` và `DELETED` giữ nguyên. Cập nhật trong cùng transaction, sau đó làm mới cache tenant để API tenant không trả trạng thái cũ. Phương án từ chối hạ gói với `409` bị thay thế theo yêu cầu mới.

## Rủi ro / Đánh đổi

- [Quyền tùy chỉnh hiện có bị thay] → Đây là hành vi đã xác nhận: quyền sau chuyển khớp gói đích.
- [Các change kích hoạt và chuyển gói cùng tác động đăng ký] → Dùng chung khóa hàng, giữ nguyên mã kích hoạt; kiểm thử cạnh tranh và hồi quy.
- [Gói đích chưa tồn tại] → Trả lỗi rõ ràng, không đổi dữ liệu; vận hành cần tạo mã `HC_FREE` và `HC_PRO` trước.
- [Tenant `EXCEEDED` bị chặn thêm hoặc khôi phục user] → Do kiểm tra hiện có yêu cầu tenant `ACTIVE`; đây là hệ quả được chấp nhận.
- [Xóa bớt user không tự gỡ `EXCEEDED`] → Không đổi tay về `ACTIVE` được (chặn ở change `add-tenant-user-management`); phải nâng gói.
- [Tenant `INACTIVE` đang vượt giới hạn được bật lại mà không bị đánh dấu] → Chấp nhận; giới hạn khi thêm user vẫn được kiểm tra.
- [User được thêm hoặc khôi phục đồng thời với chuyển gói] → Khóa hàng tenant, cùng khóa mà các thao tác user đang dùng; giữ thứ tự khóa thống nhất để tránh deadlock.

## Triển khai

1. Hoàn tất và áp dụng migration của `activate-tenant-registration` trước; kiểm tra gói `HC_FREE` và `HC_PRO` tồn tại.
2. Áp dụng migration thêm `EXCEEDED` trước khi chạy mã mới.
3. Triển khai backend, kiểm thử điều kiện, cờ `EXCEEDED`, quyền, rollback, cạnh tranh và hồi quy kích hoạt.
4. Khi rollback ứng dụng, đưa các tenant `EXCEEDED` về trạng thái mã cũ hiểu được, giữ nguyên dữ liệu đã chuyển; không tự đảo gói hoặc quyền vì có thể làm mất thay đổi sau đó.
