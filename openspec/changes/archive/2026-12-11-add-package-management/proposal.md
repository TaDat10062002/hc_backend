# Đề xuất

## Lý do

Backend chưa có nơi lưu gói và bộ quyền mà SUPERADMIN chọn từ danh mục quyền hiện có. Cần quản lý vòng đời gói và lưu giới hạn người dùng làm cơ sở cho việc kiểm soát tenant sử dụng gói.

## Thay đổi

- Tạo bảng gói và bảng liên kết nhiều-nhiều với danh mục `system_permissions`; lưu giới hạn người dùng của gói.
- Cung cấp API cho SUPERADMIN tạo, xem danh sách, xem chi tiết, cập nhật toàn bộ nội dung và bộ quyền của gói INACTIVE không có tenant sử dụng, đổi trạng thái và xóa cứng gói INACTIVE không có tenant sử dụng.
- Danh sách có phân trang, lọc trạng thái và tìm theo mã. Xóa gói xóa cascade các liên kết quyền.
- Ghi nhận giới hạn FREE 5, PRO 15, ULTRA 25; số người dùng tính cả ACTIVE và INACTIVE, không tính DELETED khi chức năng tenant sử dụng gói được xây dựng.
- SUPERADMIN tự chọn các quyền từ danh mục khi tạo từng gói; không seed bộ quyền theo gói. `maxUsers` chỉ là thông số cấu hình; chưa triển khai tạo user, đếm hay chặn tạo người dùng.
- Thêm quan hệ tùy chọn từ tenant đến gói để bảo vệ việc xóa; chưa triển khai API đăng ký, gán hoặc đổi gói, thanh toán hoặc giao diện trong change này.
- Bổ sung mã lỗi nghiệp vụ ổn định ở trường `code` cấp cao nhất của response lỗi package, theo mẫu `src/modules/auth/errors/auth-errors.ts` và `src/modules/auth/docs/ERROR_CODES.md`, để FE ánh xạ thông báo thân thiện ở đợt sau. Phần bổ sung này chỉ thực hiện trên BE.
- Giữ nguyên logic nghiệp vụ core của module `src/modules/platform/packages/`: chỉ bổ sung `code` vào các nhánh lỗi hiện có, không đổi điều kiện, thứ tự kiểm tra, HTTP status, message, transaction, cache hoặc hành vi xóa đơn/xóa hàng loạt.

## Năng lực

### Năng lực mới

- `package-management`: quản lý gói, bộ quyền, giới hạn người dùng và trạng thái bởi SUPERADMIN; nội dung và bộ quyền chỉ được sửa khi gói INACTIVE và chưa có tenant sử dụng.

### Năng lực thay đổi

Không có.

## Tác động

- Prisma/PostgreSQL: thêm bảng, ràng buộc, migration, quan hệ đến danh mục quyền và khóa ngoại tùy chọn từ tenant đến gói.
- Backend NestJS: thêm module và các API `/api/v1/packages`; sử dụng session và định dạng response hiện có.
- Phần bổ sung mã lỗi: định nghĩa tập mã và helper trong thư mục `errors/` của module package; bổ sung tài liệu `docs/ERROR_CODES.md`, Swagger và kiểm thử hợp đồng response. Tái sử dụng bộ xử lý lỗi chung đã hỗ trợ `code`; không thêm dependency, migration hoặc chỉnh sửa FE.
- Không thay đổi API danh mục quyền hoặc kích hoạt cơ chế thực thi quyền.
