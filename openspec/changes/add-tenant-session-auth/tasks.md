# Công việc

## 1. Role được cấp rõ ràng và migration

- [x] 1.1 Thêm nơi lưu role `SUPERADMIN`, `ADMIN` và `EDITOR` được cấp rõ ràng vào model người dùng hiện có, cho phép role là null; xác minh schema hợp lệ và tenant ID null không tự gán role `SUPERADMIN`.
- [x] 1.2 Chuẩn bị migration được rà soát và hướng dẫn vận hành để cấp role, giữ nguyên các ràng buộc và RLS hiện có; xác minh không người dùng hiện hữu nào được tự động nâng quyền và ghi lại yêu cầu tạo baseline.

## 2. Session Redis và đăng nhập nhân sự

- [x] 2.1 Cấu hình Redis client và session store hiện có, session secret, cookie, thời hạn không hoạt động 7 ngày được gia hạn và cơ chế đóng kết nối; xác minh thời hạn cookie và TTL Redis đều được gia hạn với session hiện có, và lỗi Redis không xác thực request.
- [x] 2.2 Triển khai đăng nhập nhân sự bằng email và mật khẩu với mật khẩu đã băm hiện có và Argon2, tạo lại session ID khi đăng nhập thành công; xác minh kết quả với tài khoản hợp lệ, thông tin không hợp lệ và tài khoản không hoạt động.
- [x] 2.3 Triển khai xem danh tính của session hiện tại từ dữ liệu tài khoản hiện tại, gồm role được lưu rõ ràng và tenant liên kết, cùng chức năng đăng xuất; xác minh thông tin role và tenant được trả đúng, đăng xuất xóa session trong Redis, xóa cookie và ngăn dùng lại session ID đó.
- [x] 2.4 Viết tài liệu về cấu hình Redis và session, cookie và proxy, giới hạn triển khai và thời hạn không hoạt động; xác minh cấu hình mẫu không chứa secret thực.
- [ ] 2.5 Lưu `userId`, `tenantId`, role và `permissions` trong session Redis khi đăng nhập; ánh xạ từng mã quyền trong danh mục thành boolean theo quyền được cấp, kể cả trường hợp tenant hoặc role null. Khi lấy danh tính hiện tại, đồng bộ tenant, role và permissions từ PostgreSQL nếu thay đổi. Kiểm thử nội dung session, các giá trị true/false và việc đồng bộ; giữ nguyên guard kiểm tra quyền từ PostgreSQL và hành vi xử lý tài khoản không hoạt động, lỗi Redis.

## 3. Tích hợp

- [ ] 3.1 Kiểm tra kết hợp đăng nhập, gia hạn session, danh tính hiện tại với role và tenant được lưu, và đăng xuất trên ứng dụng và Redis đã cấu hình; xác nhận hành vi hiện có của ứng dụng vẫn được giữ nguyên.
- [x] 3.2 Chạy build của dự án và các bước kiểm tra hiện có liên quan, xử lý vấn đề phát sinh từ change này và ghi lại mọi phần xác minh phụ thuộc môi trường chưa thể hoàn thành.

  Ghi chú: Kiểm tra session đã dùng Redis thật và Prisma giả lập; e2e route hiện có đã kết nối PostgreSQL. Chưa kiểm tra đăng nhập trọn luồng với PostgreSQL thật vì cơ sở dữ liệu cấu hình chưa có cột `users.role` và migration chưa được áp dụng.
