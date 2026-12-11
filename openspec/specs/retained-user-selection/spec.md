# retained-user-selection Specification

## Purpose

Cho phép ADMIN của tenant vượt giới hạn chọn các user được tiếp tục sử dụng hệ thống trong hạn mức của gói hiện tại.

## Requirements

### Requirement: Chọn user giữ lại
Hệ thống MUST cho ADMIN của tenant `EXCEEDED` gửi `{ user_ids }` (mảng UUID) và chuyển các user đó thành `RETAINED`. Tenant MUST lấy từ session. User không được chọn MUST giữ nguyên. Tenant vẫn là `EXCEEDED`.

#### Scenario: Chọn trong giới hạn
- **WHEN** gói có `max_users` là 5 và ADMIN gửi 4 user `ACTIVE`
- **THEN** 4 user thành `RETAINED`, ADMIN và các user khác giữ nguyên

#### Scenario: Chọn lại
- **WHEN** ADMIN gửi danh sách mới
- **THEN** user `RETAINED` không còn trong danh sách về `ACTIVE`, user trong danh sách là `RETAINED`

#### Scenario: Mảng rỗng
- **WHEN** ADMIN gửi mảng rỗng
- **THEN** không còn user nào `RETAINED`

#### Scenario: Mảng chứa ADMIN
- **WHEN** mảng có id của chính ADMIN
- **THEN** ADMIN vẫn là `ACTIVE` và chỉ được tính một chỗ

### Requirement: Từ chối lựa chọn không hợp lệ
Hệ thống MUST từ chối và không thay đổi gì khi lựa chọn không hợp lệ. Số chỗ được tính là số id khác nhau ngoài ADMIN cộng 1.

#### Scenario: Vượt giới hạn
- **WHEN** số chỗ lớn hơn `max_users` của gói hiện tại
- **THEN** API trả `409`

#### Scenario: Tenant không vượt giới hạn
- **WHEN** tenant không ở trạng thái `EXCEEDED`
- **THEN** API trả `409`

#### Scenario: User không thuộc tenant
- **WHEN** có id không tồn tại hoặc thuộc tenant khác
- **THEN** API trả `404`

#### Scenario: User không chọn được
- **WHEN** có user `INACTIVE` hoặc `DELETED`
- **THEN** API trả `409`

#### Scenario: Không phải ADMIN
- **WHEN** người gọi không phải ADMIN của tenant
- **THEN** API trả `403`

### Requirement: Khôi phục khi nâng gói
Khi nâng gói đưa tenant từ `EXCEEDED` về `ACTIVE`, hệ thống MUST đổi mọi user `RETAINED` của tenant về `ACTIVE` trong cùng thao tác nguyên tử.

#### Scenario: Nâng đủ chỗ
- **WHEN** tenant `EXCEEDED` được nâng lên gói đủ chỗ
- **THEN** tenant là `ACTIVE` và không còn user `RETAINED`

### Requirement: Chặn đổi EXCEEDED sang ACTIVE bằng tay
API đổi trạng thái tenant MUST từ chối chuyển tenant `EXCEEDED` sang `ACTIVE` và không thay đổi gì. Tenant `EXCEEDED` đang vượt giới hạn chỉ về `ACTIVE` qua nâng gói đủ chỗ.

#### Scenario: SUPERADMIN bật tenant đang EXCEEDED
- **WHEN** SUPERADMIN đổi tenant `EXCEEDED` sang `ACTIVE`
- **THEN** API trả `409`, tenant vẫn là `EXCEEDED` và user `RETAINED` giữ nguyên

### Requirement: Kiểm tra giới hạn khi bật tenant bằng tay
Khi SUPERADMIN đổi tenant không phải `EXCEEDED` sang `ACTIVE`, hệ thống MUST đếm user được tính vào giới hạn. Nếu vượt `max_users` của gói hiện tại, tenant MUST thành `EXCEEDED` thay vì `ACTIVE` và user giữ nguyên. Nếu không vượt, tenant MUST thành `ACTIVE` và mọi user `RETAINED` về `ACTIVE`. Việc kiểm tra và ghi MUST là một thao tác nguyên tử.

#### Scenario: Bật lại khi vẫn vượt giới hạn
- **WHEN** tenant `EXCEEDED` đã bị đổi sang `INACTIVE` rồi được đổi sang `ACTIVE` mà số user vẫn vượt giới hạn
- **THEN** API thành công và trả tenant `EXCEEDED`, user `RETAINED` giữ nguyên

#### Scenario: Xóa, khôi phục rồi bật khi vẫn vượt giới hạn
- **WHEN** tenant vượt giới hạn bị xóa, khôi phục về `INACTIVE` rồi được đổi sang `ACTIVE`
- **THEN** tenant là `EXCEEDED`

#### Scenario: Bật lại khi đã trong giới hạn
- **WHEN** tenant `INACTIVE` có số user không vượt giới hạn được đổi sang `ACTIVE`
- **THEN** tenant là `ACTIVE` và không còn user `RETAINED`

### Requirement: RETAINED là user đang sử dụng
User `RETAINED` MUST được tính vào giới hạn user như `ACTIVE` và được đổi mật khẩu, quên mật khẩu, sửa hồ sơ như `ACTIVE`.

#### Scenario: Đếm giới hạn
- **WHEN** hệ thống đếm user của tenant
- **THEN** `ACTIVE`, `INACTIVE` và `RETAINED` đều được tính

#### Scenario: Đổi mật khẩu
- **WHEN** user `RETAINED` đang đăng nhập đổi mật khẩu
- **THEN** thao tác được thực hiện như với user `ACTIVE`
