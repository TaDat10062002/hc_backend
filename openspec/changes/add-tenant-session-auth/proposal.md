# Đề xuất

## Lý do

Helpcenter quản lý danh mục bài viết cần xác thực tài khoản gắn với tenant trước khi triển khai các chức năng nghiệp vụ. Role `SUPERADMIN` phải được cấp rõ ràng, kể cả với tài khoản không thuộc tenant nào.

## Nội dung thay đổi

- Thêm chức năng đăng nhập bằng email và mật khẩu, xem session hiện tại và đăng xuất. Session lưu trong Redis, dùng cookie HTTP-only và được gia hạn sau mỗi lần hoạt động, với thời gian không hoạt động tối đa là 7 ngày.
- Thêm khôi phục mật khẩu bằng liên kết gửi qua Gmail, đổi mật khẩu khi đã xác thực và cập nhật hồ sơ cá nhân gồm tên và `avatar_url`; không hỗ trợ đổi email.
- Lưu `userId`, `tenantId`, role và `permissions` của người dùng trong session Redis; `permissions` chỉ chứa mã quyền hiệu lực với giá trị `true`. `/me` dùng cache danh tính Redis 60 giây; khi cache thiếu thì đọc PostgreSQL và đồng bộ session.
- Lấy role từ bảng `roles` qua `users.role_id`: role hệ thống `SUPERADMIN`, `ADMIN`, `EDITOR` hoặc role tùy chỉnh của tenant. `ADMIN` nhận toàn bộ quyền của tenant; role tùy chỉnh nhận `role_permissions` ∩ `tenant_permissions`.
- Lỗi nghiệp vụ auth trả kèm mã lỗi `code`.
- **BREAKING**: đăng nhập và session đang mở xét tenant trước, user sau. Tenant `INACTIVE` hoặc `DELETED` không ai vào được; tenant `ACTIVE` chỉ user `ACTIVE` vào được, `RETAINED` không được; tenant `EXCEEDED` chỉ ADMIN và user `RETAINED` vào được. `RETAINED` đổi mật khẩu, quên mật khẩu và sửa hồ sơ như `ACTIVE`. Trạng thái `RETAINED` và API chọn user thuộc change `add-tenant-user-management`.
- Yêu cầu role `SUPERADMIN` phải được cấp rõ ràng; tenant ID thiếu hoặc null không được dùng để suy ra role này.
- Để việc thực thi phân quyền, quản lý tenant, danh mục và bài viết cho các change sau. Tích hợp AI có thể được xem xét trong tương lai và không thuộc phạm vi change này.
- Giữ nguyên các ràng buộc hiện có của cơ sở dữ liệu và chuẩn bị cách cấp role an toàn cho tài khoản hiện hữu mà không tự động nâng quyền.

## Các khả năng

### Khả năng mới

- `staff-session-auth`: Đăng nhập, danh tính tài khoản gắn với tenant, vòng đời session lưu trong Redis, đăng xuất, quản lý hồ sơ và mật khẩu.

### Khả năng được thay đổi

Không có.

## Ảnh hưởng

- Tích hợp xác thực trong NestJS, khởi tạo ứng dụng và cấu hình.
- Cách biểu diễn role người dùng trong PostgreSQL và migration được rà soát, tương thích với cơ sở dữ liệu hiện có.
- Kết nối Redis và các dependency đã có: `express-session`, `connect-redis`, `redis` và `argon2`.
- Các endpoint xác thực nhân sự và tài liệu về cookie, Redis và cấu hình triển khai.
- Thêm cột `avatar_url` cho phép null và cấu hình gửi liên kết đặt lại mật khẩu qua Gmail; lựa chọn thư viện gửi email cần được thống nhất trước khi triển khai nếu cần dependency mới.
