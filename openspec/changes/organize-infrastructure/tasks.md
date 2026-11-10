# Công việc

## 1. Database và Redis

- [x] 1.1 Di chuyển Prisma module, service và test vào `src/infrastructure/database/prisma/`; cập nhật import tới generated client, các module, guard, repository và test; chạy các test Prisma và xác nhận vòng đời kết nối không đổi.
- [x] 1.2 Di chuyển Redis module và service vào `src/infrastructure/redis/`; cập nhật import của auth và test; chạy các test auth/session liên quan để xác nhận wiring và hành vi hiện tại.

## 2. Email

- [x] 2.1 Tạo email module/service dùng Nodemailer hiện có và kết nối vào auth; chuyển thao tác gửi thư sang service mới, giữ nội dung, cấu hình Gmail và cách xử lý lỗi; chạy test khôi phục mật khẩu.
- [x] 2.2 Đảm bảo test khôi phục mật khẩu xác nhận kiểm tra cấu hình trước rate limit, gửi thành công và xóa token khi gửi thất bại; chạy các test liên quan.

## 3. Kiểm tra tích hợp

- [x] 3.1 Chạy build, lint và bộ test backend; xác nhận không còn import tới đường dẫn Prisma/Redis cũ và ghi rõ mọi test tích hợp bị bỏ qua do thiếu dịch vụ cấu hình. (4 test tích hợp Redis bị bỏ qua vì chưa có `TEST_REDIS_URL`.)
- [x] 3.2 Xác nhận schema, migrations, cấu hình Prisma CLI, biến môi trường và hành vi API không bị thay đổi ngoài phạm vi; rà soát diff.
