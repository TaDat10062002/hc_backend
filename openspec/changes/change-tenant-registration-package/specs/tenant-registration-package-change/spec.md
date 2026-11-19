# Đặc tả thay đổi

## Purpose

Cho phép quản trị viên chuyển gói đăng ký đã kích hoạt giữa HC_FREE và HC_PRO, đồng bộ quyền theo gói đích và hủy đăng ký.

## ADDED Requirements

### Requirement: Hủy đăng ký gói
API `POST /api/v1/tenant-registrations/:id/cancel` MUST yêu cầu session hợp lệ của user `ACTIVE` có role `SUPERADMIN`. Khi hủy, hệ thống MUST đặt `status` thành `CANCELLED` và ghi thời điểm hủy vào `cancelled_at`; MUST giữ nguyên gói, quyền tenant, user và thời hạn. Database MUST có cột `cancelled_at` nullable và hỗ trợ trạng thái `CANCELLED` qua migration.

#### Scenario: Hủy đăng ký
- **WHEN** SUPERADMIN yêu cầu hủy một đăng ký chưa `CANCELLED`
- **THEN** API thành công, trạng thái là `CANCELLED`, `cancelled_at` là thời điểm hủy và các dữ liệu khác được giữ nguyên

#### Scenario: Hủy lặp lại
- **WHEN** SUPERADMIN yêu cầu hủy đăng ký đã `CANCELLED`
- **THEN** API thành công và giữ nguyên `cancelled_at` ban đầu

#### Scenario: Request không hợp lệ hoặc không có quyền
- **WHEN** UUID sai, session không hợp lệ hoặc user không có role `SUPERADMIN`
- **THEN** API trả lần lượt `400`, `401` hoặc `403` và không thay đổi dữ liệu

#### Scenario: Không tìm thấy đăng ký
- **WHEN** ID hợp lệ nhưng đăng ký không tồn tại
- **THEN** API trả `404` và không thay đổi dữ liệu

#### Scenario: Hủy và chuyển gói đồng thời
- **WHEN** các yêu cầu hủy và chuyển gói cùng tác động một đăng ký
- **THEN** chúng được tuần tự hóa; yêu cầu chuyển sau khi hủy bị từ chối vì đăng ký không còn `ACTIVE`

### Requirement: Phân quyền chuyển gói
API chuyển gói MUST yêu cầu session hợp lệ của user `ACTIVE` có role `SUPERADMIN`.

#### Scenario: Không có session hoặc user không hoạt động
- **WHEN** request không có session hợp lệ hoặc user không tồn tại hay không `ACTIVE`
- **THEN** API trả `401` và không thay đổi dữ liệu

#### Scenario: Không có quyền SUPERADMIN
- **WHEN** user hoạt động nhưng không có role `SUPERADMIN` yêu cầu chuyển gói
- **THEN** API trả `403` và không thay đổi dữ liệu

### Requirement: Điều kiện nâng gói
Hệ thống MUST chỉ nâng đăng ký `ACTIVE` từ gói mã `HC_FREE` sang gói mã `HC_PRO`.

#### Scenario: Nâng hợp lệ
- **WHEN** SUPERADMIN yêu cầu nâng đăng ký `ACTIVE` đang ở gói `HC_FREE` và gói `HC_PRO` tồn tại
- **THEN** gói của đăng ký trở thành `HC_PRO`

#### Scenario: Không đủ điều kiện nâng
- **WHEN** trạng thái khác `ACTIVE` hoặc gói hiện tại khác `HC_FREE`
- **THEN** API trả `409` và không thay đổi đăng ký hay quyền tenant

### Requirement: Điều kiện hạ gói
Hệ thống MUST chỉ hạ đăng ký `ACTIVE` từ gói mã `HC_PRO` sang gói mã `HC_FREE` khi số user thuộc tenant có trạng thái `ACTIVE` hoặc `INACTIVE` không vượt `max_users` của gói `HC_FREE`. Không tính user `DELETED`. Đăng ký `PENDING` tiếp tục chỉnh sửa gói bằng luồng hiện có.

#### Scenario: Hạ hợp lệ
- **WHEN** SUPERADMIN yêu cầu hạ đăng ký `ACTIVE` đang ở gói `HC_PRO`, gói `HC_FREE` tồn tại và số user được tính không vượt giới hạn của gói
- **THEN** gói của đăng ký trở thành `HC_FREE`

#### Scenario: Số user vượt giới hạn gói HC_FREE
- **WHEN** số user `ACTIVE` và `INACTIVE` của tenant lớn hơn `max_users` của gói `HC_FREE`
- **THEN** API trả `409`, thông báo cần xóa bớt user và giữ nguyên gói cùng quyền trong `tenant_permissions`

#### Scenario: Số user bằng giới hạn gói HC_FREE
- **WHEN** các điều kiện hạ gói khác thỏa mãn và số user được tính bằng `max_users` của gói `HC_FREE`
- **THEN** hệ thống cho phép hạ gói

#### Scenario: Không đủ điều kiện hạ
- **WHEN** trạng thái khác `ACTIVE` hoặc gói hiện tại khác `HC_PRO`
- **THEN** API trả `409` và không thay đổi đăng ký hay quyền tenant

### Requirement: Đồng bộ quyền khi chuyển gói
Khi chuyển gói thành công, hệ thống MUST thay toàn bộ `tenant_permissions` của tenant bằng bản sao các quyền của gói đích gồm mã, tên, mô tả, nhóm và thứ tự hiển thị. Nếu gói đích không có quyền, tập quyền tenant MUST rỗng.

#### Scenario: Thay quyền khi nâng hoặc hạ
- **WHEN** chuyển gói thành công
- **THEN** quyền tenant khớp tập quyền gói đích và không còn quyền chỉ thuộc tập trước đó

#### Scenario: Gói đích không có quyền
- **WHEN** chuyển sang gói đích có tập quyền rỗng
- **THEN** chuyển gói thành công và tenant không còn quyền nào trong `tenant_permissions`

### Requirement: Chuyển gói nguyên tử và giữ dữ liệu kích hoạt
Việc đổi gói và thay quyền MUST là một thao tác nguyên tử. Chuyển gói MUST giữ nguyên trạng thái, thời hạn, tài khoản ADMIN và luồng kích hoạt hiện có.

#### Scenario: Lỗi trong khi ghi
- **WHEN** bất kỳ bước ghi nào trong chuyển gói thất bại
- **THEN** gói và quyền trước đó được giữ nguyên

#### Scenario: Các yêu cầu đồng thời
- **WHEN** nhiều yêu cầu chuyển cùng một đăng ký đồng thời
- **THEN** mỗi yêu cầu kiểm tra điều kiện trên trạng thái đã được tuần tự hóa và không để gói với quyền không nhất quán

#### Scenario: Không có gói đích hoặc đăng ký
- **WHEN** đăng ký hoặc gói đích theo mã không tồn tại
- **THEN** API trả `404` và không thay đổi dữ liệu

### Requirement: UI chuyển gói
Trang quản lý đăng ký MUST cho SUPERADMIN thao tác nâng với đăng ký `ACTIVE` gói `HC_FREE` và hạ với đăng ký `ACTIVE` gói `HC_PRO`; sau thành công MUST làm mới thông tin gói và hiển thị lỗi khi thất bại.

#### Scenario: Chuyển gói trên trang quản lý
- **WHEN** SUPERADMIN thực hiện thao tác phù hợp và API thành công
- **THEN** danh sách hiển thị gói mới

#### Scenario: Điều kiện thay đổi trước khi gửi
- **WHEN** API từ chối thao tác do dữ liệu không còn đủ điều kiện
- **THEN** UI hiển thị lỗi và không báo thành công
