# Đặc tả thay đổi

## Purpose

Lưu danh mục role, permission và liên kết giữa chúng để chuẩn bị phân quyền Helpcenter; hỗ trợ khởi tạo tài khoản superadmin được chỉ định rõ.

## ADDED Requirements

### Requirement: Lưu trữ role và permission
Hệ thống MUST lưu các role và permission có mã duy nhất, cùng liên kết nhiều-nhiều giữa role và permission; mỗi liên kết MUST chỉ xuất hiện một lần.

#### Scenario: Bổ sung quyền cho role
- **WHEN** người vận hành thêm permission và liên kết hợp lệ với một role
- **THEN** dữ liệu lưu được liên kết để sử dụng trong change phân quyền sau

#### Scenario: Liên kết trùng hoặc tham chiếu không tồn tại
- **WHEN** thêm liên kết role–permission trùng hoặc tham chiếu role hay permission không tồn tại
- **THEN** database từ chối liên kết đó

### Requirement: Bảo toàn role đã cấp
Hệ thống MUST bảo toàn role đã được cấp rõ và role null khi chuyển dữ liệu hiện hữu; MUST NOT suy ra role từ tenant ID.

#### Scenario: Chuyển người dùng hiện hữu
- **WHEN** dữ liệu role hiện hữu được chuyển sang cấu trúc mới
- **THEN** mỗi người dùng giữ cùng mã role hoặc giữ null nếu chưa có role

#### Scenario: Tenant rỗng
- **WHEN** người dùng không có tenant và không được cấp role
- **THEN** người dùng vẫn không có role và không trở thành superadmin

### Requirement: Tương thích danh tính
Danh tính được xác thực MUST tiếp tục trả về mã role được cấp hoặc null cùng tenant theo hợp đồng đang có. Endpoint `/me` sử dụng cache danh tính 60 giây theo đặc tả `staff-session-auth`, nên thông tin có thể chưa phản ánh thay đổi mới nhất trong thời gian cache còn hiệu lực.

#### Scenario: Đọc danh tính sau chuyển đổi
- **WHEN** người dùng đang hoạt động có session hợp lệ lấy danh tính
- **THEN** response trả role dưới dạng mã chuỗi hoặc null và tenant ID như trước

### Requirement: Khởi tạo superadmin được chỉ định
Quy trình khởi tạo MUST tạo một người dùng hoạt động mới với role SUPERADMIN được cấp rõ ràng, email và tên do người vận hành chỉ định, và mật khẩu được băm tương thích với đăng nhập. Thông tin đăng nhập MUST NOT được lưu trong mã nguồn.

#### Scenario: Tạo thành công
- **WHEN** người vận hành chạy quy trình với database đích và thông tin hợp lệ được chỉ định
- **THEN** một người dùng mới được tạo với role SUPERADMIN và có thể xác thực bằng mật khẩu đã cung cấp

#### Scenario: Email đã tồn tại
- **WHEN** email được chỉ định đã thuộc một người dùng
- **THEN** quy trình từ chối và không sửa mật khẩu, tenant hay role của người dùng đó

#### Scenario: Thiếu thông tin cấu hình
- **WHEN** database đích hoặc một thông tin tài khoản bắt buộc không được cung cấp
- **THEN** quy trình dừng mà không tạo hoặc thay đổi tài khoản

### Requirement: Phạm vi quyền
Change này MUST NOT tự gán permission nghiệp vụ hoặc tuyên bố đã thực thi kiểm tra quyền theo role.

#### Scenario: Sau khi khởi tạo cấu trúc
- **WHEN** schema được triển khai
- **THEN** các permission nghiệp vụ và việc kiểm tra quyền vẫn được xác định trong công việc tiếp theo
