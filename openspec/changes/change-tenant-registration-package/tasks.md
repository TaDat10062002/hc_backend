# Công việc

## 1. Điều kiện tiên quyết

- [x] 1.1 Hoàn tất và áp dụng migration của `activate-tenant-registration` trên database thử nghiệm; kiểm tra bảng quyền tenant và thời hạn đăng ký tồn tại.
- [x] 1.2 Kiểm tra dữ liệu gói có mã `HC_FREE` và `HC_PRO`; xác nhận API báo `404` khi gói đích thiếu thay vì tự tạo.

## 2. Backend chuyển gói

- [x] 2.1 Thêm hai endpoint nâng/hạ, validate UUID, xác thực SUPERADMIN và Swagger; kiểm tra các trường hợp `400`, `401`, `403`, `404`, `409` và response thành công.
- [x] 2.2 Thực hiện giao dịch khóa đăng ký, kiểm tra `ACTIVE` và mã gói nguồn, đổi gói và thay quyền trong `tenant_permissions` bằng tập gói đích; kiểm tra nâng, hạ, gói rỗng quyền, rollback và request đồng thời.
- [x] 2.4 Thay việc từ chối `409` khi hạ gói bằng đổi tenant `ACTIVE` thành `EXCEEDED` nếu số user `ACTIVE` và `INACTIVE` lớn hơn `HC_FREE.max_users`, trong cùng transaction có khóa tenant; bỏ mã lỗi và Swagger không còn dùng. Kiểm thử số lượng dưới, bằng, vượt giới hạn, tenant `INACTIVE`/`DELETED` và rollback.
- [x] 2.3 Kiểm tra hồi quy: thao tác chuyển giữ trạng thái và ADMIN; nâng gói lưu thời hạn đã chọn, hạ gói đặt ngày bắt đầu hiện tại và kết thúc null; kích hoạt và sửa đăng ký `PENDING` giữ nguyên hành vi; chạy test và build backend.

## 3. Trạng thái `EXCEEDED`

- [x] 3.1 Thêm migration và Prisma schema cho `tenant_status.EXCEEDED`, sinh lại client; kiểm tra migration trên database thử nghiệm.
- [x] 3.2 Cho phép lọc và trả `EXCEEDED` ở API tenant (DTO, Swagger), làm mới cache tenant sau khi chuyển gói; kiểm tra API không trả trạng thái cũ.
- [x] 3.3 Khi nâng gói, đưa `EXCEEDED` về `ACTIVE` nếu số user không vượt `HC_PRO.max_users`; kiểm thử cả hai trường hợp.
- [ ] 3.4 Kiểm tra hồi quy: tenant `EXCEEDED` không thêm hay khôi phục được user, vẫn xóa được user và SUPERADMIN đổi được trạng thái (trừ `EXCEEDED` sang `ACTIVE`); kiểm tra cạnh tranh với thao tác user; chạy test và build backend.

## 4. Frontend

- [x] 4.1 Hiển thị và lọc trạng thái tenant `EXCEEDED`, bỏ mã lỗi giới hạn user khi hạ gói không còn dùng, không đổi logic API và state; chạy build frontend.
