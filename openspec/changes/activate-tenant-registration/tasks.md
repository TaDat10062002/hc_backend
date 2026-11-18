# Công việc

## 1. Lược đồ và migration

- [x] 1.1 Kiểm tra dữ liệu đăng ký `ACTIVE` hiện có trước migration; xác nhận không có hàng thiếu thời hạn hoặc ghi nhận dữ liệu cần xử lý trước khi áp dụng ràng buộc.
- [ ] 1.2 Cập nhật Prisma schema và migration: hai cột thời gian nullable, `CHECK` cho PENDING/ACTIVE và thứ tự ngày, bảng `tenant_permissions` với khóa chính `(tenant_id, permission_code)` và FK tenant; kiểm tra bằng Prisma validate và chạy migration trên database thử nghiệm.
- [x] 1.3 Generate Prisma client; kiểm tra model mới và các truy vấn Prisma biên dịch được bằng lệnh build backend.

## 2. Kích hoạt tại backend

- [x] 2.1 Thêm DTO và endpoint `POST /tenant-registrations/:id/active`, xác thực SUPERADMIN, validate UUID/ISO 8601 có múi giờ và thứ tự ngày; kiểm tra test API cho `400`, `401`, `403` và Swagger.
- [x] 2.2 Thêm giao dịch repository: khóa đăng ký, chỉ xử lý `PENDING`, lấy tenant/role `ADMIN`/quyền gói, tạo user với mật khẩu `123456789` băm Argon2, sao chép quyền và cập nhật đăng ký; kiểm tra test cho thành công, gói rỗng quyền, rollback, kích hoạt lặp và đồng thời.
- [x] 2.3 Ánh xạ lỗi `404`/`409`, trả `registration`, `admin`, `permissions` cùng `initialPassword` chỉ ở response thành công; kiểm tra test response không lộ `password_hash`, response lỗi không lộ mật khẩu và header `Cache-Control: no-store`.
- [x] 2.4 Bổ sung `startedAt`, `endedAt` nullable vào mapper và Swagger của API đọc đăng ký; kiểm tra test danh sách/chi tiết cho trạng thái `PENDING` và `ACTIVE`, không trả `initialPassword` qua API đọc.

## 3. Trang quản lý đăng ký

- [x] 3.1 Cập nhật type và service của feature `tenant-registrations` cho thời hạn và response kích hoạt; kiểm tra TypeScript build frontend và request gửi đúng ID, `startedAt`, `endedAt`.
- [x] 3.2 Thêm nút Kích hoạt cho đăng ký `PENDING` và dialog chỉ chọn hai ngày, mặc định giờ phút `00:00` theo múi giờ thiết bị; kiểm tra form chặn thứ tự sai, hiển thị lỗi API, giữ dữ liệu nhập khi lỗi và không đổi thao tác CRUD hiện hữu.
- [x] 3.3 Sau thành công, làm mới danh sách và hiển thị dialog kết quả với đăng ký, quyền, tài khoản ADMIN và mật khẩu ban đầu; kiểm tra UI hiển thị đủ dữ liệu, xóa mật khẩu khỏi state khi đóng và không lưu vào storage/URL.

