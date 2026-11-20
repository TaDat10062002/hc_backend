# Đặc tả quản lý user của tenant

## Purpose

Cho SUPERADMIN quản lý tài khoản thuộc mọi tenant, hỗ trợ mật khẩu và vòng đời tài khoản, đồng thời bảo đảm hạn mức người dùng của gói và tính duy nhất của ADMIN hoạt động.

## ADDED Requirements

### Requirement: Phân quyền và phạm vi tenant user
Mọi API /api/v1/users MUST yêu cầu session hợp lệ và tài khoản hiện tại ACTIVE có role SUPERADMIN. Module MUST chỉ quản lý tài khoản có tenant và không mang role SUPERADMIN; không cho cấp role SUPERADMIN qua module này.

#### Scenario: Truy cập không hợp lệ
- **WHEN** request thiếu session, tài khoản không tồn tại hoặc không ACTIVE
- **THEN** API trả 401 và không thực hiện thao tác

#### Scenario: Thiếu quyền quản trị
- **WHEN** tài khoản ACTIVE không có role SUPERADMIN
- **THEN** API trả 403

#### Scenario: Tài khoản ngoài phạm vi
- **WHEN** yêu cầu chi tiết hoặc thao tác trên tài khoản không có tenant hoặc có role SUPERADMIN
- **THEN** API trả 404 và không thay đổi tài khoản; danh sách không chứa các tài khoản này

### Requirement: Tạo user trong tenant
POST /api/v1/users MUST nhận name, email, password, tenant_id và role ADMIN hoặc EDITOR; tạo user ACTIVE. Tên MUST được trim và không rỗng; email MUST được trim, hạ chữ và hợp lệ; mật khẩu MUST dài 10–128 ký tự. Email MUST duy nhất toàn hệ thống, kể cả user DELETED. Response MUST không chứa mật khẩu hoặc password_hash.

#### Scenario: Tạo thành công
- **WHEN** dữ liệu hợp lệ, tenant đủ điều kiện tiếp nhận, còn suất và không vi phạm ADMIN ACTIVE
- **THEN** API trả 201 với id, name, email, avatar_url, tenant_id, role, status, createdAt và updatedAt

#### Scenario: Email đã được sử dụng
- **WHEN** email sau chuẩn hóa đã thuộc tài khoản khác, kể cả đã xóa mềm
- **THEN** API trả 409 và không tạo user

#### Scenario: Dữ liệu không hợp lệ
- **WHEN** thiếu trường bắt buộc, sai UUID/email/role/mật khẩu, tên rỗng hoặc gửi trường không được phép
- **THEN** API trả 400 và không ghi dữ liệu

### Requirement: Điều kiện tenant tiếp nhận user
Tạo, chuyển user vào và khôi phục MUST chỉ được phép khi tenant đích tồn tại, ACTIVE, có đăng ký ACTIVE và gói tham chiếu tồn tại. Tenant không tồn tại MUST trả 404; tenant không ACTIVE, thiếu đăng ký, đăng ký PENDING hoặc thiếu gói MUST trả 409. Không tự gán gói hoặc kích hoạt đăng ký.

#### Scenario: Tenant hoặc đăng ký không đủ điều kiện
- **WHEN** tenant INACTIVE/DELETED hoặc chưa có đăng ký ACTIVE
- **THEN** cả tạo, chuyển vào và khôi phục bị từ chối, dữ liệu trước thao tác được giữ nguyên

### Requirement: Hạn mức user của tenant
Tạo, chuyển vào và khôi phục MUST kiểm tra số user sau thao tác không vượt max_users của gói hiện tại từ đăng ký tenant. Số lượng MUST gồm mọi user ACTIVE và INACTIVE của tenant, kể cả ADMIN, không tính DELETED. Vượt hạn mức MUST trả 409 với thông báo rõ lý do; không tự xóa hoặc vô hiệu hóa user.

#### Scenario: Tenant vừa đủ hạn mức
- **WHEN** tenant có 9 user được tính và max_users là 10
- **THEN** cho phép thêm một user nếu các điều kiện khác thỏa mãn

#### Scenario: Tenant đầy hoặc đang vượt hạn mức
- **WHEN** tenant đã có số user được tính lớn hơn hoặc bằng max_users và thao tác sẽ thêm một user được tính
- **THEN** API trả 409 và không tạo, chuyển vào hoặc khôi phục user

#### Scenario: Đổi trạng thái không tăng số lượng
- **WHEN** đổi ACTIVE sang INACTIVE hoặc ngược lại, hoặc chỉ sửa thông tin/role trong cùng tenant
- **THEN** không tính thêm một suất; vẫn kiểm tra ràng buộc ADMIN ACTIVE khi cần

### Requirement: ADMIN ACTIVE duy nhất trong tenant
Mỗi tenant MUST có tối đa một ADMIN ACTIVE. Tạo ADMIN ACTIVE, đổi role của user ACTIVE sang ADMIN, kích hoạt ADMIN INACTIVE và khôi phục ADMIN DELETED MUST kiểm tra không có ADMIN ACTIVE khác trong tenant; vi phạm MUST trả 409. ADMIN INACTIVE hoặc DELETED MUST không chiếm suất ADMIN ACTIVE.

#### Scenario: Tạo ADMIN thay thế
- **WHEN** ADMIN trước đó INACTIVE hoặc DELETED và các điều kiện tạo user khác thỏa mãn
- **THEN** cho phép tạo ADMIN ACTIVE mới

#### Scenario: Khôi phục hoặc kích hoạt ADMIN cũ
- **WHEN** tenant đã có ADMIN ACTIVE khác
- **THEN** API trả 409 và giữ trạng thái của ADMIN cũ

#### Scenario: Chỉnh sửa ADMIN hiện tại
- **WHEN** ADMIN ACTIVE duy nhất được sửa thông tin và vẫn giữ role ADMIN
- **THEN** không coi chính user đó là ADMIN trùng

### Requirement: Danh sách và chi tiết user
GET /api/v1/users MUST hỗ trợ page, limit, search theo tên hoặc email không phân biệt hoa thường, status và tenant_id. Mặc định MUST lấy trang 1, limit 10, loại DELETED và sắp xếp created_at DESC rồi id DESC. GET /api/v1/users/:id MUST trả chi tiết trong phạm vi, kể cả DELETED; ID không tồn tại MUST trả 404.

#### Scenario: Các bộ lọc kết hợp
- **WHEN** gửi search, status và tenant_id cùng phân trang
- **THEN** items và tổng số lượng phản ánh đồng thời mọi bộ lọc; response có pagination gồm page, limit, total, totalPages, hasPrevious và hasNext

#### Scenario: Xem user đã xóa
- **WHEN** gửi status=DELETED
- **THEN** danh sách chỉ chứa user DELETED phù hợp các bộ lọc còn lại

#### Scenario: Phân trang không hợp lệ
- **WHEN** page/limit không là số nguyên dương, limit vượt 100, offset không an toàn, status hoặc tenant_id sai định dạng
- **THEN** API trả 400

### Requirement: Lọc ngày tạo và cập nhật
Danh sách user MUST hỗ trợ created_from, created_to, updated_from và updated_to dưới dạng ngày YYYY-MM-DD. Ngày MUST được hiểu theo Asia/Ho_Chi_Minh, gồm trọn ngày đầu và cuối; các bộ lọc MUST kết hợp bằng AND. Ngày sai hoặc khoảng từ lớn hơn đến MUST trả 400.

#### Scenario: Lọc trọn một ngày
- **WHEN** created_from và created_to cùng là 2026-11-20
- **THEN** chỉ trả user tạo từ 00:00 ngày đó đến trước 00:00 ngày kế tiếp theo Asia/Ho_Chi_Minh

#### Scenario: Khoảng một phía
- **WHEN** chỉ cung cấp updated_from hoặc updated_to
- **THEN** chỉ áp dụng cận được cung cấp và giữ các bộ lọc còn lại

### Requirement: Cập nhật thông tin và role
PATCH /api/v1/users/:id MUST cho sửa các trường được gửi trong name, email, avatar_url, role ADMIN/EDITOR và tenant_id của user chưa xóa. Role và tenant mới MUST chịu các ràng buộc liên quan. Không cho sửa status, password hoặc email_verified_at qua API này. Thành công MUST cập nhật updated_at; user DELETED MUST trả 409.

#### Scenario: Sửa một phần thông tin
- **WHEN** gửi name hợp lệ và không gửi các trường còn lại
- **THEN** chỉ tên và updated_at thay đổi, trả thông tin user mới

#### Scenario: Email hoặc role không hợp lệ
- **WHEN** email trùng tài khoản khác hoặc role ngoài ADMIN/EDITOR
- **THEN** trả 409 cho email trùng hoặc 400 cho role sai và không cập nhật một phần

### Requirement: Chuyển user giữa các tenant
Thay tenant_id MUST chỉ cho phép khi role hiện tại của user không phải ADMIN. Tenant đích MUST khác tenant nguồn và đủ điều kiện tiếp nhận cùng hạn mức. Không cho đồng thời hạ role ADMIN và chuyển tenant trong cùng request. Nếu đồng thời đổi role của user không phải ADMIN sang ADMIN, MUST kiểm tra ADMIN ACTIVE tại tenant đích. Chuyển MUST nguyên tử và giữ trạng thái hiện tại của user.

#### Scenario: Chuyển EDITOR thành công
- **WHEN** EDITOR ACTIVE hoặc INACTIVE được chuyển sang tenant đủ điều kiện và còn suất
- **THEN** tenant_id đổi sang tenant đích, tenant nguồn giảm một user được tính, tenant đích tăng một

#### Scenario: Cố chuyển ADMIN
- **WHEN** user đang là ADMIN, kể cả request đồng thời yêu cầu hạ role
- **THEN** API trả 409 và không thay đổi role hoặc tenant

#### Scenario: Gửi lại tenant hiện tại
- **WHEN** tenant_id được gửi bằng tenant hiện tại
- **THEN** không coi đây là chuyển tenant và không tính thêm suất

### Requirement: Đổi trạng thái và xóa mềm
PATCH /api/v1/users/:id/status MUST nhận ACTIVE hoặc INACTIVE cho user chưa xóa; DELETE /api/v1/users/:id MUST chuyển sang DELETED. Mọi thao tác thành công MUST cập nhật updated_at và giữ dữ liệu liên kết. User DELETED MUST không được sửa trạng thái qua route status; thao tác trên trạng thái không phù hợp MUST trả 409.

#### Scenario: Xóa mềm
- **WHEN** xóa user ACTIVE hoặc INACTIVE
- **THEN** user chuyển DELETED, không còn trong danh sách mặc định và không chiếm hạn mức

#### Scenario: Kích hoạt ADMIN
- **WHEN** chuyển ADMIN INACTIVE sang ACTIVE
- **THEN** chỉ thành công nếu tenant chưa có ADMIN ACTIVE khác

### Requirement: Khôi phục user về ACTIVE
POST /api/v1/users/:id/restore MUST chỉ áp dụng cho DELETED, chuyển thẳng về ACTIVE, giữ tenant và role, cập nhật updated_at. Thao tác MUST kiểm tra điều kiện tenant, đăng ký gói, hạn mức và ADMIN ACTIVE duy nhất. User chưa xóa MUST trả 409; không tìm thấy MUST trả 404.

#### Scenario: Khôi phục đủ điều kiện
- **WHEN** user DELETED thuộc tenant ACTIVE có đăng ký ACTIVE, còn suất và không trùng ADMIN ACTIVE
- **THEN** trả 200, user ACTIVE và xuất hiện trong danh sách mặc định

#### Scenario: Khôi phục không đủ điều kiện
- **WHEN** tenant/gói không đủ điều kiện, hết suất hoặc trùng ADMIN ACTIVE
- **THEN** trả 409, user vẫn DELETED và không thay đổi dữ liệu khác

### Requirement: Đặt lại mật khẩu hỗ trợ user
PATCH /api/v1/users/:id/password MUST cho SUPERADMIN đặt newPassword dài 10–128 ký tự cho user ACTIVE hoặc INACTIVE mà không cần mật khẩu cũ. MUST chỉ lưu bản băm, cập nhật updated_at, không trả hoặc ghi log mật khẩu/bản băm. User DELETED MUST trả 409. Thao tác MUST không thay trạng thái, role hoặc tenant.

#### Scenario: Đặt mật khẩu thành công
- **WHEN** SUPERADMIN gửi mật khẩu hợp lệ cho user chưa xóa
- **THEN** API trả 200 với success=true trong data; mật khẩu cũ không dùng được để đăng nhập và mật khẩu mới chỉ đăng nhập được khi user ACTIVE

### Requirement: Nhất quán khi thao tác đồng thời
Các thao tác MUST không tạo hai ADMIN ACTIVE hoặc vượt suất do request đồng thời. Kiểm tra và ghi MUST là một thao tác nguyên tử dựa trên trạng thái hiện hành; thao tác thất bại MUST không cập nhật một phần. Thay đổi identity MUST làm mất hiệu lực cache identity cũ sau ghi thành công.

#### Scenario: Hai thao tác cùng giành suất cuối
- **WHEN** hai request tạo/chuyển/khôi phục cùng vào tenant chỉ còn một suất
- **THEN** tối đa một request thành công, request còn lại bị từ chối và số user không vượt hạn mức

#### Scenario: Hai ADMIN cùng được kích hoạt
- **WHEN** hai request cùng làm ADMIN khác nhau trở thành ACTIVE trong một tenant
- **THEN** tối đa một ADMIN ACTIVE sau khi hoàn tất

### Requirement: Giao diện quản lý user cho SUPERADMIN
Khu vực SUPERADMIN MUST có trang quản lý user với danh sách, phân trang, mọi bộ lọc đã nêu, form tạo/sửa thông tin và role, chuyển tenant cho user không phải ADMIN, đổi trạng thái, xóa mềm, khôi phục và đặt lại mật khẩu. Bộ chọn tenant MUST dùng danh sách ACTIVE cursor và tải tiếp thay vì cố định 100 tenant.

#### Scenario: Phản hồi thao tác
- **WHEN** người quản trị thực hiện một thao tác ghi
- **THEN** giao diện ngăn gửi lặp trong khi chờ, hiển thị kết quả/lý do bị từ chối và tải lại dữ liệu sau thành công; xóa, khôi phục và đặt mật khẩu có xác nhận rõ ràng

#### Scenario: Chọn tenant ngoài 100 bản ghi đầu
- **WHEN** bộ chọn còn hasMore và người dùng tải thêm
- **THEN** dùng nextCursor lấy phần tiếp theo và giữ lựa chọn hiện tại
