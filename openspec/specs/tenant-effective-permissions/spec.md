# tenant-effective-permissions Specification

## Purpose

Tính quyền sử dụng thực tế của user mang role tenant bằng giao giữa quyền cấu hình của role và snapshot quyền tenant, bảo đảm kết quả theo gói hiện hành mà không làm mất cấu hình khi hạ gói.

## Requirements

### Requirement: Giao quyền role và quyền tenant
Với user mang role tùy chỉnh cùng tenant, hệ thống MUST tính effective_permissions = role_permissions ∩ tenant_permissions theo mã quyền. Quyền ngoài snapshot MUST không cấp truy cập dù còn được lưu trong role. Role null hoặc role tenant không khớp tenant user MUST có tập quyền hiệu lực rỗng.

#### Scenario: Hai tập quyền giao nhau
- **WHEN** role cấu hình A/B/C và snapshot tenant chứa A/B/D
- **THEN** tập quyền hiệu lực chỉ chứa A/B

#### Scenario: Không có role hoặc sai tenant
- **WHEN** user có role null hoặc dữ liệu role thuộc tenant khác
- **THEN** không cấp quyền từ role đó và trả tập quyền hiệu lực rỗng

#### Scenario: Một tập quyền rỗng
- **WHEN** cấu hình role hoặc snapshot tenant rỗng
- **THEN** tập quyền hiệu lực rỗng

### Requirement: Hạ gói giữ nguyên cấu hình role
Khi snapshot tenant bị thay sau hạ gói, hệ thống MUST giữ role, role_permissions và users.role_id. Những quyền không còn trong snapshot MUST mất hiệu lực chậm nhất khi cache danh tính hết hạn (tối đa 60 giây); trong thời gian đó được phép trả quyền cũ. MUST NOT yêu cầu đăng nhập lại.

#### Scenario: Hạ gói bỏ quyền Pro
- **WHEN** role có A/B/C, hạ gói thành công thay snapshot từ A/B/C thành A/B
- **THEN** cấu hình vẫn là A/B/C; quyền hiệu lực còn có thể là A/B/C trong tối đa 60 giây cache, sau đó chỉ còn A/B

#### Scenario: Snapshot gói đích rỗng
- **WHEN** hạ gói thành công sang gói không có quyền
- **THEN** quyền hiệu lực rỗng nhưng role, liên kết user và cấu hình quyền role giữ nguyên

### Requirement: Nâng gói không tự mở rộng cấu hình
Khi nâng gói, hệ thống MUST chỉ khôi phục hiệu lực cho các mã vừa thuộc snapshot mới vừa đã cấu hình trong role. Quyền mới của gói MUST NOT tự thêm vào role_permissions hoặc quyền hiệu lực khi chưa được quản trị viên cấp cho role.

#### Scenario: Nâng lại gói đã dùng
- **WHEN** role giữ A/B/C, snapshot sau hạ là A/B và sau nâng là A/B/C/D
- **THEN** quyền hiệu lực trở lại A/B/C, không tự có D

#### Scenario: Quyền đã bị quản trị viên bỏ
- **WHEN** quản trị viên đã thay cấu hình role thành A/B trước khi nâng gói có A/B/C
- **THEN** quyền hiệu lực vẫn chỉ A/B, không phục hồi C đã bị bỏ khỏi cấu hình

### Requirement: Quyền hiện hành trong identity
Identity của role tenant và GET /api/v1/auth/me MUST phản ánh role hiện tại và quyền hiệu lực; permissions MUST giữ kiểu bản đồ code sang boolean, chỉ chứa mã hiệu lực có giá trị true. Session/cookie đăng nhập MUST giữ hợp đồng hiện có; không yêu cầu đăng nhập lại khi role hoặc gói thay đổi.

#### Scenario: Identity phản ánh giao quyền
- **WHEN** user mang role cấu hình A/B và snapshot chỉ có A gọi /auth/me
- **THEN** role là code hiện tại và permissions là { "A": true }, không có B

#### Scenario: Quyền trong session đã cũ
- **WHEN** cache danh tính còn lưu B=true nhưng B đã bị gỡ khỏi snapshot do hạ gói
- **THEN** /auth/me được trả B=true cho đến khi cache hết hạn (tối đa 60 giây), sau đó không còn B

### Requirement: Thay role phản ánh vào quyền
Sau commit gán/gỡ role hoặc cập nhật quyền role, hệ thống MUST xóa cache danh tính của user chịu ảnh hưởng để lần đọc tiếp theo phản ánh cấu hình hiện hành; nếu xóa cache lỗi, dữ liệu cũ tồn tại tối đa 60 giây. Gỡ role về null MUST trả role null và permissions rỗng; không giữ quyền từ role trước đó.

#### Scenario: Chuyển sang role khác
- **WHEN** user được chuyển từ role A sang role B có tập quyền khác
- **THEN** lần đọc sau commit trả code role B và giao quyền của role B với snapshot hiện hành

#### Scenario: Gỡ role
- **WHEN** role của user được gỡ thành công
- **THEN** lần đọc sau commit trả role null, permissions rỗng và giữ session đăng nhập

#### Scenario: Sửa quyền của role đang được dùng
- **WHEN** quản trị viên bỏ quyền A khỏi role có nhiều user
- **THEN** mọi user của role mất A ở lần đọc quyền tiếp theo sau commit

### Requirement: Giữ quyền không còn hiệu lực khi sửa metadata
PATCH chỉ đổi code/name/description MUST không loại bỏ quyền cấu hình đang ngoài gói. PATCH gửi permissionCodes MUST được coi là lựa chọn lại toàn bộ tập quyền, chỉ nhận mã thuộc snapshot hiện hành và không tự hợp nhất lại quyền cũ đã bị bỏ.

#### Scenario: Sửa tên sau hạ gói
- **WHEN** role giữ A/B, snapshot chỉ có A và PATCH chỉ sửa tên
- **THEN** cấu hình vẫn A/B, hiệu lực vẫn chỉ A

#### Scenario: Chọn lại quyền sau hạ gói
- **WHEN** quản trị viên gửi permissionCodes chỉ gồm A rồi nâng lại gói có A/B
- **THEN** cấu hình và quyền hiệu lực vẫn chỉ A

### Requirement: Đọc nhất quán và giới hạn thời gian cache quyền
Mỗi lần tính quyền từ database MUST dựa trên trạng thái role, user và snapshot nhất quán, không trộn snapshot ở giữa transaction đổi gói. Danh tính, gồm quyền, được cache tối đa 60 giây. Khi cache thiếu và đọc database lỗi, hệ thống MUST không dùng bản quyền trong session để cấp quyền. Lỗi cache sau commit MUST không đảo ngược ghi database.

#### Scenario: Đổi gói đang ghi snapshot
- **WHEN** đọc quyền trong khi transaction thay snapshot đang chạy
- **THEN** kết quả tương ứng trạng thái đã commit trước hoặc sau transaction, không thấy tập quyền chỉ được ghi một phần

#### Scenario: Redis còn dữ liệu cũ
- **WHEN** database đã thay role/quyền/gói nhưng dọn cache thất bại hoặc cache cũ được ghi muộn
- **THEN** quyền cũ có thể được trả cho đến khi cache hết hạn (tối đa 60 giây), sau đó đọc quyền hiện hành từ database

### Requirement: Giữ nghiệp vụ quản trị và luồng đổi gói
Công thức quyền MUST chỉ áp dụng cho role tenant tùy chỉnh. SUPERADMIN/ADMIN MUST giữ quyền quản lý RBAC theo vai trò hệ thống; EDITOR chung MUST không tự được cấp toàn bộ snapshot. Đổi gói MUST giữ nguyên hạn mức, thời hạn và điều kiện hiện có; change này MUST không tự triển khai hạ gói nền hoặc guard trên toàn bộ API cũ.

#### Scenario: ADMIN không cần role tùy chỉnh
- **WHEN** ADMIN ACTIVE gọi /api/v1/tenant/... không truyền tenant_id với permissions rỗng
- **THEN** backend lấy user.tenant_id theo tài khoản đang đăng nhập và xét quyền quản trị RBAC, không bị khóa vì không có role_permissions

#### Scenario: EDITOR chung chưa cấu hình quyền
- **WHEN** user vẫn mang EDITOR dùng chung sau migration
- **THEN** permissions giữ rỗng như hiện tại; chỉ sau gán role tenant mới tính giao quyền tương ứng

#### Scenario: Hạ thủ công bị chặn bởi hạn mức
- **WHEN** API hạ gói hiện có bị từ chối vì số user vượt hạn mức Free
- **THEN** gói, snapshot và quyền hiệu lực trước đó giữ nguyên; không hạ ngầm hoặc sửa cấu hình role
