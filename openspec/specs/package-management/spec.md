# package-management Specification

## Purpose

Cung cấp khả năng quản lý gói Helpcenter và lưu tập quyền, giới hạn người dùng làm cơ sở cho tenant sử dụng gói.

## Requirements

### Requirement: Truy cập quản lý gói
Các API quản lý gói MUST yêu cầu session hợp lệ của tài khoản ACTIVE có role SUPERADMIN được cấp rõ ràng.

#### Scenario: Không đủ điều kiện truy cập
- **WHEN** request thiếu session hợp lệ, tài khoản không tồn tại hoặc không ACTIVE
- **THEN** API trả 401 và không thực hiện thao tác

#### Scenario: Không phải SUPERADMIN
- **WHEN** tài khoản ACTIVE có role khác SUPERADMIN hoặc không có role gọi API
- **THEN** API trả 403 và không thực hiện thao tác

### Requirement: Tạo gói cùng các quyền
`POST /api/v1/packages` MUST tạo gói với mã duy nhất, tên, mô tả tùy chọn, giới hạn người dùng là số nguyên dương và các mã quyền được chọn. Các mã quyền MUST tồn tại và không trùng trong request; thao tác tạo gói và liên kết quyền MUST thành công hoặc thất bại cùng nhau.

#### Scenario: Tạo gói thành công
- **WHEN** SUPERADMIN gửi dữ liệu hợp lệ và mã gói chưa tồn tại
- **THEN** API trả 201 cùng gói và các mã quyền đã lưu

#### Scenario: Quyền không hợp lệ
- **WHEN** request chứa mã quyền không tồn tại hoặc lặp lại
- **THEN** API trả 400 và không lưu gói hoặc liên kết nào

#### Scenario: Mã gói trùng
- **WHEN** request dùng mã đã tồn tại
- **THEN** API trả 409 và không tạo gói

### Requirement: Giới hạn người dùng của gói
Mỗi gói MUST lưu giới hạn tối đa người dùng của một tenant như thông số cấu hình. FREE có giá trị dự kiến 5, PRO 15 và ULTRA 25; SUPERADMIN nhập giá trị và chọn quyền khi tạo gói. Change này không thực thi giới hạn khi tạo user.

#### Scenario: Xem giới hạn của gói
- **WHEN** SUPERADMIN xem gói đã được tạo với giới hạn 15
- **THEN** API trả `maxUsers` bằng 15

### Requirement: Liệt kê gói có phân trang và tìm theo mã hoặc tên
`GET /api/v1/packages` MUST hỗ trợ `page`, `limit`, lọc `status` và tìm `search` theo chuỗi con trong mã hoặc tên gói, không phân biệt hoa thường. Kết quả MUST có danh sách và `pagination` gồm `page`, `limit`, `total`, `totalPages`, `hasPrevious`, `hasNext`; các bộ lọc kết hợp với nhau. `hasPrevious` MUST bằng `true` khi `page > 1`; `hasNext` MUST bằng `true` khi `page < totalPages`. Khi không có kết quả, `totalPages` bằng 0 và cả hai cờ bằng `false` ở trang đầu.

#### Scenario: Tìm gói theo mã hoặc tên và trạng thái
- **WHEN** SUPERADMIN tìm `search=pro` và `status=ACTIVE`
- **THEN** API chỉ trả các gói ACTIVE có mã hoặc tên chứa `pro` không phân biệt hoa thường, trong trang được yêu cầu

#### Scenario: Tham số không hợp lệ
- **WHEN** trang, kích thước trang hoặc trạng thái không hợp lệ
- **THEN** API trả 400

#### Scenario: Điều hướng giữa các trang
- **WHEN** SUPERADMIN xem trang giữa của danh sách có nhiều trang
- **THEN** `hasPrevious` và `hasNext` đều bằng `true`; ở trang đầu `hasPrevious` bằng `false`, ở trang cuối `hasNext` bằng `false`

### Requirement: Xem chi tiết gói
`GET /api/v1/packages/:id` MUST trả thông tin gói, giới hạn người dùng và danh sách mã quyền đã chọn.

#### Scenario: Gói không tồn tại
- **WHEN** SUPERADMIN yêu cầu ID hợp lệ nhưng không có gói tương ứng
- **THEN** API trả 404

### Requirement: Cập nhật toàn bộ gói chưa được sử dụng
`PUT /api/v1/packages/:id` MUST thay toàn bộ nội dung và bộ quyền của gói chỉ khi gói đang INACTIVE và không có tenant nào tham chiếu. Thao tác MUST nguyên tử, bảo đảm điều kiện này khi có request đồng thời và giữ trạng thái INACTIVE. Đổi trạng thái dùng route riêng.

#### Scenario: Cập nhật gói INACTIVE chưa được sử dụng
- **WHEN** SUPERADMIN gửi `code`, `name`, `maxUsers` và `permissionCodes` hợp lệ cho gói INACTIVE không có tenant tham chiếu; `description` có thể gửi kèm
- **THEN** API trả 200 cùng thông tin mới, bộ mã quyền mới thay thế hoàn toàn bộ cũ và trạng thái vẫn INACTIVE

#### Scenario: Chuẩn hóa mã khi cập nhật
- **WHEN** SUPERADMIN gửi mã gói có khoảng trắng đầu/cuối hoặc chữ thường
- **THEN** API trim, chuyển mã thành chữ hoa và bảo đảm mã sau chuẩn hóa là duy nhất như khi tạo

#### Scenario: Xóa mô tả và toàn bộ quyền
- **WHEN** request hợp lệ bỏ qua `description` hoặc gửi null và gửi `permissionCodes` là mảng rỗng
- **THEN** API xóa mô tả và các liên kết quyền của gói, nhưng giữ quyền gốc trong danh mục

#### Scenario: Không đủ điều kiện cập nhật
- **WHEN** gói đang ACTIVE hoặc có ít nhất một tenant tham chiếu, kể cả tenant không ACTIVE
- **THEN** API trả 409 và giữ nguyên nội dung, trạng thái cùng các liên kết quyền

#### Scenario: ID không tồn tại
- **WHEN** SUPERADMIN cập nhật ID hợp lệ nhưng không có gói tương ứng
- **THEN** API trả 404

#### Scenario: Dữ liệu cập nhật không hợp lệ
- **WHEN** request thiếu trường bắt buộc, chứa trường ngoài hợp đồng, giới hạn không dương, mã quyền trùng hoặc không tồn tại
- **THEN** API trả 400 và không thay đổi gói hay liên kết quyền

#### Scenario: Mã gói cập nhật trùng
- **WHEN** mã đã chuẩn hóa trùng mã của gói khác
- **THEN** API trả 409 và không thay đổi gói hay liên kết quyền

#### Scenario: Đổi trạng thái hoặc gắn tenant đồng thời với cập nhật
- **WHEN** một request kích hoạt gói hoặc gắn tenant vào gói diễn ra đồng thời với yêu cầu cập nhật
- **THEN** hệ thống chỉ cập nhật nếu điều kiện INACTIVE và không có tenant tham chiếu được bảo đảm trong transaction; không để gói ACTIVE hoặc đang được tenant sử dụng bị cập nhật nội dung sau khi thao tác kia hoàn tất trước

### Requirement: Thay đổi trạng thái gói
`PATCH /api/v1/packages/:id/status` MUST chỉ nhận trạng thái `ACTIVE` hoặc `INACTIVE`. Route này không sửa thông tin, giới hạn hay quyền của gói.

#### Scenario: Đổi trạng thái
- **WHEN** SUPERADMIN gửi trạng thái hợp lệ cho gói tồn tại
- **THEN** API cập nhật trạng thái và trả thông tin gói

#### Scenario: Gửi trường không được phép
- **WHEN** request đổi trạng thái có thêm tên, giới hạn hoặc quyền
- **THEN** API trả 400 và không thay đổi gói

#### Scenario: Gọi PATCH sửa nội dung
- **WHEN** client gọi PATCH trực tiếp vào `/api/v1/packages/:id`
- **THEN** không có nội dung hay quyền nào của gói bị sửa

### Requirement: Xóa cứng gói không hoạt động và không có tenant sử dụng
`DELETE /api/v1/packages/:id` MUST chỉ xóa cứng gói INACTIVE khi không có tenant nào tham chiếu gói. Hệ thống MUST xóa các liên kết quyền của gói và giữ các quyền gốc. Điều kiện xóa MUST được bảo đảm khi có request đồng thời.

#### Scenario: Xóa gói INACTIVE
- **WHEN** SUPERADMIN xóa gói INACTIVE không có tenant nào tham chiếu
- **THEN** gói và các liên kết quyền của nó bị xóa, còn danh mục quyền gốc không thay đổi

#### Scenario: Không xóa gói ACTIVE
- **WHEN** SUPERADMIN xóa gói ACTIVE
- **THEN** API trả 409 và giữ nguyên gói cùng liên kết

#### Scenario: Gói có tenant sử dụng
- **WHEN** SUPERADMIN xóa gói INACTIVE có ít nhất một tenant tham chiếu, kể cả tenant không ACTIVE
- **THEN** API trả 409 và giữ nguyên gói, quan hệ tenant và các liên kết quyền

#### Scenario: Gán tenant đồng thời với xóa
- **WHEN** một thao tác gắn tenant vào gói xảy ra đồng thời với yêu cầu xóa gói
- **THEN** hệ thống không để tồn tại tenant tham chiếu đến gói đã xóa

### Requirement: Mã lỗi nghiệp vụ package ổn định
Các nhánh lỗi nghiệp vụ hiện có của module package MUST bổ sung trường chuỗi `code` ở cấp cao nhất của response theo mẫu auth và danh mục trong `design.md`. Phần bổ sung MUST chỉ thực hiện trên BE, giữ nguyên HTTP status, message, các trường response hiện có và logic nghiệp vụ core; FE ánh xạ thông báo ở đợt sau.

#### Scenario: Response có mã lỗi ở cấp cao nhất
- **WHEN** một nhánh lỗi nghiệp vụ package trong danh mục của thiết kế phát sinh
- **THEN** response có dạng `{ success: false, data: null, message, code }`, với `code` đúng danh mục, HTTP status và message giữ nguyên; không đặt mã trong `data`

#### Scenario: Giữ nguyên logic nghiệp vụ core
- **WHEN** bổ sung mã lỗi vào các nhánh hiện có
- **THEN** điều kiện và thứ tự kiểm tra, phân quyền, chuẩn hóa dữ liệu, truy vấn, transaction, khóa, rollback, cache và hành vi xóa đơn/xóa hàng loạt giữ nguyên; không thêm truy vấn hoặc tách điều kiện nghiệp vụ chỉ để phân loại lỗi chi tiết hơn

#### Scenario: Trùng mã gói
- **WHEN** tạo hoặc cập nhật gặp lỗi Prisma `P2002` vốn đang được ánh xạ thành lỗi trùng mã gói
- **THEN** API trả 409 với `code` là `PACKAGE_CODE_ALREADY_EXISTS` và giữ nguyên hành vi thất bại/rollback hiện có

#### Scenario: Quyền không tồn tại
- **WHEN** kiểm tra trước khi tạo/cập nhật phát hiện mã quyền không tồn tại, hoặc thao tác gặp `P2003` trong nhánh xử lý quyền hiện có
- **THEN** API trả 400 với cùng `code` là `PACKAGE_PERMISSION_NOT_FOUND` cho cả hai nguồn lỗi

#### Scenario: Phân trang bị service từ chối
- **WHEN** dữ liệu qua validation DTO nhưng bị nhánh kiểm tra số nguyên an toàn, giới hạn kích thước trang hoặc độ lệch phân trang hiện có tại service từ chối
- **THEN** API trả 400 với `code` là `PACKAGE_INVALID_PAGINATION`, không thay đổi điều kiện kiểm tra

#### Scenario: Không tìm thấy gói
- **WHEN** nhánh không tìm thấy gói hiện có phát sinh khi xem chi tiết, cập nhật, đổi trạng thái hoặc xóa đơn, kể cả `P2025` hiện được bắt khi đổi trạng thái
- **THEN** API trả 404 với `code` là `PACKAGE_NOT_FOUND`

#### Scenario: Gói đang được sử dụng
- **WHEN** ngừng hoạt động gói gặp nhánh `in_use`, hoặc xóa đơn/xóa hàng loạt gặp `P2003` hiện được ánh xạ thành lỗi gói có đăng ký tenant
- **THEN** API trả 409 với `code` là `PACKAGE_IN_USE` và giữ nguyên message tương ứng của từng nhánh

#### Scenario: Không đủ điều kiện sửa hoặc xóa đơn
- **WHEN** cập nhật gặp nhánh `conflict`, hoặc xóa đơn không xóa được nhưng gói vẫn tồn tại theo kiểm tra hiện có
- **THEN** API trả 409 với `PACKAGE_UPDATE_NOT_ALLOWED` hoặc `PACKAGE_DELETE_NOT_ALLOWED` tương ứng; không thêm truy vấn để tách riêng nguyên nhân ACTIVE và có đăng ký

#### Scenario: Xung đột đồng thời
- **WHEN** cập nhật nội dung hoặc đổi trạng thái gặp `P2034` trong nhánh đã được xử lý hiện tại
- **THEN** API trả 409 với `code` là `PACKAGE_CONCURRENT_MODIFICATION`, không bổ sung cơ chế thử lại hoặc thay đổi transaction

#### Scenario: Giữ nguyên lỗi validation và truy cập
- **WHEN** request bị validation DTO, kiểm tra UUID hoặc xác thực/phân quyền từ chối
- **THEN** API giữ nguyên HTTP status và cấu trúc lỗi hiện có; validation DTO tiếp tục dùng `data.errors`, mã quyền trùng trong DTO không bị gán `PACKAGE_PERMISSION_NOT_FOUND`, và lỗi 401/403 không bị gán mã package

#### Scenario: Giữ nguyên kết quả xóa hàng loạt
- **WHEN** xóa hàng loạt gặp ID thiếu, gói ACTIVE hoặc có đăng ký và repository không phát sinh exception
- **THEN** API vẫn bỏ qua các gói đó và trả thành công cùng `count` thực tế, kể cả 0; không chuyển chúng thành lỗi nghiệp vụ

#### Scenario: Lỗi hệ thống và response thành công
- **WHEN** thao tác thành công hoặc phát sinh lỗi ngoài các nhánh nghiệp vụ đã được nhận diện
- **THEN** hệ thống giữ cơ chế xử lý hiện có; không thêm mã package vào response thành công hoặc lỗi 5xx, không để lộ mã Prisma hoặc chi tiết nội bộ
