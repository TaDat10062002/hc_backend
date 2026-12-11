# Đề xuất

## Lý do

Prisma, Redis và mã gửi email hiện nằm ở các vị trí khác nhau, khiến trách nhiệm hạ tầng phân tán giữa các module. Cần tập trung các thành phần này để việc tìm kiếm và bảo trì dễ dàng hơn.

## Những thay đổi

- Tổ chức các thành phần database/Prisma, Redis và email dưới `src/infrastructure/`.
- Chuyển phần gửi email dùng Nodemailer khỏi service nghiệp vụ khôi phục mật khẩu vào một service hạ tầng; giữ nguyên nội dung và hành vi hiện tại.
- Cập nhật module, import và kiểm thử bị ảnh hưởng; giữ schema, migrations và cấu hình Prisma CLI hiện có.
- Giữ nguyên API, cấu hình môi trường, vòng đời kết nối và logic nghiệp vụ; không thêm dependency.

## Năng lực

### Năng lực mới

Không có.

### Năng lực thay đổi

Không có thay đổi yêu cầu hay hành vi bên ngoài; đây là thay đổi tổ chức nội bộ nên không tạo delta spec.

## Ảnh hưởng

Ảnh hưởng đến các module Prisma, Redis, auth, guard và kiểm thử liên quan trong backend. Không thay đổi schema database, API hay hợp đồng cấu hình triển khai.
