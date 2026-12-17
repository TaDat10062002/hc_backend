# staff-session-auth Specification

## Purpose

Xác thực tài khoản nhân sự và quản lý session phía server của họ giữa các request.

## Requirements

### Requirement: Role và tenant của tài khoản
Hệ thống MUST xác định role của tài khoản từ liên kết `users.role_id` tới bảng `roles` và trả `code` của role đó, hoặc null khi tài khoản chưa được gán role. Role hệ thống (`roles.tenant_id` null) gồm `SUPERADMIN`, `ADMIN` và `EDITOR`; role tùy chỉnh thuộc một tenant có mã riêng. Hệ thống MUST NOT suy ra role từ tenant ID bị thiếu hoặc null.

#### Scenario: Tài khoản không có tenant hoặc role
- **WHEN** tài khoản không có tenant ID và không được gán role
- **THEN** role của tài khoản là null và không tự trở thành `SUPERADMIN`

#### Scenario: Tài khoản có role được gán
- **WHEN** tài khoản được gán một role hệ thống hoặc role của tenant
- **THEN** danh tính tài khoản phản ánh đúng mã role và tenant liên kết, nếu có

### Requirement: Quyền hiệu lực trong danh tính
`permissions` MUST là bản đồ từ mã quyền sang `true`, chỉ chứa các quyền hiệu lực. Snapshot quyền của tenant là `tenant_permissions`. User, role, quyền role và snapshot tenant MUST được đọc nhất quán trong cùng một transaction (RepeatableRead).

#### Scenario: ADMIN hệ thống
- **WHEN** tài khoản có role hệ thống `ADMIN`
- **THEN** quyền hiệu lực là toàn bộ `tenant_permissions` của tenant của tài khoản, hoặc rỗng khi tài khoản không có tenant

#### Scenario: Role tùy chỉnh cùng tenant
- **WHEN** role thuộc đúng tenant của tài khoản có quyền A, B và snapshot tenant có B, C
- **THEN** quyền hiệu lực là `role_permissions` ∩ `tenant_permissions`, tức `{ "B": true }`

#### Scenario: Không được cấp quyền
- **WHEN** tài khoản không có role, có role hệ thống `SUPERADMIN` hoặc `EDITOR`, hoặc có role thuộc tenant khác
- **THEN** `permissions` là object rỗng

### Requirement: Đăng nhập nhân sự
Hệ thống MUST xác thực nhân sự bằng email và mật khẩu, MUST NOT áp dụng quy tắc độ mạnh cho mật khẩu khi đăng nhập (chỉ yêu cầu chuỗi không trống, tối đa 128 ký tự), và chỉ tạo session mới cho tài khoản đủ điều kiện theo requirement "Xét tenant trước" và "Xét user sau" với thông tin đăng nhập hợp lệ. Trong đặc tả này, "tài khoản đang hoạt động" gồm user `ACTIVE` và `RETAINED`.

#### Scenario: Đăng nhập thành công
- **WHEN** tài khoản nhân sự đủ điều kiện đăng nhập cung cấp thông tin đăng nhập hợp lệ
- **THEN** hệ thống tạo session đã xác thực mới và trả về ID của session trong cookie HTTP-only

#### Scenario: Thông tin đăng nhập không hợp lệ hoặc tài khoản không hoạt động
- **WHEN** thông tin đăng nhập không hợp lệ hoặc tài khoản không đủ điều kiện đăng nhập
- **THEN** hệ thống từ chối đăng nhập mà không tạo session đã xác thực

### Requirement: Thời hạn session lưu trong Redis
Session đã xác thực MUST được lưu trong Redis và hết hạn sau 7 ngày không có request đủ điều kiện. Request sử dụng session hợp lệ hiện có MUST gia hạn thời hạn của cookie và session trong Redis thêm 7 ngày tính từ request đó.

#### Scenario: Lưu danh tính vào session Redis
- **WHEN** tài khoản đăng nhập thành công
- **THEN** session trong Redis chứa `userId`, `tenantId`, role và `permissions`; tenant hoặc role không có được lưu là null
- **AND** `permissions` chỉ chứa các quyền hiệu lực với giá trị `true`

#### Scenario: Tài khoản không có role
- **WHEN** tài khoản không được gán role đăng nhập thành công
- **THEN** role trong session là null và `permissions` là object rỗng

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
- **THEN** hệ thống trả về `id`, `email`, `name`, `avatar_url`, `tenantId`, `tenantName`, `role` và `permissions`

#### Scenario: Tên tenant trong danh tính
- **WHEN** tài khoản thuộc một tenant
- **THEN** `tenantName` là tên của tenant đó
- **AND** `tenantName` là null khi tài khoản không thuộc tenant (ví dụ `SUPERADMIN`)

#### Scenario: Danh tính không khớp session
- **WHEN** request `/api/v1/auth/me` không có session hợp lệ, không xác định được tài khoản hoặc danh tính nhận được có user ID khác user ID trong session
- **THEN** hệ thống trả lỗi và không trả danh tính của tài khoản khác

#### Scenario: Cache danh tính hiện tại
- **WHEN** request hợp lệ yêu cầu danh tính hiện tại và chưa có danh tính trong cache
- **THEN** hệ thống đọc danh tính tài khoản đang hoạt động từ PostgreSQL, lưu vào cache Redis trong 60 giây và cập nhật role, `tenantId` cùng `permissions` trong session Redis

#### Scenario: Đọc danh tính từ cache
- **WHEN** request hợp lệ yêu cầu danh tính hiện tại và danh tính còn trong cache
- **THEN** hệ thống trả về danh tính từ cache, không truy vấn PostgreSQL và không cập nhật session

#### Scenario: Đồng bộ thông tin session khi tài khoản thay đổi
- **WHEN** role, tenant, trạng thái hoặc quyền thay đổi trong thời gian danh tính còn trong cache mà thao tác thay đổi không xóa cache danh tính
- **THEN** `/me` có thể chưa phản ánh thay đổi trong tối đa 60 giây; request đọc lại PostgreSQL sau đó cập nhật session nếu tài khoản vẫn hoạt động

#### Scenario: Hạ gói khi đang đăng nhập
- **WHEN** gói của tenant bị hạ trong lúc danh tính người dùng còn trong cache
- **THEN** `/me` được trả quyền cũ cho đến khi cache hết hạn (tối đa 60 giây), sau đó trả quyền theo gói mới
- **AND** nếu tài khoản vẫn đủ điều kiện truy cập thì session được giữ nguyên, người dùng không phải đăng nhập lại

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
Hệ thống MUST cho tài khoản đang hoạt động với session hợp lệ cập nhật tên và ảnh đại diện của chính mình bằng một request `PATCH /auth/update-profile`, xác định tài khoản từ session thay vì tin ID do client cung cấp. Request MAY là `application/json` hoặc `multipart/form-data` và chỉ được có các trường `name` (không trống), `avatar` (file ảnh, chỉ ở multipart) và `remove_avatar` (boolean, `true` để xóa ảnh); MUST từ chối `avatar_url` hay bất kỳ trường nào khác. `avatar_url` MUST cho phép null và mặc định null khi chưa có avatar. Hệ thống MUST NOT cho cập nhật email, role, tenant hoặc trạng thái qua thao tác này.

File `avatar` MUST là JPG/JPEG hoặc PNG, được xác định cả bằng MIME type lẫn chữ ký nội dung (magic bytes), và MUST có dung lượng từ 1MB (1.048.576 byte) trở xuống. File sai định dạng MUST bị từ chối với HTTP 400 mã `AUTH_AVATAR_INVALID_TYPE`; file lớn hơn 1MB MUST bị từ chối với HTTP 400 mã `AUTH_AVATAR_TOO_LARGE`. Ảnh MUST được lưu ở Supabase Storage, bucket public `avatars` (giới hạn 1MB, chỉ `image/jpeg` và `image/png`), tại `tenants/{tenantId}/users/{userId}/{uuid}.{png|jpg}` hoặc `platform/users/{userId}/{uuid}.{png|jpg}` khi tài khoản không thuộc tenant; tên file MUST là UUID mới cho mỗi lần tải. Hệ thống MUST kiểm tra và lưu ảnh trước, rồi cập nhật `name` và `avatar_url` trong một lần ghi; cột `avatar_url` MUST chỉ lưu đường dẫn object (ví dụ `tenants/{tenantId}/users/{userId}/{uuid}.jpg`), MUST NOT lưu URL đầy đủ; nếu ghi lỗi MUST xóa ảnh vừa lưu, nếu thành công MUST xóa ảnh cũ (best effort, lỗi xóa không làm thất bại yêu cầu). Khi gửi cả `avatar` lẫn `remove_avatar=true`, `avatar` được ưu tiên. Nếu Storage chưa cấu hình hoặc lỗi, hệ thống MUST trả HTTP 503 mã `STORAGE_UNAVAILABLE` và không đổi hồ sơ. Sau khi cập nhật, hệ thống MUST xóa cache danh tính, làm mất hiệu lực cache danh sách người dùng và trả `name`, `avatar_url` mới. Mọi API trả `avatar_url` (`GET /auth/me`, `PATCH /auth/update-profile`, API người dùng) MUST ghép đường dẫn thành URL `{BACKEND_PUBLIC_URL}/api/v1/avatars/{path}` (tên miền công khai của BE; để trống thì trả URL tương đối `/api/v1/avatars/{path}`); `avatar_url` null thì trả null; giá trị cũ đã là URL đầy đủ được trả nguyên.

`GET /avatars/{path}` MUST là route công khai (không cần session, để thẻ `<img>` tải được), chỉ phục vụ đường dẫn đúng mẫu do hệ thống tạo (`tenants/{uuid}|platform` / `users/{uuid}` / `{uuid}.png|jpg`), lấy file từ Storage rồi trả với `Content-Type` gốc và `Cache-Control: public, max-age=31536000, immutable`; đường dẫn sai mẫu hoặc không tồn tại MUST trả 404.

#### Scenario: Cập nhật tên
- **WHEN** nhân sự gửi tên hợp lệ
- **THEN** hệ thống lưu tên, xóa cache danh tính, làm mất hiệu lực cache danh sách người dùng và trả về `name`, `avatar_url` mới

#### Scenario: Tải ảnh hợp lệ cùng tên
- **WHEN** nhân sự thuộc tenant `T` gửi multipart gồm `name` và file PNG 500KB trường `avatar`
- **THEN** hệ thống lưu file vào `avatars/tenants/T/users/{userId}/{uuid}.png`, cập nhật `name` và `avatar_url` thành URL công khai trong một lần ghi, xóa ảnh cũ và trả `name`, `avatar_url`

#### Scenario: Xóa avatar
- **WHEN** nhân sự gửi `remove_avatar` là `true`
- **THEN** hệ thống lưu avatar là null và xóa ảnh cũ trên Storage

#### Scenario: Ảnh vượt 1MB
- **WHEN** nhân sự gửi file ảnh lớn hơn 1MB
- **THEN** hệ thống trả 400 `AUTH_AVATAR_TOO_LARGE`, không lưu file và không đổi hồ sơ

#### Scenario: Sai định dạng hoặc giả mạo
- **WHEN** nhân sự gửi file GIF/WebP/PDF, hoặc file có MIME `image/png` nhưng nội dung không phải PNG/JPEG
- **THEN** hệ thống trả 400 `AUTH_AVATAR_INVALID_TYPE`, không lưu file và không đổi hồ sơ

#### Scenario: Từ chối URL avatar tùy ý
- **WHEN** nhân sự gửi `avatar_url` là một URL hoặc chuỗi bất kỳ
- **THEN** hệ thống trả lỗi validation và không thay đổi hồ sơ

#### Scenario: Xem ảnh đại diện
- **WHEN** trình duyệt gọi `GET /api/v1/avatars/{path}` hợp lệ không kèm session
- **THEN** hệ thống trả ảnh với `Content-Type` đúng và cache dài hạn

#### Scenario: Đường dẫn ảnh không hợp lệ
- **WHEN** gọi `GET /api/v1/avatars/{path}` với đường dẫn sai mẫu (ví dụ `../x`) hoặc ảnh không tồn tại
- **THEN** hệ thống trả 404

#### Scenario: Storage không khả dụng
- **WHEN** Storage chưa cấu hình hoặc từ chối upload
- **THEN** hệ thống trả 503 `STORAGE_UNAVAILABLE` và hồ sơ giữ nguyên

### Requirement: Khôi phục mật khẩu qua Gmail
Hệ thống MUST cho phép yêu cầu khôi phục mật khẩu bằng email và gửi liên kết đặt lại qua Gmail cho tài khoản đang hoạt động. Mật khẩu mới MUST dài từ 12 đến 128 ký tự và có chữ thường, chữ hoa, ký tự đặc biệt. Token MUST khó đoán, có thời hạn, chỉ sử dụng một lần và không được trả trong response yêu cầu khôi phục. Response MUST NOT tiết lộ tài khoản có tồn tại hay không.

#### Scenario: Yêu cầu khôi phục
- **WHEN** người dùng gửi email hợp lệ để yêu cầu khôi phục
- **THEN** hệ thống trả phản hồi chung cho cả email có và không có tài khoản đủ điều kiện
- **AND** gửi liên kết đặt lại tới email của tài khoản đang hoạt động nếu có

#### Scenario: Vượt giới hạn yêu cầu
- **WHEN** một email gửi quá 3 yêu cầu trong 15 phút
- **THEN** hệ thống trả cùng phản hồi chung và không gửi thêm liên kết

#### Scenario: Gửi email thất bại
- **WHEN** việc gửi liên kết bị lỗi
- **THEN** hệ thống xóa token vừa tạo và vẫn trả phản hồi chung

#### Scenario: Đặt lại bằng liên kết hợp lệ
- **WHEN** người dùng gửi token hợp lệ chưa sử dụng cùng mật khẩu mới hợp lệ
- **THEN** hệ thống lưu mật khẩu mới dưới dạng băm và token không thể sử dụng lại

#### Scenario: Token không hợp lệ
- **WHEN** token không hợp lệ, hết hạn hoặc đã sử dụng
- **THEN** hệ thống từ chối đặt lại và không thay đổi mật khẩu

### Requirement: Đổi mật khẩu khi đã xác thực
Hệ thống MUST cho tài khoản đang hoạt động có session hợp lệ đổi mật khẩu của chính mình sau khi xác minh mật khẩu hiện tại, xác định tài khoản từ session thay vì tin ID do client cung cấp; mật khẩu mới MUST dài từ 12 đến 128 ký tự, có chữ thường, chữ hoa, ký tự đặc biệt và được lưu dưới dạng băm. Sau khi đổi thành công, hệ thống MUST hủy session hiện tại và xóa cookie để người dùng đăng nhập lại.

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

### Requirement: Mã lỗi xác thực
Lỗi nghiệp vụ auth MUST trả HTTP 401 kèm trường `code` để frontend ánh xạ: `AUTH_INVALID_CREDENTIALS`, `AUTH_ACCOUNT_UNAVAILABLE`, `AUTH_TENANT_INACTIVE`, `AUTH_TENANT_DELETED`, `AUTH_TENANT_LIMIT_EXCEEDED`, `AUTH_INVALID_CURRENT_PASSWORD`, `AUTH_INVALID_SESSION`, `AUTH_SESSION_UNAVAILABLE` hoặc `AUTH_INVALID_RESET_LINK`. Mã lỗi theo trạng thái tenant hoặc user MUST chỉ được trả sau khi email và mật khẩu đúng.

#### Scenario: Sai thông tin đăng nhập
- **WHEN** email không tồn tại hoặc mật khẩu sai (kể cả mật khẩu ngắn hoặc không đủ độ mạnh), bất kể trạng thái tenant và user
- **THEN** hệ thống trả 401 với `code` là `AUTH_INVALID_CREDENTIALS`

#### Scenario: Sai mật khẩu hiện tại
- **WHEN** người dùng đổi mật khẩu với mật khẩu hiện tại không đúng
- **THEN** hệ thống trả 401 với `code` là `AUTH_INVALID_CURRENT_PASSWORD`

### Requirement: Xét tenant trước
Sau khi email và mật khẩu đúng, hệ thống MUST xét trạng thái tenant trước. Tài khoản không thuộc tenant (SUPERADMIN) bỏ qua bước này.

#### Scenario: Tenant ngừng hoạt động hoặc đã xóa
- **WHEN** user thuộc tenant `INACTIVE` hoặc `DELETED` đăng nhập, kể cả ADMIN
- **THEN** đăng nhập bị từ chối

#### Scenario: Thông báo tenant ngừng hoạt động
- **WHEN** user thuộc tenant `INACTIVE` đăng nhập đúng email và mật khẩu, bất kể trạng thái user
- **THEN** hệ thống trả `401` với `code` là `AUTH_TENANT_INACTIVE`

#### Scenario: Thông báo tenant đã xóa
- **WHEN** user thuộc tenant `DELETED` đăng nhập đúng email và mật khẩu, bất kể trạng thái user
- **THEN** hệ thống trả `401` với `code` là `AUTH_TENANT_DELETED`

#### Scenario: SUPERADMIN
- **WHEN** SUPERADMIN `ACTIVE` đăng nhập
- **THEN** đăng nhập thành công

### Requirement: Xét user sau
Tenant `ACTIVE` MUST chỉ cho user `ACTIVE` đăng nhập; user `RETAINED` MUST bị từ chối. Tenant `EXCEEDED` MUST chỉ cho ADMIN `ACTIVE` và user `RETAINED`. User `INACTIVE` hoặc `DELETED` MUST bị từ chối.

#### Scenario: Tenant hoạt động
- **WHEN** user `ACTIVE` của tenant `ACTIVE` đăng nhập
- **THEN** đăng nhập thành công

#### Scenario: RETAINED khi tenant hoạt động
- **WHEN** user `RETAINED` của tenant `ACTIVE` đăng nhập
- **THEN** đăng nhập bị từ chối với `code` là `AUTH_ACCOUNT_UNAVAILABLE`

#### Scenario: ADMIN và user được giữ lại
- **WHEN** ADMIN `ACTIVE` hoặc user `RETAINED` của tenant `EXCEEDED` đăng nhập
- **THEN** đăng nhập thành công

#### Scenario: User không được chọn
- **WHEN** user thường `ACTIVE` của tenant `EXCEEDED` đăng nhập
- **THEN** đăng nhập bị từ chối với `code` là `AUTH_TENANT_LIMIT_EXCEEDED`

#### Scenario: User không hoạt động
- **WHEN** user `INACTIVE` hoặc `DELETED` đăng nhập và tenant là `ACTIVE`, `EXCEEDED` hoặc user không thuộc tenant
- **THEN** đăng nhập bị từ chối với `code` là `AUTH_ACCOUNT_UNAVAILABLE`

### Requirement: Áp dụng cho session đang mở
Session đang mở MUST tuân theo cùng luật và mất hiệu lực chậm nhất 60 giây sau khi tenant hoặc user không còn đủ điều kiện.

#### Scenario: Tenant chuyển EXCEEDED
- **WHEN** user thường chưa được giữ lại đang có session và quá 60 giây sau khi tenant thành `EXCEEDED`
- **THEN** request tiếp theo trả `401`
