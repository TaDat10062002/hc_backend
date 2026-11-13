# Công việc

## 1. Danh mục dữ liệu

- [x] 1.1 Thêm model Prisma `system_permissions` với các trường đã chốt; chạy `prisma validate` và xác nhận model không có khóa ngoại.
- [x] 1.2 Thêm migration chỉ tạo bảng mới và seed cố định đúng 36 quyền trong đặc tả; kiểm tra mã, nhóm, nhãn, mô tả ngắn, thứ tự duy nhất và không có quyền quản trị nền tảng. Không thêm logic xóa/khôi phục.
- [ ] 1.3 Kiểm tra migration trên database kiểm thử: xác nhận `system_permissions` có đúng 36 dòng, mã duy nhất và thứ tự dự kiến.

## 2. Phạm vi truy cập hiện tại

- [x] 2.1 Gỡ authorization cũ và không gắn kiểm tra vai trò/quyền vào GET; xác nhận build và các API tài khoản vẫn kiểm tra session trong dịch vụ auth khi cần.

## 3. API đọc danh mục

- [x] 3.1 Thêm module và duy nhất GET `/api/v1/system-permissions`, trả mảng phẳng đủ trường, đúng thứ tự và response chung; kiểm thử đủ 36 quyền, không phân trang và không có route ghi.
- [x] 3.2 Cập nhật tài liệu API về endpoint, nhóm checkbox và cấu trúc `category → section → article`; xác nhận tài liệu ghi rõ 36 mã chỉ được lưu và trả về, chưa có hành vi chức năng hoặc áp dụng quyền tương ứng.

## 4. Kiểm tra tích hợp

- [x] 4.1 Chạy các kiểm tra liên quan và build; xác nhận GET chỉ đọc `system_permissions` và không có logic thực thi riêng cho 36 mã mới.
