# tenant-registration-management Specification

## Purpose

Quản lý yêu cầu đăng ký gói của tenant để SUPERADMIN có thể ghi nhận, xem và điều chỉnh yêu cầu đang chờ trước khi triển khai quy trình kích hoạt.

## Requirements

### Requirement: Phân quyền quản lý đăng ký
Mọi API `/api/v1/tenant-registrations` MUST yêu cầu session hợp lệ của tài khoản hiện đang `ACTIVE` và có role thực tế `SUPERADMIN`.

#### Scenario: Thiếu session hoặc tài khoản không hoạt động
- **WHEN** request thiếu session hợp lệ, tài khoản không tồn tại hoặc không `ACTIVE`
- **THEN** API trả `401` và không thực hiện thao tác

#### Scenario: Không phải SUPERADMIN
- **WHEN** tài khoản `ACTIVE` không có role `SUPERADMIN` gọi API
- **THEN** API trả `403` và không thực hiện thao tác

### Requirement: Tạo đăng ký đang chờ
`POST /api/v1/tenant-registrations` MUST nhận `tenantId` và `packageId` là UUID của tenant và gói tồn tại, tạo đăng ký với trạng thái `PENDING`. Quan hệ tenant–gói MUST chỉ được lưu trong `tenant_registrations`.

#### Scenario: Tạo thành công
- **WHEN** SUPERADMIN gửi `tenantId` chưa có đăng ký và `packageId` hợp lệ
- **THEN** API trả `201` cùng đăng ký `PENDING` và thông tin gói

#### Scenario: Tenant hoặc gói không hợp lệ
- **WHEN** `tenantId` hoặc `packageId` thiếu, sai định dạng hoặc không trỏ tới bản ghi tồn tại, hoặc body chứa trường ngoài hợp đồng
- **THEN** API trả `400` và không tạo đăng ký

### Requirement: Mỗi tenant chỉ có một đăng ký
Hệ thống MUST giới hạn tối đa một bản ghi đăng ký cho mỗi tenant, không phụ thuộc gói hoặc trạng thái, kể cả khi các request tạo diễn ra đồng thời.

#### Scenario: Đăng ký lại cùng gói hoặc gói khác
- **WHEN** SUPERADMIN tạo đăng ký cho tenant đã có bản ghi đăng ký `PENDING` hoặc `ACTIVE`
- **THEN** API trả `409`, giữ nguyên đăng ký đã có và không tạo bản ghi mới

#### Scenario: Tạo đồng thời
- **WHEN** hai request tạo đăng ký cho cùng tenant diễn ra đồng thời
- **THEN** chỉ một request có thể tạo bản ghi; request còn lại trả `409`

### Requirement: Xem đăng ký cùng thông tin gói
`GET /api/v1/tenant-registrations` MUST trả danh sách phân trang; `GET /api/v1/tenant-registrations/:id` MUST trả một đăng ký. Mỗi mục MUST có `id`, `tenantId`, `tenantEmail`, `packageId`, `status`, `createdAt`, `updatedAt` và đối tượng `package` gồm `id`, `code`, `name`, `description`, `maxUsers`. `tenantEmail` là email hiện tại của tenant.

#### Scenario: Xem danh sách
- **WHEN** SUPERADMIN gọi danh sách với `page`, `limit`, `tenantId` hoặc `status` hợp lệ, hoặc không gửi bộ lọc
- **THEN** API trả `items` theo `createdAt` giảm dần rồi `id` giảm dần cùng `pagination` gồm `page`, `limit`, `total`, `totalPages`, `hasPrevious`, `hasNext`; mỗi mục có email tenant và đủ thông tin gói

#### Scenario: Bộ lọc hoặc phân trang không hợp lệ
- **WHEN** `page` hoặc `limit` không là số nguyên dương, `limit` vượt 100, `tenantId` không là UUID hoặc `status` không thuộc `PENDING`, `ACTIVE`
- **THEN** API trả `400`

#### Scenario: Xem chi tiết
- **WHEN** SUPERADMIN yêu cầu ID đăng ký tồn tại
- **THEN** API trả `200` cùng đăng ký, email tenant và đầy đủ thông tin gói

#### Scenario: Email tenant thay đổi
- **WHEN** email của tenant được cập nhật hợp lệ sau lúc tạo đăng ký và SUPERADMIN xem lại đăng ký
- **THEN** API trả `tenantEmail` hiện tại của tenant

#### Scenario: ID không tồn tại
- **WHEN** SUPERADMIN yêu cầu ID hợp lệ nhưng không có đăng ký tương ứng
- **THEN** API trả `404`

### Requirement: Đổi gói của đăng ký đang chờ
`PUT /api/v1/tenant-registrations/:id` MUST chỉ nhận `packageId` của gói tồn tại và chỉ thay gói khi đăng ký đang `PENDING`; không thay tenant hoặc trạng thái.

#### Scenario: Đổi gói thành công
- **WHEN** SUPERADMIN gửi `packageId` hợp lệ cho đăng ký `PENDING`
- **THEN** API trả `200` cùng `packageId`, thông tin gói mới và `updatedAt` đã cập nhật; trạng thái vẫn `PENDING`

#### Scenario: Đăng ký đã ACTIVE
- **WHEN** SUPERADMIN đổi gói cho đăng ký `ACTIVE`
- **THEN** API trả `409` và giữ nguyên đăng ký

#### Scenario: Gói hoặc body không hợp lệ
- **WHEN** `packageId` không tồn tại, sai định dạng, bị thiếu hoặc body chứa trường ngoài hợp đồng
- **THEN** API trả `400` và không thay đổi đăng ký

#### Scenario: ID đăng ký không tồn tại
- **WHEN** SUPERADMIN đổi gói cho ID hợp lệ nhưng không tồn tại
- **THEN** API trả `404`

### Requirement: Xóa cứng đăng ký đang chờ
`DELETE /api/v1/tenant-registrations/:id` MUST chỉ xóa cứng bản ghi `PENDING`; thao tác không xóa tenant hoặc gói.

#### Scenario: Xóa thành công
- **WHEN** SUPERADMIN xóa đăng ký `PENDING`
- **THEN** API trả `200`, bản ghi bị xóa và tenant có thể tạo đăng ký mới

#### Scenario: Đăng ký đã ACTIVE
- **WHEN** SUPERADMIN xóa đăng ký `ACTIVE`
- **THEN** API trả `409` và giữ nguyên bản ghi

#### Scenario: ID đăng ký không tồn tại
- **WHEN** SUPERADMIN xóa ID hợp lệ nhưng không có đăng ký
- **THEN** API trả `404`

### Requirement: Giữ gói đang được đăng ký
Hệ thống MUST không xóa hoặc sửa nội dung và bộ quyền của gói khi còn bất kỳ đăng ký nào tham chiếu đến gói đó, kể cả đăng ký `PENDING`.

#### Scenario: Xóa gói còn được đăng ký
- **WHEN** SUPERADMIN xóa một gói `INACTIVE` còn được một đăng ký tham chiếu
- **THEN** API gói trả `409`, giữ nguyên gói và đăng ký

#### Scenario: Sửa gói còn được đăng ký
- **WHEN** SUPERADMIN sửa nội dung hoặc bộ quyền của gói `INACTIVE` còn được một đăng ký tham chiếu
- **THEN** API gói trả `409`, giữ nguyên gói và đăng ký

### Requirement: Quan hệ gói chỉ ở bảng đăng ký
Hệ thống MUST xóa `tenants.package_id` và MUST không nhận hoặc trả `packageId` tại các API `/api/v1/tenants`; API đăng ký là nơi tạo và đổi quan hệ tenant–gói.

#### Scenario: Tạo hoặc cập nhật thông tin tenant
- **WHEN** SUPERADMIN tạo hoặc cập nhật tenant chỉ với các trường thông tin tenant hợp lệ
- **THEN** API hoạt động như trước và response không có `packageId`

#### Scenario: Gửi packageId qua API tenant
- **WHEN** SUPERADMIN gửi `packageId` trong body tạo hoặc cập nhật tenant
- **THEN** API trả `400` và không thay đổi tenant hoặc đăng ký

#### Scenario: Xóa mềm và khôi phục tenant
- **WHEN** SUPERADMIN xóa mềm hoặc khôi phục tenant đã có đăng ký
- **THEN** bản ghi đăng ký và quan hệ gói của tenant được giữ nguyên

### Requirement: Đăng ký mới ở trạng thái chờ
Tạo hoặc đổi gói của đăng ký MUST giữ trạng thái `PENDING`; việc chuyển sang `ACTIVE` chỉ thực hiện qua thao tác kích hoạt. Hệ thống MUST NOT cung cấp API đăng ký public.

#### Scenario: Tạo và chỉnh sửa đăng ký
- **WHEN** SUPERADMIN tạo hoặc đổi gói của đăng ký `PENDING`
- **THEN** trạng thái đăng ký vẫn `PENDING` và quan hệ tenant–gói chỉ nằm trong `tenant_registrations`
