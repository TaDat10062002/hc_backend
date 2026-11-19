# Công việc

## 1. Điều kiện tiên quyết

- [ ] 1.1 Hoàn tất và áp dụng migration của `activate-tenant-registration` trên database thử nghiệm; kiểm tra bảng quyền tenant và thời hạn đăng ký tồn tại.
- [x] 1.2 Kiểm tra dữ liệu gói có mã `HC_FREE` và `HC_PRO`; xác nhận API báo `404` khi gói đích thiếu thay vì tự tạo.

## 2. Backend chuyển gói

- [x] 2.1 Thêm hai endpoint nâng/hạ, validate UUID, xác thực SUPERADMIN và Swagger; kiểm tra các trường hợp `400`, `401`, `403`, `404`, `409` và response thành công.
- [x] 2.2 Thực hiện giao dịch khóa đăng ký, kiểm tra `ACTIVE` và mã gói nguồn, đổi gói và thay quyền trong `tenant_permissions` bằng tập gói đích; kiểm tra nâng, hạ, gói rỗng quyền, rollback và request đồng thời.
- [x] 2.4 Khi hạ gói, đếm user `ACTIVE` và `INACTIVE` của tenant, không tính `DELETED`; từ chối với `409` và yêu cầu xóa bớt user nếu vượt `HC_FREE.max_users`. Kiểm thử số lượng dưới, bằng, vượt giới hạn và giữ nguyên gói, quyền khi bị từ chối; kiểm tra cạnh tranh với các luồng user khi chúng được triển khai.
- [x] 2.3 Kiểm tra hồi quy: thao tác chuyển không đổi thời hạn, trạng thái hay ADMIN; kích hoạt và sửa đăng ký `PENDING` giữ nguyên hành vi; chạy test và build backend.

## 4. Hủy đăng ký

- [x] 4.1 Thêm schema và migration cho `cancelled_at` nullable và trạng thái `CANCELLED` nếu chưa có; áp dụng và kiểm tra dữ liệu hiện có.
- [x] 4.2 Thêm `POST /api/v1/tenant-registrations/:id/cancel`, validate UUID, xác thực SUPERADMIN, cập nhật mapper và Swagger; khóa hàng để phối hợp với chuyển gói, chỉ đổi trạng thái và thời điểm hủy; hủy lặp lại giữ thời điểm ban đầu.
- [x] 4.3 Kiểm thử hủy thành công, hủy lặp lại, `400`, `401`, `403`, `404`, dữ liệu được giữ nguyên và cạnh tranh với chuyển gói; chạy test và build backend.
