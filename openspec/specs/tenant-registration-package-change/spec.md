# tenant-registration-package-change Specification

## Purpose

Cho phép quản trị viên chuyển gói đăng ký đã kích hoạt giữa HC_FREE và HC_PRO, đồng bộ quyền theo gói đích.

## Requirements

### Requirement: Phân quyền chuyển gói
API chuyển gói MUST yêu cầu session hợp lệ của user `ACTIVE` có role `SUPERADMIN`.

#### Scenario: Không có session hoặc user không hoạt động
- **WHEN** request không có session hợp lệ hoặc user không tồn tại hay không `ACTIVE`
- **THEN** API trả `401` và không thay đổi dữ liệu

#### Scenario: Không có quyền SUPERADMIN
- **WHEN** user hoạt động nhưng không có role `SUPERADMIN` yêu cầu chuyển gói
- **THEN** API trả `403` và không thay đổi dữ liệu

### Requirement: Điều kiện nâng gói
Hệ thống MUST chỉ nâng đăng ký `ACTIVE` từ gói mã `HC_FREE` sang gói mã `HC_PRO`. API upgrade MUST nhận body `{ started_at, ended_at }` là ISO 8601 có múi giờ, bắt đầu không sau kết thúc; thiếu/sai ngày MUST trả `400` trước khi ghi dữ liệu.

#### Scenario: Nâng hợp lệ
- **WHEN** SUPERADMIN yêu cầu nâng đăng ký `ACTIVE` đang ở gói `HC_FREE` và gói `HC_PRO` tồn tại
- **THEN** gói của đăng ký trở thành `HC_PRO` và lưu hai ngày từ body

#### Scenario: Không đủ điều kiện nâng
- **WHEN** trạng thái khác `ACTIVE` hoặc gói hiện tại khác `HC_FREE`
- **THEN** API trả `409` và không thay đổi đăng ký hay quyền tenant

### Requirement: Điều kiện hạ gói
Hệ thống MUST chỉ hạ đăng ký `ACTIVE` từ gói mã `HC_PRO` sang gói mã `HC_FREE`. Số user của tenant không phải điều kiện chặn hạ gói. Đăng ký `PENDING` tiếp tục chỉnh sửa gói bằng luồng hiện có.

#### Scenario: Hạ hợp lệ
- **WHEN** SUPERADMIN yêu cầu hạ đăng ký `ACTIVE` đang ở gói `HC_PRO` và gói `HC_FREE` tồn tại
- **THEN** gói của đăng ký trở thành `HC_FREE`, `started_at` là thời điểm hiện tại trên BE và `ended_at` là null; không cần body

#### Scenario: Không đủ điều kiện hạ
- **WHEN** trạng thái khác `ACTIVE` hoặc gói hiện tại khác `HC_PRO`
- **THEN** API trả `409` và không thay đổi đăng ký hay quyền tenant

### Requirement: Đánh dấu tenant vượt giới hạn user
Khi chuyển gói, hệ thống MUST đếm user của tenant có trạng thái `ACTIVE` hoặc `INACTIVE` (không tính `DELETED`) và so sánh với `max_users` của gói đích. Hệ thống MUST NOT xóa hay sửa user. Tenant đang `INACTIVE` hoặc `DELETED` MUST giữ nguyên trạng thái.

#### Scenario: Hạ gói khi số user vượt giới hạn
- **WHEN** tenant `ACTIVE` được hạ gói và số user được tính lớn hơn `max_users` của `HC_FREE`
- **THEN** hạ gói thành công và trạng thái tenant trở thành `EXCEEDED`

#### Scenario: Hạ gói khi số user trong giới hạn
- **WHEN** tenant được hạ gói và số user được tính nhỏ hơn hoặc bằng `max_users` của `HC_FREE`
- **THEN** hạ gói thành công và trạng thái tenant không đổi

#### Scenario: Nâng gói đủ chỗ cho số user
- **WHEN** tenant `EXCEEDED` được nâng gói và số user được tính không vượt `max_users` của `HC_PRO`
- **THEN** trạng thái tenant trở thành `ACTIVE`

#### Scenario: Nâng gói vẫn không đủ chỗ
- **WHEN** tenant `EXCEEDED` được nâng gói nhưng số user được tính vẫn lớn hơn `max_users` của `HC_PRO`
- **THEN** nâng gói thành công và tenant vẫn là `EXCEEDED`

### Requirement: Đồng bộ quyền khi chuyển gói
Khi chuyển gói thành công, hệ thống MUST thay toàn bộ `tenant_permissions` của tenant bằng bản sao các quyền của gói đích gồm mã, tên, mô tả, nhóm và thứ tự hiển thị. Nếu gói đích không có quyền, tập quyền tenant MUST rỗng.

#### Scenario: Thay quyền khi nâng hoặc hạ
- **WHEN** chuyển gói thành công
- **THEN** quyền tenant khớp tập quyền gói đích và không còn quyền chỉ thuộc tập trước đó

#### Scenario: Gói đích không có quyền
- **WHEN** chuyển sang gói đích có tập quyền rỗng
- **THEN** chuyển gói thành công và tenant không còn quyền nào trong `tenant_permissions`

### Requirement: Chuyển gói nguyên tử và giữ dữ liệu kích hoạt
Việc đổi gói, ghi thời hạn, thay quyền và đổi trạng thái tenant MUST là một thao tác nguyên tử. Chuyển gói MUST giữ nguyên trạng thái đăng ký, tài khoản ADMIN và luồng kích hoạt hiện có; trạng thái tenant chỉ đổi theo quy tắc vượt giới hạn user. Nâng Pro MUST lưu hai ngày hợp lệ từ body; hạ Free MUST đặt ngày bắt đầu hiện tại và ngày kết thúc null.

#### Scenario: Lỗi trong khi ghi
- **WHEN** bất kỳ bước ghi nào trong chuyển gói thất bại
- **THEN** gói, thời hạn, quyền và trạng thái tenant trước đó được giữ nguyên

#### Scenario: Các yêu cầu đồng thời
- **WHEN** nhiều yêu cầu chuyển cùng một đăng ký đồng thời
- **THEN** mỗi yêu cầu kiểm tra điều kiện trên trạng thái đã được tuần tự hóa và không để gói với quyền không nhất quán

#### Scenario: Không có gói đích hoặc đăng ký
- **WHEN** đăng ký hoặc gói đích theo mã không tồn tại
- **THEN** API trả `404` và không thay đổi dữ liệu
