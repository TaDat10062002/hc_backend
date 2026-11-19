# Thiết kế

## Bối cảnh

Xem `proposal.md` và đặc tả. `tenant_registrations` có một đăng ký cho mỗi tenant, tham chiếu gói qua `package_id`; mã gói được chuẩn hóa chữ hoa và là duy nhất. Quyền tenant là bản sao theo tenant. API sửa hiện tại chỉ cho `PENDING`; kích hoạt khóa hàng đăng ký rồi tạo ADMIN và quyền trong giao dịch. Migration của change kích hoạt còn một tác vụ chưa hoàn tất.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đổi gói sau kích hoạt với kiểm tra và cập nhật quyền nhất quán, bổ sung API hủy đăng ký, sử dụng xác thực SUPERADMIN hiện có.

**Ngoài phạm vi:** Thanh toán, điều chỉnh thời hạn, cấp lại ADMIN, thay đổi cách kích hoạt, sửa gói `PENDING` và thực thi giới hạn user trong các luồng khác ngoài hạ gói.

## Quyết định

1. **Hợp đồng:** Thêm `POST /api/v1/tenant-registrations/:id/upgrade` và `POST /api/v1/tenant-registrations/:id/downgrade`, không nhận body; ID UUID. Route riêng diễn đạt chiều chuyển và không thay đổi hợp đồng sửa `PENDING`. Thành công trả thông tin đăng ký theo mapper hiện có; UUID sai trả `400`, đăng ký hoặc gói đích thiếu trả `404`, sai điều kiện trả `409`. Dùng xác thực SUPERADMIN hiện có.
2. **Giao dịch:** Khóa hàng đăng ký bằng `SELECT ... FOR UPDATE`, đọc lại trạng thái và mã gói sau khóa. Tra gói đích bằng mã duy nhất `HC_PRO` hoặc `HC_FREE`; khi hạ gói, đếm user `ACTIVE` và `INACTIVE` của tenant và so sánh với `max_users` của `HC_FREE`, không tính `DELETED`. Nếu vượt giới hạn, trả `409` yêu cầu xóa bớt user và không đổi dữ liệu. Đọc quyền qua `package_permissions` và `system_permissions`; xóa quyền cũ trong `tenant_permissions`, ghi bản sao quyền đích và cập nhật `package_id`, `updated_at` trong cùng transaction. Nếu bất kỳ bước nào lỗi, rollback. Hai request tuần tự hóa trên cùng hàng; request sau kiểm tra trạng thái mới. Không dùng API sửa thông thường vì API đó dành cho `PENDING`.
3. **Giữ nguyên dữ liệu:** Không thay `status`, `started_at`, `ended_at` hay user; không gọi lại kích hoạt. Quyền tenant được thay hoàn toàn, kể cả khi tập quyền đích rỗng. Chuyển gói không tự kiểm tra trạng thái của gói đích; nếu không tìm thấy mã đích thì từ chối, không tự tạo gói.
4. **UI:** Trên danh sách đăng ký, chỉ hiện nâng cho `ACTIVE/HC_FREE`, hạ cho `ACTIVE/HC_PRO`. Gửi yêu cầu tương ứng, làm mới danh sách sau thành công và hiển thị lỗi từ server; server vẫn là nơi kiểm tra quyết định khi dữ liệu UI cũ.
5. **Hủy đăng ký:** Thêm `POST /api/v1/tenant-registrations/:id/cancel` không nhận body, dùng xác thực SUPERADMIN và validate UUID như các endpoint chuyển gói. UUID sai trả `400`, thiếu đăng ký trả `404`. Khóa hàng đăng ký trong transaction để tuần tự hóa với chuyển gói; đặt `status` thành `CANCELLED` và `cancelled_at` thành thời điểm hủy, giữ nguyên gói, quyền, user và thời hạn. Hủy lại trả thành công và giữ nguyên thời điểm hủy đầu tiên. Không bổ sung UI hủy trong change này.
6. **Database:** Thêm migration cho cột `cancelled_at` nullable trên `tenant_registrations` và bổ sung giá trị trạng thái `CANCELLED` nếu schema chưa hỗ trợ. Các bản ghi hiện có giữ `cancelled_at` là null; cập nhật schema và mapper cần thiết để thể hiện dữ liệu này.

## Rủi ro / Đánh đổi

- [Quyền tùy chỉnh hiện có bị thay] → Đây là hành vi đã xác nhận: quyền sau chuyển khớp gói đích.
- [Các change kích hoạt và chuyển gói cùng tác động đăng ký] → Dùng chung khóa hàng, giữ nguyên mã kích hoạt; kiểm thử cạnh tranh và hồi quy.
- [Gói đích chưa tồn tại] → Trả lỗi rõ ràng, không đổi dữ liệu; vận hành cần tạo mã `HC_FREE` và `HC_PRO` trước.
- [Gói HC_FREE có giới hạn user thấp hơn số user hiện tại] → Từ chối hạ gói và yêu cầu xóa bớt user; không tự thay đổi user.
- [User được thêm hoặc thay đổi trạng thái đồng thời với hạ gói] → Khi module user được bổ sung, các thao tác làm tăng số user được tính phải phối hợp khóa hoặc cơ chế đồng bộ tương đương với hạ gói để không vượt giới hạn do cạnh tranh.

## Triển khai

1. Hoàn tất và áp dụng migration của `activate-tenant-registration` trước; kiểm tra gói `HC_FREE` và `HC_PRO` tồn tại.
2. Áp dụng migration hủy đăng ký, triển khai backend và UI, kiểm thử điều kiện, giới hạn user, quyền, hủy, rollback, cạnh tranh và hồi quy kích hoạt.
3. Khi rollback ứng dụng, giữ nguyên dữ liệu đã chuyển; không tự đảo gói hoặc quyền vì có thể làm mất thay đổi sau đó.
