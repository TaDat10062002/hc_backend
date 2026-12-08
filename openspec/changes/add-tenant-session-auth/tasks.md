# Công việc

## 1. Role được cấp rõ ràng và migration

- [x] 1.1 Thêm nơi lưu role `SUPERADMIN`, `ADMIN` và `EDITOR` được cấp rõ ràng vào model người dùng hiện có, cho phép role là null; xác minh schema hợp lệ và tenant ID null không tự gán role `SUPERADMIN`.
- [x] 1.2 Chuẩn bị migration được rà soát và hướng dẫn vận hành để cấp role, giữ nguyên các ràng buộc và RLS hiện có; xác minh không người dùng hiện hữu nào được tự động nâng quyền và ghi lại yêu cầu tạo baseline.

## 2. Session Redis và đăng nhập nhân sự

- [x] 2.1 Cấu hình Redis client và session store hiện có, session secret, cookie, thời hạn không hoạt động 7 ngày được gia hạn và cơ chế đóng kết nối; xác minh thời hạn cookie và TTL Redis đều được gia hạn với session hiện có, và lỗi Redis không xác thực request.
- [x] 2.2 Triển khai đăng nhập nhân sự bằng email và mật khẩu với mật khẩu đã băm hiện có và Argon2, tạo lại session ID khi đăng nhập thành công; xác minh kết quả với tài khoản hợp lệ, thông tin không hợp lệ và tài khoản không hoạt động.
- [x] 2.3 Triển khai xem danh tính của session hiện tại từ dữ liệu tài khoản hiện tại, gồm role được lưu rõ ràng và tenant liên kết, cùng chức năng đăng xuất; xác minh thông tin role và tenant được trả đúng, đăng xuất xóa session trong Redis, xóa cookie và ngăn dùng lại session ID đó.
- [x] 2.4 Viết tài liệu về cấu hình Redis và session, cookie và proxy, giới hạn triển khai và thời hạn không hoạt động; xác minh cấu hình mẫu không chứa secret thực.
- [x] 2.5 Lưu `userId`, `tenantId`, role và `permissions` trong session Redis khi đăng nhập; ánh xạ từng mã quyền trong danh mục thành boolean theo quyền được cấp, kể cả trường hợp tenant hoặc role null. Khi lấy danh tính, đồng bộ session từ cache Redis 60 giây hoặc từ PostgreSQL khi cache thiếu; guard của `/me` dùng cùng cache, còn các route kiểm tra quyền khác vẫn đọc PostgreSQL. Kiểm thử nội dung session, các giá trị true/false và hành vi cache.

## 3. Tích hợp

- [ ] 3.1 Kiểm tra kết hợp đăng nhập, gia hạn session, danh tính hiện tại với role và tenant được lưu, và đăng xuất trên ứng dụng và Redis đã cấu hình; xác nhận hành vi hiện có của ứng dụng vẫn được giữ nguyên.
- [x] 3.2 Chạy build của dự án và các bước kiểm tra hiện có liên quan, xử lý vấn đề phát sinh từ change này và ghi lại mọi phần xác minh phụ thuộc môi trường chưa thể hoàn thành.

  Ghi chú: Kiểm tra session đã dùng Redis thật và Prisma giả lập; e2e route hiện có đã kết nối PostgreSQL. Chưa kiểm tra đăng nhập trọn luồng với PostgreSQL thật vì cơ sở dữ liệu cấu hình chưa có cột `users.role` và migration chưa được áp dụng.

## 4. Hồ sơ và mật khẩu

- [x] 4.1 Thêm `avatar_url` cho phép null vào người dùng và migration được rà soát, giữ nguyên các ràng buộc và RLS hiện có; xác minh dữ liệu hiện hữu có avatar null.
- [x] 4.2 Triển khai API cập nhật tên và URL avatar hoặc xóa avatar về null cho chính người dùng; kiểm tra danh tính từ session và tài khoản đang hoạt động, từ chối danh tính không khớp, email và các trường không được phép, vô hiệu hóa cache danh tính và kiểm thử `/me` sau cập nhật.
- [x] 4.3 Thống nhất thư viện gửi Gmail nếu cần dependency mới, thời hạn token, giới hạn yêu cầu, quy tắc mật khẩu mới và chính sách các session khác sau khi đổi hoặc session sau khi đặt lại mật khẩu trước khi triển khai.

  Đã thống nhất: Nodemailer qua Gmail SMTP; token 15 phút; tối đa 3 yêu cầu mỗi email trong 15 phút; mật khẩu mới 12–128 ký tự; giữ các session khác sau khi đổi hoặc đặt lại mật khẩu, riêng đổi mật khẩu hủy session hiện tại.
- [x] 4.4 Triển khai yêu cầu khôi phục và đặt lại mật khẩu qua liên kết Gmail với token ngẫu nhiên, lưu bản băm có TTL, sử dụng một lần và phản hồi không tiết lộ tài khoản; kiểm thử token sai, hết hạn, dùng lại và lỗi gửi.
- [x] 4.5 Triển khai API đổi mật khẩu cho chính tài khoản đang hoạt động theo session hợp lệ, xác minh mật khẩu hiện tại và băm mật khẩu mới; sau thành công hủy session hiện tại và xóa cookie, kiểm thử đăng nhập lại và từ chối dùng lại session cùng các trường hợp sai danh tính.
- [x] 4.6 Bổ sung tài liệu cấu hình Gmail, frontend và bảo mật token, cập nhật cấu hình mẫu không chứa secret; chạy các kiểm tra liên quan và build.
- [x] 4.7 Kiểm tra `/api/v1/auth/me` chỉ trả danh tính khớp user ID trong session, trả lỗi khi session hoặc danh tính không hợp lệ và giữ chính sách cache trạng thái 60 giây đã đặc tả; kiểm thử các trường hợp không khớp.

## 5. Cập nhật theo hiện trạng module auth

Các mục dưới đây thay thế mô tả cũ ở 1.1, 2.3 và 2.5 khi có khác biệt.

- [x] 5.1 Lấy role từ bảng `roles` qua `users.role_id`; đọc danh tính trong transaction RepeatableRead.
- [x] 5.2 `permissions` chỉ chứa quyền hiệu lực: `ADMIN` hệ thống nhận `tenant_permissions`; role tenant nhận `role_permissions` ∩ `tenant_permissions`.
- [x] 5.3 Trả mã lỗi `code` cho lỗi nghiệp vụ auth và ghi tài liệu.
- [x] 5.4 Cập nhật hồ sơ xóa cache danh tính và tăng phiên bản cache danh sách người dùng.
- [ ] 5.5 Chạy kiểm thử module auth và tenant-rbac sau thay đổi phép giao quyền.

## 6. Đăng nhập theo trạng thái tenant và user

Cần enum `RETAINED` của change `add-tenant-user-management` (task 11.1).

- [x] 6.1 Áp luật xét tenant rồi user cho đăng nhập và session; kiểm thử mọi scenario của "Xét tenant trước", "Xét user sau" và "Áp dụng cho session đang mở".
- [x] 6.2 Cho `RETAINED` đổi mật khẩu, quên mật khẩu và sửa hồ sơ như `ACTIVE`; kiểm thử từng luồng.
