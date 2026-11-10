# Spec Delta

## Purpose

Xác thực tài khoản nhân sự và quản lý session phía server của họ giữa các request.

## ADDED Requirements

### Requirement: Role và tenant của tài khoản
Hệ thống MUST lưu role tài khoản dưới dạng được cấp rõ ràng với các giá trị `SUPERADMIN`, `ADMIN`, `EDITOR` hoặc null và lưu quan hệ tenant hiện có của tài khoản. Hệ thống MUST NOT suy ra role từ tenant ID bị thiếu hoặc null.

#### Scenario: Tài khoản không có tenant hoặc role
- **WHEN** tài khoản không có tenant ID và không được cấp role
- **THEN** role của tài khoản vẫn là null và không tự trở thành `SUPERADMIN`

#### Scenario: Tài khoản có role được cấp rõ ràng
- **WHEN** tài khoản được cấp một trong các role `SUPERADMIN`, `ADMIN` hoặc `EDITOR`
- **THEN** danh tính tài khoản phản ánh đúng role được lưu và tenant liên kết, nếu có

### Requirement: Đăng nhập nhân sự
Hệ thống MUST xác thực nhân sự bằng email và mật khẩu, và chỉ tạo session mới cho tài khoản đang hoạt động với thông tin đăng nhập hợp lệ.

#### Scenario: Đăng nhập thành công
- **WHEN** tài khoản nhân sự đang hoạt động cung cấp thông tin đăng nhập hợp lệ
- **THEN** hệ thống tạo session đã xác thực mới và trả về ID của session trong cookie HTTP-only

#### Scenario: Thông tin đăng nhập không hợp lệ hoặc tài khoản không hoạt động
- **WHEN** thông tin đăng nhập không hợp lệ hoặc tài khoản không hoạt động
- **THEN** hệ thống từ chối đăng nhập mà không tạo session đã xác thực

### Requirement: Thời hạn session lưu trong Redis
Session đã xác thực MUST được lưu trong Redis và hết hạn sau 7 ngày không có request đủ điều kiện. Request sử dụng session hợp lệ hiện có MUST gia hạn thời hạn của cookie và session trong Redis thêm 7 ngày tính từ request đó.

#### Scenario: Lưu danh tính vào session Redis
- **WHEN** tài khoản đăng nhập thành công
- **THEN** session trong Redis chứa `userId`, `tenantId`, role và `permissions`; tenant hoặc role không có được lưu là null
- **AND** `permissions` ánh xạ mỗi mã quyền trong danh mục sang `true` khi role được cấp quyền đó và `false` khi không được cấp

#### Scenario: Tài khoản không có role
- **WHEN** tài khoản không được cấp role đăng nhập thành công
- **THEN** role trong session là null và mọi quyền trong danh mục có giá trị `false` trong `permissions`

#### Scenario: Hoạt động gia hạn session hiện có
- **WHEN** một request đến ứng dụng với session hợp lệ và chưa hết hạn
- **THEN** response gia hạn cookie của session và thời hạn session được lưu thêm 7 ngày

#### Scenario: Session hết hạn do không hoạt động
- **WHEN** 7 ngày trôi qua mà không có request gia hạn session
- **THEN** session không thể xác thực các request tiếp theo

### Requirement: Danh tính của session và đăng xuất
Hệ thống MUST cung cấp danh tính hiện tại của nhân sự đã xác thực và MUST cho phép họ đăng xuất bằng cách vô hiệu hóa session phía server và xóa cookie session.

#### Scenario: Lấy danh tính hiện tại
- **WHEN** request với session hợp lệ yêu cầu danh tính hiện tại
- **THEN** hệ thống trả về danh tính tài khoản, role được cấp rõ ràng và tenant liên kết

#### Scenario: Đồng bộ thông tin session khi tài khoản thay đổi
- **WHEN** request hợp lệ yêu cầu danh tính hiện tại và role, tenant, danh mục quyền hoặc quyền được cấp cho role trong PostgreSQL đã thay đổi
- **THEN** hệ thống trả về thông tin danh tính hiện tại từ PostgreSQL và cập nhật role, `tenantId` cùng `permissions` tương ứng trong session Redis

#### Scenario: Đăng xuất vô hiệu hóa session
- **WHEN** nhân sự đã xác thực đăng xuất
- **THEN** session bị vô hiệu hóa, cookie bị xóa và việc dùng lại session đó không thể xác thực request tiếp theo

### Requirement: Bảo vệ cookie session
Cookie session MUST có thuộc tính HTTP-only và MUST chỉ được truyền qua HTTPS trong production. Chính sách cross-site MUST phù hợp với cấu hình frontend và backend được triển khai.

#### Scenario: Cookie trong production
- **WHEN** cookie session được cấp trong production qua HTTPS
- **THEN** cookie có các thuộc tính HttpOnly và Secure

### Requirement: Lỗi nơi lưu session
Hệ thống MUST từ chối xác thực khi Redis không thể lấy hoặc lưu session cần thiết cho việc xác thực.

#### Scenario: Redis không khả dụng
- **WHEN** Redis không khả dụng trong thao tác cần session
- **THEN** hệ thống không xác thực request bằng session không thể truy cập hoặc chưa được lưu
