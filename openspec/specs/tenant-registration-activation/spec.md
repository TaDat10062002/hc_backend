# tenant-registration-activation Specification

## Purpose

Cho phép SUPERADMIN kích hoạt đăng ký gói của một tenant, ghi thời hạn sử dụng, cấp tài khoản ADMIN và lưu bộ quyền của tenant một cách nhất quán.

## Requirements

### Requirement: Chỉ SUPERADMIN được kích hoạt
`POST /api/v1/tenant-registrations/:id/active` MUST yêu cầu session hợp lệ của user đang `ACTIVE` và có role thực tế `SUPERADMIN`.

#### Scenario: Không có session hoặc tài khoản không hoạt động
- **WHEN** request không có session hợp lệ, user không còn tồn tại hoặc không `ACTIVE`
- **THEN** API trả `401` và không thay đổi dữ liệu

#### Scenario: Role không phải SUPERADMIN
- **WHEN** user đang hoạt động nhưng không có role `SUPERADMIN` gọi API
- **THEN** API trả `403` và không thay đổi dữ liệu

### Requirement: Nhận thời hạn kích hoạt từ client
API MUST nhận ID đăng ký dạng UUID trên URL. Với `HC_PRO`, body MUST gồm `startedAt`, `endedAt` là hai thời điểm ISO 8601 có múi giờ hợp lệ và `startedAt <= endedAt`. Với `HC_FREE`, client gửi `{}` và backend MUST lưu cả hai ngày là `null`; backend MUST xác định gói từ đăng ký sau khi khóa hàng.

#### Scenario: Kích hoạt Free không cần ngày
- **WHEN** SUPERADMIN kích hoạt đăng ký `PENDING/HC_FREE` không gửi ngày
- **THEN** đăng ký chuyển thành `ACTIVE`, cả hai ngày là `null`, ADMIN và quyền được tạo trong cùng transaction

#### Scenario: Kích hoạt với thời hạn hợp lệ
- **WHEN** SUPERADMIN kích hoạt đăng ký với hai thời điểm hợp lệ và `startedAt <= endedAt`
- **THEN** API dùng đúng hai thời điểm đó để kích hoạt

#### Scenario: Dữ liệu đầu vào không hợp lệ
- **WHEN** ID sai định dạng, gói Pro thiếu ngày, ngày gửi lên sai định dạng, không có múi giờ, `startedAt > endedAt` hoặc body có trường ngoài hợp đồng
- **THEN** API trả `400` và không thay đổi dữ liệu

### Requirement: Chỉ kích hoạt đăng ký PENDING
API MUST chỉ chuyển đăng ký `PENDING` sang `ACTIVE` một lần. Đăng ký `PENDING` MUST có cả hai ngày null. Đăng ký `ACTIVE` MUST có cả hai ngày null hoặc có ngày bắt đầu và ngày kết thúc nullable; nếu có ngày kết thúc thì bắt đầu không sau kết thúc. Kích hoạt Pro MUST yêu cầu cả hai ngày. Nâng Pro MUST lưu thời hạn từ body upgrade; hạ Free MUST đặt bắt đầu hiện tại và kết thúc null.

#### Scenario: Kích hoạt lần đầu
- **WHEN** ID trỏ tới đăng ký `PENDING` hợp lệ
- **THEN** đăng ký trở thành `ACTIVE` với hai ngày client cung cấp và `updated_at` được cập nhật

#### Scenario: Kích hoạt lặp
- **WHEN** ID trỏ tới đăng ký đã `ACTIVE`
- **THEN** API trả `409`, không tạo thêm user, không sao chép thêm quyền và không thay đổi thời hạn

#### Scenario: Đăng ký không tồn tại
- **WHEN** ID hợp lệ không trỏ tới đăng ký nào
- **THEN** API trả `404` và không tạo user hay quyền tenant

### Requirement: Tạo tài khoản ADMIN cho tenant
Kích hoạt MUST tạo một user `ACTIVE` gắn với tenant của đăng ký, role `ADMIN`, dùng tên và email hiện tại của tenant. Mật khẩu ban đầu MUST là `123456789`, chỉ lưu dưới dạng băm và không trả bản băm cho client.

#### Scenario: Tạo ADMIN thành công
- **WHEN** đăng ký hợp lệ được kích hoạt và email tenant chưa thuộc user khác
- **THEN** một tài khoản ADMIN được tạo với `tenantId`, `name`, `email`, `role` và `status` tương ứng

#### Scenario: Email đã được dùng
- **WHEN** email tenant đã thuộc một user trong hệ thống
- **THEN** API trả `409`, không tái sử dụng user đó và không kích hoạt đăng ký

### Requirement: Sao chép quyền của gói cho tenant
Kích hoạt MUST lấy mọi quyền thuộc `package_id` của đăng ký qua `package_permissions` và `system_permissions`, rồi lưu bản sao vào `tenant_permissions` theo tenant, gồm `code`, `name`, `description`, `group_code`, `display_order`. Mỗi tenant MUST có tối đa một dòng cho mỗi mã quyền.

#### Scenario: Gói có quyền
- **WHEN** gói của đăng ký có các quyền trong `package_permissions`
- **THEN** `tenant_permissions` của tenant chứa đúng một bản sao cho mỗi quyền đó

#### Scenario: Gói không có quyền
- **WHEN** gói của đăng ký có tập quyền rỗng
- **THEN** kích hoạt vẫn thành công và `tenant_permissions` của tenant rỗng

### Requirement: Kích hoạt là thao tác nguyên tử
Chuyển trạng thái, ghi thời hạn, tạo ADMIN và sao chép quyền MUST cùng thành công hoặc cùng thất bại, kể cả khi có hai request kích hoạt đồng thời.

#### Scenario: Một bước ghi thất bại
- **WHEN** tạo user, ghi quyền hoặc cập nhật đăng ký thất bại
- **THEN** không có thay đổi nào của lần kích hoạt được lưu

#### Scenario: Hai request kích hoạt đồng thời
- **WHEN** hai request cùng kích hoạt một đăng ký `PENDING`
- **THEN** chỉ một request thành công; request còn lại trả `409` và không tạo thêm user hay quyền

### Requirement: Trả dữ liệu để UI hiển thị
Kích hoạt thành công MUST trả `200` với đăng ký đã `ACTIVE`, thông tin gói, danh sách quyền đã lưu và tài khoản ADMIN mới tạo gồm `id`, `name`, `email`, `tenantId`, `role`, `status`, `createdAt`, `updatedAt`, cùng `initialPassword: "123456789"`. Response MUST không chứa `password_hash`.

#### Scenario: UI nhận dữ liệu kích hoạt
- **WHEN** kích hoạt thành công
- **THEN** response chứa `registration` với `startedAt`, `endedAt`, `admin`, `permissions` và mật khẩu ban đầu để UI hiển thị ngay

#### Scenario: API đọc đăng ký sau kích hoạt
- **WHEN** client gọi API xem chi tiết hoặc danh sách đăng ký sau khi kích hoạt
- **THEN** đăng ký có trạng thái và hai thời điểm đã lưu, nhưng các API đọc đó không trả mật khẩu ban đầu

### Requirement: UI hỗ trợ kích hoạt và hiển thị kết quả
Trang quản lý đăng ký tenant MUST cho phép SUPERADMIN kích hoạt đăng ký `PENDING`. UI MUST chỉ cho chọn ngày bắt đầu/kết thúc với `HC_PRO`, đặt giờ phút `00:00` theo múi giờ thiết bị khi gửi API. Với `HC_FREE`, UI MUST ẩn ô ngày và gửi `{}`. Sau khi thành công, UI MUST hiển thị thông tin đăng ký, quyền và ADMIN mới tạo, gồm mật khẩu ban đầu từ response; danh sách MUST phản ánh trạng thái mới. Ngày null MUST hiển thị “Không áp dụng”.

#### Scenario: Kích hoạt trên trang quản lý
- **WHEN** SUPERADMIN chọn hai ngày hợp lệ để kích hoạt đăng ký
- **THEN** UI gửi ID cùng dữ liệu ngày, rồi hiển thị thông tin ADMIN cùng mật khẩu ban đầu và làm mới danh sách

#### Scenario: API từ chối kích hoạt
- **WHEN** API trả lỗi khi kích hoạt
- **THEN** UI hiển thị lỗi, giữ dữ liệu thời hạn đã nhập để người dùng sửa hoặc thử lại và không hiển thị tài khoản thành công
