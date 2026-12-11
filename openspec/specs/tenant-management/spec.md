# tenant-management Specification

## Purpose

Cung cấp API quản trị thông tin và vòng đời tenant cho SUPERADMIN, với danh sách phân trang, xóa mềm và khôi phục mà không mất quan hệ dữ liệu hiện có.

## Requirements

### Requirement: Phân quyền quản lý tenant
Mọi API `/api/v1/tenants` MUST yêu cầu session hợp lệ của tài khoản hiện đang `ACTIVE` và role thực tế là `SUPERADMIN`; hệ thống MUST kiểm tra từ tài khoản hiện tại, không chỉ tin role lưu trong session.

#### Scenario: Session hoặc tài khoản không hợp lệ
- **WHEN** request thiếu session, session không có user hợp lệ, hoặc tài khoản không còn `ACTIVE`
- **THEN** API trả 401 và không thực hiện thao tác

#### Scenario: Tài khoản không phải SUPERADMIN
- **WHEN** tài khoản `ACTIVE` có role khác `SUPERADMIN` hoặc không có role
- **THEN** API trả 403 và không thực hiện thao tác

### Requirement: Tạo tenant
`POST /api/v1/tenants` MUST nhận `name`, `email`, `slug` và `packageId` tùy chọn; tenant mới có trạng thái `ACTIVE`. Tên không được trống; email bắt buộc, đúng định dạng, được chuẩn hóa chữ thường và duy nhất trên mọi tenant kể cả `DELETED`; slug MUST theo định dạng chữ thường, số và dấu gạch nối hiện có. `packageId` phải trỏ đến gói tồn tại nếu được cung cấp.

#### Scenario: Tạo tenant hợp lệ
- **WHEN** SUPERADMIN gửi tên, email và slug hợp lệ, email và slug chưa được sử dụng, `packageId` hợp lệ hoặc bỏ qua
- **THEN** API trả 201 cùng `id`, `name`, `email`, `slug`, `status`, `packageId`, `createdAt`, `updatedAt`; trạng thái là `ACTIVE`

#### Scenario: Slug trùng hoặc dữ liệu không hợp lệ
- **WHEN** slug đã thuộc tenant bất kỳ kể cả tenant `DELETED`
- **THEN** API trả 409 và không tạo tenant

#### Scenario: Email trùng hoặc không hợp lệ
- **WHEN** email bị thiếu, sai định dạng hoặc sau chuẩn hóa đã thuộc tenant bất kỳ kể cả tenant `DELETED`
- **THEN** API trả 400 cho email thiếu hoặc sai định dạng, 409 cho email trùng và không tạo tenant

#### Scenario: Gói không tồn tại
- **WHEN** request cung cấp `packageId` không tham chiếu gói tồn tại
- **THEN** API trả 400 và không tạo tenant

#### Scenario: Tên hoặc slug không hợp lệ
- **WHEN** request thiếu tên hoặc slug, tên chỉ có khoảng trắng, slug sai định dạng hoặc có trường ngoài hợp đồng
- **THEN** API trả 400 và không tạo tenant

### Requirement: Liệt kê tenant có phân trang
`GET /api/v1/tenants` MUST hỗ trợ `page`, `limit`, lọc `status` và tìm `search` trong tên hoặc slug không phân biệt hoa thường. Mặc định danh sách không gồm `DELETED`; lọc `status=DELETED` cho phép xem tenant đã xóa. Kết quả MUST có `items` và `pagination` gồm `page`, `limit`, `total`, `totalPages`, `hasPrevious`, `hasNext`.

#### Scenario: Danh sách mặc định
- **WHEN** SUPERADMIN gọi danh sách không có tham số
- **THEN** API trả trang 1, tối đa 10 tenant chưa xóa, sắp xếp theo `createdAt` giảm dần rồi `id` giảm dần

#### Scenario: Lọc và tìm kiếm kết hợp
- **WHEN** SUPERADMIN gửi `status=DELETED&search=abc&page=2&limit=5`
- **THEN** API trả tối đa 5 tenant đã xóa có tên hoặc slug chứa `abc` ở trang 2 và `total` phản ánh cùng bộ lọc

#### Scenario: Thông tin điều hướng
- **WHEN** một trang danh sách được trả về
- **THEN** `totalPages` bằng số trang theo `total` và `limit`, `hasPrevious` đúng khi `page > 1`, `hasNext` đúng khi `page < totalPages`; trang đầu rỗng có `totalPages=0` và hai cờ bằng `false`

#### Scenario: Tham số phân trang hoặc trạng thái không hợp lệ
- **WHEN** `page` hoặc `limit` không là số nguyên dương, `limit` vượt 100, hoặc `status` không thuộc `ACTIVE`, `INACTIVE`, `DELETED`
- **THEN** API trả 400

### Requirement: Xem chi tiết tenant
`GET /api/v1/tenants/:id` MUST trả thông tin tenant theo ID hợp lệ, bao gồm tenant đã xóa mềm để SUPERADMIN có thể kiểm tra trước khi khôi phục.

#### Scenario: Tenant tồn tại
- **WHEN** SUPERADMIN yêu cầu ID của tenant bất kỳ trạng thái nào
- **THEN** API trả 200 cùng thông tin tenant

#### Scenario: Tenant không tồn tại
- **WHEN** SUPERADMIN yêu cầu ID hợp lệ nhưng không có tenant tương ứng
- **THEN** API trả 404

### Requirement: Cập nhật thông tin tenant
`PUT /api/v1/tenants/:id` MUST thay `name`, `email`, `slug`, `packageId` của tenant chưa xóa và không thay đổi `status`. `name`, `email`, `slug` là bắt buộc; `packageId` có thể là ID gói hoặc null để bỏ liên kết.

#### Scenario: Cập nhật thành công
- **WHEN** SUPERADMIN gửi thông tin hợp lệ cho tenant `ACTIVE` hoặc `INACTIVE`
- **THEN** API trả 200 cùng thông tin mới, giữ nguyên trạng thái và cập nhật `updatedAt`

#### Scenario: Bỏ liên kết gói
- **WHEN** SUPERADMIN gửi `packageId` là null hoặc bỏ qua trong nội dung PUT hợp lệ
- **THEN** tenant không còn liên kết gói

#### Scenario: Tenant đã xóa
- **WHEN** SUPERADMIN cập nhật tenant `DELETED`
- **THEN** API trả 409 và không thay đổi tenant

#### Scenario: Dữ liệu cập nhật không hợp lệ
- **WHEN** tên, email hoặc slug sai định dạng, email hoặc slug trùng tenant khác, `packageId` không tồn tại, hoặc body chứa `status`
- **THEN** API trả 400 cho dữ liệu hoặc gói không hợp lệ, trả 409 cho email hoặc slug trùng, và không thay đổi tenant

#### Scenario: Tenant cần cập nhật không tồn tại
- **WHEN** SUPERADMIN cập nhật ID hợp lệ không có tenant
- **THEN** API trả 404

### Requirement: Đổi trạng thái tenant
`PATCH /api/v1/tenants/:id/status` MUST chỉ nhận `ACTIVE` hoặc `INACTIVE` và chỉ áp dụng cho tenant chưa xóa; route này không sửa tên, slug hoặc gói.

#### Scenario: Đổi trạng thái thành công
- **WHEN** SUPERADMIN gửi một trạng thái hợp lệ cho tenant `ACTIVE` hoặc `INACTIVE`
- **THEN** API trả 200 cùng tenant ở trạng thái yêu cầu và `updatedAt` mới

#### Scenario: Tenant đã xóa hoặc body sai
- **WHEN** tenant đang `DELETED`, body gửi `DELETED` hoặc thêm trường ngoài `status`
- **THEN** API trả 409 cho tenant đã xóa hoặc 400 cho body sai và không thay đổi tenant

### Requirement: Xóa mềm tenant
`DELETE /api/v1/tenants/:id` MUST chuyển tenant `ACTIVE` hoặc `INACTIVE` sang `DELETED`, cập nhật `updatedAt`, giữ hàng tenant, quan hệ user và gói; không xóa cứng.

#### Scenario: Xóa mềm thành công
- **WHEN** SUPERADMIN xóa tenant chưa xóa
- **THEN** API trả 200, tenant chuyển `DELETED` và không còn trong danh sách mặc định

#### Scenario: Xóa lặp hoặc tenant không tồn tại
- **WHEN** tenant đã `DELETED` hoặc ID không tồn tại
- **THEN** API trả 409 cho tenant đã xóa hoặc 404 cho ID không tồn tại; không xóa dữ liệu

### Requirement: Khôi phục tenant
`POST /api/v1/tenants/:id/restore` MUST chuyển tenant `DELETED` về `INACTIVE` và cập nhật `updatedAt`; không tự kích hoạt tenant. Các quan hệ user và gói đã lưu MUST được giữ nguyên.

#### Scenario: Khôi phục thành công
- **WHEN** SUPERADMIN khôi phục tenant `DELETED`
- **THEN** API trả 200 cùng tenant `INACTIVE`, tenant xuất hiện trong danh sách mặc định và giữ các quan hệ trước khi xóa

#### Scenario: Khôi phục tenant chưa xóa hoặc không tồn tại
- **WHEN** tenant đang `ACTIVE`/`INACTIVE` hoặc ID không tồn tại
- **THEN** API trả 409 cho tenant chưa xóa hoặc 404 cho ID không tồn tại và không thay đổi dữ liệu
