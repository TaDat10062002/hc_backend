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

#### Scenario: Danh tính không khớp session
- **WHEN** request `/api/v1/auth/me` không có session hợp lệ, không xác định được tài khoản hoặc danh tính nhận được có user ID khác user ID trong session
- **THEN** hệ thống trả lỗi và không trả danh tính của tài khoản khác

#### Scenario: Cache danh tính hiện tại
- **WHEN** request hợp lệ yêu cầu danh tính hiện tại và chưa có danh tính trong cache
- **THEN** hệ thống đọc danh tính tài khoản đang hoạt động từ PostgreSQL, lưu vào cache Redis trong 60 giây và cập nhật role, `tenantId` cùng `permissions` trong session Redis

#### Scenario: Đọc danh tính từ cache
- **WHEN** request hợp lệ yêu cầu danh tính hiện tại và danh tính còn trong cache
- **THEN** hệ thống trả về danh tính từ cache và cập nhật role, `tenantId` cùng `permissions` trong session Redis theo danh tính đó, không truy vấn PostgreSQL cho request `/me`

#### Scenario: Đồng bộ thông tin session khi tài khoản thay đổi
- **WHEN** role, tenant, trạng thái, danh mục quyền hoặc quyền được cấp cho role trong PostgreSQL thay đổi trong thời gian danh tính còn trong cache
- **THEN** thông tin và trạng thái dùng bởi `/me` có thể chưa phản ánh thay đổi cho đến khi cache hết hạn; request `/me` tiếp theo đọc lại PostgreSQL và cập nhật session nếu tài khoản vẫn hoạt động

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

### Requirement: Cập nhật hồ sơ cá nhân
Hệ thống MUST cho tài khoản đang hoạt động với session hợp lệ cập nhật tên và `avatar_url` của chính mình, xác định tài khoản từ session thay vì tin ID do client cung cấp. `avatar_url` MUST cho phép null và mặc định null khi chưa có avatar. Hệ thống MUST NOT cho cập nhật email, role, tenant hoặc trạng thái qua thao tác này.

#### Scenario: Cập nhật hồ sơ
- **WHEN** nhân sự gửi tên hợp lệ hoặc URL avatar hợp lệ
- **THEN** hệ thống lưu các trường được gửi và danh tính được lấy tiếp theo phản ánh dữ liệu mới

#### Scenario: Xóa avatar
- **WHEN** nhân sự gửi `avatar_url` là null
- **THEN** hệ thống lưu avatar là null

#### Scenario: Từ chối cập nhật không hợp lệ
- **WHEN** request không có session hợp lệ, tên rỗng, URL không hợp lệ hoặc yêu cầu thay đổi trường không được phép
- **THEN** hệ thống từ chối request và không thay đổi hồ sơ

#### Scenario: Danh tính không khớp khi cập nhật hồ sơ
- **WHEN** tài khoản được yêu cầu cập nhật không khớp tài khoản trong session hoặc tài khoản trong session không còn hoạt động
- **THEN** hệ thống trả lỗi và không thay đổi hồ sơ

### Requirement: Khôi phục mật khẩu qua Gmail
Hệ thống MUST cho phép yêu cầu khôi phục mật khẩu bằng email và gửi liên kết đặt lại qua Gmail cho tài khoản đang hoạt động. Token MUST khó đoán, có thời hạn, chỉ sử dụng một lần và không được trả trong response yêu cầu khôi phục. Response MUST NOT tiết lộ tài khoản có tồn tại hay không.

#### Scenario: Yêu cầu khôi phục
- **WHEN** người dùng gửi email hợp lệ để yêu cầu khôi phục
- **THEN** hệ thống trả phản hồi chung cho cả email có và không có tài khoản đủ điều kiện
- **AND** gửi liên kết đặt lại tới email của tài khoản đang hoạt động nếu có

#### Scenario: Đặt lại bằng liên kết hợp lệ
- **WHEN** người dùng gửi token hợp lệ chưa sử dụng cùng mật khẩu mới hợp lệ
- **THEN** hệ thống lưu mật khẩu mới dưới dạng băm và token không thể sử dụng lại

#### Scenario: Token không hợp lệ
- **WHEN** token không hợp lệ, hết hạn hoặc đã sử dụng
- **THEN** hệ thống từ chối đặt lại và không thay đổi mật khẩu

### Requirement: Đổi mật khẩu khi đã xác thực
Hệ thống MUST cho tài khoản đang hoạt động có session hợp lệ đổi mật khẩu của chính mình sau khi xác minh mật khẩu hiện tại, xác định tài khoản từ session thay vì tin ID do client cung cấp; mật khẩu mới MUST được xác thực và lưu dưới dạng băm. Sau khi đổi thành công, hệ thống MUST hủy session hiện tại và xóa cookie để người dùng đăng nhập lại.

#### Scenario: Đổi mật khẩu thành công
- **WHEN** nhân sự cung cấp mật khẩu hiện tại đúng và mật khẩu mới hợp lệ
- **THEN** hệ thống lưu mật khẩu mới dưới dạng băm
- **AND** hủy session hiện tại, xóa cookie và từ chối sử dụng lại session đó cho request tiếp theo
- **AND** người dùng phải đăng nhập lại để tiếp tục dùng các API yêu cầu xác thực

#### Scenario: Từ chối đổi mật khẩu
- **WHEN** session không hợp lệ, mật khẩu hiện tại sai hoặc mật khẩu mới không hợp lệ
- **THEN** hệ thống từ chối yêu cầu và giữ nguyên mật khẩu

#### Scenario: Danh tính không khớp khi đổi mật khẩu
- **WHEN** tài khoản được yêu cầu đổi mật khẩu không khớp tài khoản trong session hoặc tài khoản trong session không còn hoạt động
- **THEN** hệ thống trả lỗi và không thay đổi mật khẩu
