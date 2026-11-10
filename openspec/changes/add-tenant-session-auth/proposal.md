# Đề xuất

## Lý do

Helpcenter quản lý danh mục bài viết cần xác thực tài khoản gắn với tenant trước khi triển khai các chức năng nghiệp vụ. Role `SUPERADMIN` phải được cấp rõ ràng, kể cả với tài khoản không thuộc tenant nào.

## Nội dung thay đổi

- Thêm chức năng đăng nhập bằng email và mật khẩu, xem session hiện tại và đăng xuất. Session lưu trong Redis, dùng cookie HTTP-only và được gia hạn sau mỗi lần hoạt động, với thời gian không hoạt động tối đa là 7 ngày.
- Lưu `userId`, `tenantId`, role và `permissions` của người dùng trong session Redis; `permissions` ánh xạ mã quyền sang boolean. Đồng bộ tenant, role và permissions với dữ liệu hiện tại khi lấy danh tính session.
- Lưu rõ ba role `SUPERADMIN`, `ADMIN` và `EDITOR`, cùng quan hệ tenant hiện có của tài khoản để cung cấp danh tính session.
- Yêu cầu role `SUPERADMIN` phải được cấp rõ ràng; tenant ID thiếu hoặc null không được dùng để suy ra role này.
- Để việc thực thi phân quyền, quản lý tenant, danh mục và bài viết cho các change sau. Tích hợp AI có thể được xem xét trong tương lai và không thuộc phạm vi change này.
- Giữ nguyên các ràng buộc hiện có của cơ sở dữ liệu và chuẩn bị cách cấp role an toàn cho tài khoản hiện hữu mà không tự động nâng quyền.

## Các khả năng

### Khả năng mới

- `staff-session-auth`: Đăng nhập, danh tính tài khoản gắn với tenant, vòng đời session lưu trong Redis và đăng xuất.

### Khả năng được thay đổi

Không có.

## Ảnh hưởng

- Tích hợp xác thực trong NestJS, khởi tạo ứng dụng và cấu hình.
- Cách biểu diễn role người dùng trong PostgreSQL và migration được rà soát, tương thích với cơ sở dữ liệu hiện có.
- Kết nối Redis và các dependency đã có: `express-session`, `connect-redis`, `redis` và `argon2`.
- Các endpoint xác thực nhân sự và tài liệu về cookie, Redis và cấu hình triển khai.
