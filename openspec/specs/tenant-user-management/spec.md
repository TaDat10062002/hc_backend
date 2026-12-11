# tenant-user-management Specification

## Purpose

Cho SUPERADMIN quản lý tài khoản thuộc mọi tenant và ADMIN quản lý tài khoản trong tenant của mình, hỗ trợ mật khẩu và vòng đời tài khoản, đồng thời bảo đảm hạn mức người dùng của gói và tính duy nhất của ADMIN hoạt động.

## Requirements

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
POST /api/v1/users MUST nhận name, email, password, tenant_id và role_id UUID; tạo user ACTIVE với role tra từ database thuộc tenant đích hoặc role hệ thống có tenant_id null. API MUST NOT cấp SUPERADMIN, giới hạn role bằng enum ADMIN/EDITOR hoặc tự gán role mặc định. Email MUST duy nhất toàn hệ thống, kể cả user DELETED. API MUST tuân thủ chuẩn hóa, validation và lỗi trong các kịch bản sau; response MUST không chứa mật khẩu hoặc password_hash.

#### Scenario: Tạo thành công
- **WHEN** dữ liệu hợp lệ, role_id trỏ đến role hợp lệ, tenant đủ điều kiện tiếp nhận, còn suất và không vi phạm ADMIN ACTIVE
- **THEN** API ghi đúng users.role_id đã tra, trả 201 với id, name, email, avatar_url, tenant_id, role, status, createdAt và updatedAt; trường role trong response giữ hợp đồng hiện tại

#### Scenario: Body tạo user theo form
- **WHEN** tạo user với name, email, password, tenant_id và role_id
- **THEN** API yêu cầu đủ năm trường, trim name và không cho tên rỗng, trim và hạ chữ email rồi kiểm tra email hợp lệ, chuẩn hóa tenant_id và role_id về chữ thường; giữ nguyên mật khẩu dài 10–128 ký tự; confirmPassword chỉ dùng tại giao diện, gửi lên API sẽ trả 400

#### Scenario: Chọn role qua cursor theo tenant
- **WHEN** frontend lấy role từ API cursor của tenant đã chọn và gửi body tạo user
- **THEN** body chỉ thay field role cũ thành role_id; name, email, password và tenant_id vẫn được gửi như hiện tại; backend kiểm tra role theo tenant_id trong body và giữ nguyên mọi xử lý của luồng tạo ADMIN

#### Scenario: Không suy ra tenant từ role_id
- **WHEN** request có role_id hợp lệ nhưng thiếu tenant_id, kể cả khi role thuộc một tenant cụ thể
- **THEN** API trả 400 và không tạo user; không suy ra hoặc tự điền tenant_id từ role_id

#### Scenario: Tạo user với role tùy chỉnh
- **WHEN** role_id trỏ đến role thuộc tenant đích có code tùy chỉnh, chẳng hạn SUPPORT, và các điều kiện tạo user khác thỏa mãn
- **THEN** API trả 201 và gán đúng role đã chọn, không đổi về EDITOR hoặc ADMIN

#### Scenario: Tạo user với role hệ thống hợp lệ
- **WHEN** role_id trỏ đến role hệ thống có tenant_id null, không mang code SUPERADMIN, và các điều kiện tạo user khác thỏa mãn
- **THEN** API trả 201 và gán đúng role đó; nếu code là ADMIN thì áp dụng đầy đủ ràng buộc ADMIN hiện có

#### Scenario: Role không tồn tại hoặc thuộc tenant khác
- **WHEN** role_id đúng định dạng UUID nhưng không tồn tại hoặc thuộc tenant khác tenant_id trong request
- **THEN** API trả 404, không tạo user và không lộ thông tin role của tenant khác

#### Scenario: Không cho cấp SUPERADMIN
- **WHEN** role_id trỏ đến role có code SUPERADMIN
- **THEN** API trả 400 và không tạo user

#### Scenario: Từ chối field role cũ
- **WHEN** body chứa role dạng chuỗi, kể cả khi đồng thời có role_id hợp lệ
- **THEN** API trả 400 và không ghi dữ liệu; client phải chọn role bằng role_id

#### Scenario: Email đã được sử dụng
- **WHEN** email sau chuẩn hóa đã thuộc tài khoản khác, kể cả đã xóa mềm
- **THEN** API trả 409 và không tạo user

#### Scenario: Dữ liệu không hợp lệ
- **WHEN** thiếu trường bắt buộc, role_id null, sai UUID của tenant_id hoặc role_id, sai email/mật khẩu, tên rỗng hoặc gửi trường không được phép
- **THEN** API trả 400 và không ghi dữ liệu

### Requirement: Điều kiện tenant tiếp nhận user
Tạo và khôi phục MUST chỉ được phép khi tenant đích tồn tại, ACTIVE, có đăng ký ACTIVE và gói tham chiếu tồn tại. Tenant không tồn tại MUST trả 404; tenant không ACTIVE, thiếu đăng ký, đăng ký PENDING hoặc thiếu gói MUST trả 409. Không tự gán gói hoặc kích hoạt đăng ký.

#### Scenario: Tenant hoặc đăng ký không đủ điều kiện
- **WHEN** tenant INACTIVE/DELETED hoặc chưa có đăng ký ACTIVE
- **THEN** cả tạo và khôi phục bị từ chối, dữ liệu trước thao tác được giữ nguyên

### Requirement: Hạn mức user của tenant
Tạo và khôi phục MUST kiểm tra số user sau thao tác không vượt max_users của gói hiện tại từ đăng ký tenant. Số lượng MUST gồm mọi user ACTIVE, INACTIVE và RETAINED của tenant, kể cả ADMIN, không tính DELETED. Vượt hạn mức MUST trả 409 với thông báo rõ lý do; không tự xóa hoặc vô hiệu hóa user.

#### Scenario: Tenant vừa đủ hạn mức
- **WHEN** tenant có 9 user được tính và max_users là 10
- **THEN** cho phép thêm một user nếu các điều kiện khác thỏa mãn

#### Scenario: Tenant đầy hoặc đang vượt hạn mức
- **WHEN** tenant đã có số user được tính lớn hơn hoặc bằng max_users và thao tác sẽ thêm một user được tính
- **THEN** API trả 409 và không tạo hoặc khôi phục user

#### Scenario: Đổi trạng thái không tăng số lượng
- **WHEN** đổi ACTIVE sang INACTIVE hoặc ngược lại, hoặc chỉ xem thông tin
- **THEN** không tính thêm một suất; vẫn kiểm tra ràng buộc ADMIN ACTIVE khi cần

### Requirement: ADMIN ACTIVE duy nhất trong tenant
Mỗi tenant MUST có tối đa một ADMIN ACTIVE. Tạo ADMIN ACTIVE, kích hoạt ADMIN INACTIVE và khôi phục ADMIN DELETED MUST kiểm tra không có ADMIN ACTIVE khác; vi phạm MUST trả 409. ADMIN INACTIVE hoặc DELETED MUST không chiếm suất ADMIN ACTIVE. Hệ thống MUST nhận diện ADMIN từ role thực tế trong database; nhận role_id MUST giữ nguyên logic ADMIN, điều kiện tiếp nhận, hạn mức và bảo vệ transaction/index hiện có.

#### Scenario: Tạo ADMIN bằng role_id
- **WHEN** POST /api/v1/users nhận role_id của role hệ thống ADMIN
- **THEN** chỉ tạo ADMIN ACTIVE khi mọi điều kiện tiếp nhận và hạn mức thỏa mãn, tenant chưa có ADMIN ACTIVE khác; xung đột ADMIN trả 409 và không tạo user

#### Scenario: Kích hoạt đăng ký tenant giữ nguyên luồng ADMIN
- **WHEN** kích hoạt đăng ký tenant qua API hiện có mà không gửi role_id
- **THEN** luồng vẫn tự tra role hệ thống ADMIN có tenant_id null, giữ cách tạo tài khoản/mật khẩu, snapshot quyền, response và xử lý xung đột/rollback hiện tại; không yêu cầu role_id hoặc dùng role tùy chỉnh do client lựa chọn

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

### Requirement: Cập nhật tên và role của user
PATCH /api/v1/users/:id MUST nhận name và role_id (ít nhất một trường) cho user chưa xóa, và chỉ nhận role_id cho ADMIN đã xóa (trạng thái giữ nguyên DELETED), cập nhật updated_at và dọn cache identity sau commit. name MUST được trim và không rỗng. role_id MUST là UUID của role thuộc tenant của user hoặc role hệ thống khác SUPERADMIN; mỗi tenant MUST có tối đa một ADMIN ACTIVE. email, avatar_url, tenant_id và status MUST NOT được sửa qua route này.

#### Scenario: Đổi tên
- **WHEN** SUPERADMIN chỉ gửi name hợp lệ cho user chưa xóa
- **THEN** trả 200 với tên mới; role và tenant giữ nguyên

#### Scenario: Đổi role
- **WHEN** SUPERADMIN gửi role_id hợp lệ, có hoặc không kèm name, cho user chưa xóa
- **THEN** trả 200 với role mới; tenant giữ nguyên

#### Scenario: Role không được phép
- **WHEN** role_id không tồn tại hoặc thuộc tenant khác
- **THEN** trả 404 và không cập nhật; nếu role là SUPERADMIN thì trả 400

#### Scenario: Trùng ADMIN
- **WHEN** đổi user ACTIVE sang role ADMIN khi tenant đã có ADMIN ACTIVE khác
- **THEN** trả 409 và giữ nguyên dữ liệu

#### Scenario: Body không hợp lệ
- **WHEN** body rỗng, name rỗng hoặc null, role_id null hoặc sai định dạng, hoặc có role, email, avatar_url, tenant_id, status hay field lạ
- **THEN** trả 400 và không cập nhật một phần

#### Scenario: Đổi role của ADMIN đã xóa
- **WHEN** SUPERADMIN chỉ gửi role_id hợp lệ cho ADMIN DELETED
- **THEN** trả 200 với role mới; user vẫn DELETED

#### Scenario: User đã xóa
- **WHEN** cập nhật user DELETED không phải ADMIN, hoặc gửi name cho ADMIN DELETED
- **THEN** trả 409 và giữ nguyên dữ liệu

### Requirement: Không chuyển tenant cho mọi role
Sau khi tạo user, SUPERADMIN MUST NOT chuyển user sang tenant khác với bất kỳ role nào, gồm ADMIN, EDITOR, role tùy chỉnh và role null. Mọi thao tác đổi tên, đổi trạng thái, đặt mật khẩu, xóa và khôi phục đơn hoặc hàng loạt MUST giữ nguyên tenant_id.

#### Scenario: Gửi tenant_id khi đổi tên
- **WHEN** SUPERADMIN gửi PATCH /api/v1/users/:id chứa tenant_id, khác hoặc giống tenant hiện tại, cho user có role bất kỳ
- **THEN** trả 400 và không cập nhật tenant_id hay trường nào khác

### Requirement: Đổi trạng thái và xóa mềm
PATCH /api/v1/users/:id/status MUST nhận ACTIVE hoặc INACTIVE cho user chưa xóa; DELETE /api/v1/users/:id MUST chuyển sang DELETED. Mọi thao tác thành công MUST cập nhật updated_at và giữ dữ liệu liên kết. User DELETED MUST không được sửa trạng thái qua route status; thao tác trên trạng thái không phù hợp MUST trả 409.

#### Scenario: Xóa mềm
- **WHEN** xóa user chưa xóa
- **THEN** user chuyển DELETED, không còn trong danh sách mặc định và không chiếm hạn mức

#### Scenario: Kích hoạt ADMIN
- **WHEN** chuyển ADMIN INACTIVE sang ACTIVE
- **THEN** chỉ thành công nếu tenant chưa có ADMIN ACTIVE khác

### Requirement: Xóa mềm hàng loạt tối đa 100 user
POST /api/v1/users/bulk-delete MUST chỉ cho SUPERADMIN xóa mềm nguyên tử 1–100 tenant user qua body { "ids": [...] }, gồm các UUID không trùng nhau. API MUST tuân thủ validation, phạm vi, trạng thái, response và cache trong các kịch bản dưới đây; lỗi trước commit MUST không cập nhật một phần.

#### Scenario: Xóa mềm thành công trong và giữa các tenant
- **WHEN** SUPERADMIN gửi từ 1 đến 100 ID hợp lệ, không trùng nhau của user chưa xóa trong phạm vi, thuộc một hoặc nhiều tenant
- **THEN** tất cả user, kể cả ADMIN, chuyển DELETED trong một transaction dựa trên trạng thái hiện hành, cập nhật updated_at, giữ dữ liệu liên kết, không còn chiếm hạn mức; không yêu cầu tenant/đăng ký ACTIVE hoặc còn suất; response trả 200 với envelope hiện có và data { "deletedCount": N }, N bằng số ID

#### Scenario: Vượt giới hạn hoặc dữ liệu sai
- **WHEN** gửi 101 ID, mảng rỗng, ID trùng, UUID sai, thiếu ids, ids sai kiểu hoặc field lạ
- **THEN** trả 400 và không thay đổi user nào; batch đúng 100 ID hợp lệ vẫn được chấp nhận

#### Scenario: Có user không tồn tại hoặc ngoài phạm vi
- **WHEN** batch có ít nhất một ID không tồn tại, không có tenant hoặc mang role SUPERADMIN
- **THEN** trả 404 và toàn bộ user còn lại giữ nguyên dữ liệu

#### Scenario: Có user đã xóa mềm
- **WHEN** mọi ID đều trong phạm vi nhưng có ít nhất một user DELETED
- **THEN** trả 409 và không xóa các user còn lại

#### Scenario: Lỗi khi ghi batch
- **WHEN** có lỗi ghi sau khi bắt đầu cập nhật batch
- **THEN** rollback toàn bộ, không có user nào bị xóa một phần và không dọn cache trước commit

#### Scenario: Cache lỗi sau commit
- **WHEN** batch đã commit nhưng Redis lỗi khi dọn cache một user
- **THEN** API vẫn thành công, tiếp tục dọn cache các user còn lại và áp dụng giới hạn TTL 60 giây cho cache cũ

### Requirement: Khôi phục user về ACTIVE
POST /api/v1/users/:id/restore MUST chỉ áp dụng cho DELETED, chuyển thẳng về ACTIVE, giữ tenant và role, cập nhật updated_at. Thao tác MUST kiểm tra điều kiện tenant, đăng ký gói, hạn mức và ADMIN ACTIVE duy nhất. User chưa xóa MUST trả 409; không tìm thấy MUST trả 404.

#### Scenario: Khôi phục đủ điều kiện
- **WHEN** user DELETED thuộc tenant ACTIVE có đăng ký ACTIVE, còn suất và không trùng ADMIN ACTIVE
- **THEN** trả 200, user ACTIVE và xuất hiện trong danh sách mặc định

#### Scenario: Khôi phục không đủ điều kiện
- **WHEN** tenant/gói không đủ điều kiện, hết suất hoặc trùng ADMIN ACTIVE
- **THEN** trả 409, user vẫn DELETED và không thay đổi dữ liệu khác

### Requirement: Khôi phục hàng loạt về ACTIVE
POST /api/v1/users/bulk-restore MUST chỉ cho SUPERADMIN gửi body ids gồm 1–100 UUID không trùng nhau để khôi phục user DELETED về ACTIVE. API MUST xử lý nguyên tử, giữ tenant/role và dữ liệu liên kết, cập nhật updated_at, kiểm tra điều kiện tiếp nhận, hạn mức và ADMIN ACTIVE duy nhất cho toàn bộ batch. Thành công MUST trả 200 với envelope data { "restoredCount": N } và dọn cache identity sau commit.

#### Scenario: Khôi phục thành công
- **WHEN** gửi 1–100 ID DELETED hợp lệ thuộc một hoặc nhiều tenant đủ điều kiện và cả batch không vượt hạn mức hay xung đột ADMIN
- **THEN** mọi user trở thành ACTIVE, giữ tenant/role và liên kết, cập nhật updated_at; restoredCount bằng số ID, danh sách mặc định hiển thị user đã khôi phục

#### Scenario: Body sai
- **WHEN** thiếu ids, sai kiểu, mảng rỗng, quá 100 phần tử, UUID sai, ID trùng kể cả khác chữ hoa/thường hoặc trường lạ
- **THEN** trả 400 và không thay đổi dữ liệu; batch đúng 100 ID hợp lệ được chấp nhận

#### Scenario: User thiếu hoặc sai trạng thái
- **WHEN** có ID không tồn tại/ngoài phạm vi, hoặc mọi ID trong phạm vi nhưng có user chưa DELETED
- **THEN** trả 404 cho thiếu/ngoài phạm vi trước kiểm tra trạng thái, hoặc 409 cho chưa DELETED; không khôi phục một phần

#### Scenario: Batch vượt hạn mức hoặc xung đột ADMIN
- **WHEN** tenant không đủ điều kiện tiếp nhận, tổng ACTIVE+INACTIVE+RETAINED sau batch vượt max_users, tenant có ADMIN ACTIVE khác hoặc batch có hai ADMIN DELETED cùng tenant
- **THEN** trả lỗi tương ứng quy tắc khôi phục đơn (404 cho thiếu tenant, 409 cho trạng thái/gói/hạn mức/ADMIN), rollback toàn bộ batch kể cả user đã được cập nhật trước đó

#### Scenario: Lỗi ghi hoặc cache
- **WHEN** có lỗi trong transaction hoặc Redis lỗi sau commit
- **THEN** lỗi transaction rollback cả batch và không dọn cache; lỗi Redis sau commit không làm API thất bại, tiếp tục dọn cache các user khác theo TTL 60 giây hiện có

### Requirement: Đặt lại mật khẩu hỗ trợ user
PATCH /api/v1/users/:id/password MUST cho SUPERADMIN đặt newPassword dài 10–128 ký tự cho user chưa xóa mà không cần mật khẩu cũ. MUST chỉ lưu bản băm, cập nhật updated_at, không trả hoặc ghi log mật khẩu/bản băm. User DELETED MUST trả 409. Thao tác MUST không thay trạng thái, role hoặc tenant.

#### Scenario: Đặt mật khẩu thành công
- **WHEN** SUPERADMIN gửi mật khẩu hợp lệ cho user chưa xóa
- **THEN** API trả 200 với success=true trong data; mật khẩu cũ không dùng được để đăng nhập và mật khẩu mới chỉ đăng nhập được khi user đủ điều kiện đăng nhập

### Requirement: Nhất quán khi thao tác đồng thời
Các thao tác MUST không tạo hai ADMIN ACTIVE hoặc vượt suất do request đồng thời. Kiểm tra và ghi MUST là một thao tác nguyên tử dựa trên trạng thái hiện hành; thao tác thất bại MUST không cập nhật một phần. Thay đổi identity MUST làm mất hiệu lực cache identity cũ sau ghi thành công.

#### Scenario: Hai thao tác cùng giành suất cuối
- **WHEN** hai request tạo/khôi phục cùng vào tenant chỉ còn một suất
- **THEN** tối đa một request thành công, request còn lại bị từ chối và số user không vượt hạn mức

#### Scenario: Hai ADMIN cùng được kích hoạt
- **WHEN** hai request cùng làm ADMIN khác nhau trở thành ACTIVE trong một tenant
- **THEN** tối đa một ADMIN ACTIVE sau khi hoàn tất

### Requirement: ADMIN quản lý user trong tenant của mình
Hệ thống MUST cung cấp /api/v1/tenant/users cho tài khoản ACTIVE có role ADMIN và thuộc một tenant: tạo, danh sách, chi tiết, đổi trạng thái, đặt mật khẩu, xóa mềm và khôi phục đơn hoặc hàng loạt. Các thao tác MUST tuân theo cùng validation, phân trang, hạn mức, điều kiện tiếp nhận, ADMIN ACTIVE duy nhất, tính nguyên tử và dọn cache như API /api/v1/users. Hệ thống MUST NOT cung cấp PATCH /api/v1/tenant/users/:id.

#### Scenario: ADMIN tạo user trong tenant
- **WHEN** ADMIN gửi name, email, password và role_id hợp lệ, tenant còn suất
- **THEN** trả 201 và user được tạo trong tenant của ADMIN

#### Scenario: Vai trò không được phép
- **WHEN** SUPERADMIN, user có role tùy chỉnh, role null hoặc ADMIN không có tenant gọi /api/v1/tenant/users
- **THEN** trả 403 và không thực hiện thao tác

#### Scenario: ADMIN gọi API của SUPERADMIN
- **WHEN** ADMIN gọi /api/v1/users
- **THEN** trả 403

### Requirement: Bộ lọc tenant bắt buộc cho ADMIN
Mọi thao tác qua /api/v1/tenant/users MUST bị giới hạn theo tenant_id lấy từ identity phía server. Giới hạn MUST áp dụng cho mọi truy vấn đọc, đếm, khóa, ghi và cho dữ liệu lấy từ cache; client MUST NOT chọn hoặc ghi đè được. Tài khoản ngoài tenant MUST được xử lý như không tồn tại.

#### Scenario: Danh sách chỉ gồm tenant của ADMIN
- **WHEN** ADMIN lấy danh sách với search, status hoặc phân trang bất kỳ
- **THEN** items và total chỉ tính user thuộc tenant của ADMIN

#### Scenario: Không thấy tài khoản ADMIN
- **WHEN** ADMIN lấy danh sách hoặc chi tiết qua GET /api/v1/tenant/users, kể cả tìm đúng tên, email hoặc ID của tài khoản ADMIN
- **THEN** tài khoản có role ADMIN của tenant, gồm chính người gọi, không nằm trong items hay total và chi tiết trả 404; API của SUPERADMIN vẫn thấy

#### Scenario: Ghi lên tài khoản ADMIN khác
- **WHEN** ADMIN đổi trạng thái, đặt mật khẩu, xóa hoặc khôi phục một tài khoản ADMIN khác của tenant, đơn hoặc trong bulk
- **THEN** trả 404 và không user nào bị thay đổi; chỉ SUPERADMIN quản lý được tài khoản đó

#### Scenario: Client gửi tenant_id
- **WHEN** request danh sách hoặc tạo của ADMIN có tenant_id, kể cả trùng tenant của ADMIN
- **THEN** trả 400 và không ghi dữ liệu

#### Scenario: Truy cập user tenant khác
- **WHEN** ADMIN xem, đổi trạng thái, đặt mật khẩu, xóa hoặc khôi phục user của tenant khác
- **THEN** trả 404 và không thay đổi dữ liệu

#### Scenario: Batch lẫn user tenant khác
- **WHEN** bulk-delete hoặc bulk-restore của ADMIN có ít nhất một ID ngoài tenant
- **THEN** trả 404 và không user nào bị thay đổi

#### Scenario: Cache đã được SUPERADMIN làm nóng
- **WHEN** SUPERADMIN vừa xem một user của tenant khác, rồi ADMIN xem cùng ID đó
- **THEN** ADMIN vẫn nhận 404

#### Scenario: Role tenant khác
- **WHEN** ADMIN tạo user với role_id thuộc tenant khác
- **THEN** trả 404 và không tạo user

### Requirement: Giới hạn thao tác của ADMIN
Qua /api/v1/tenant/users, ADMIN MUST NOT tự chuyển INACTIVE, tự xóa mềm hoặc tự đặt mật khẩu tài khoản của mình, và MUST NOT tạo user với role ADMIN hoặc SUPERADMIN.

#### Scenario: Tự khóa hoặc tự xóa
- **WHEN** ADMIN đổi trạng thái của chính mình sang INACTIVE, xóa chính mình, hoặc gửi bulk-delete có ID của mình
- **THEN** trả 409 và không thay đổi user nào

#### Scenario: Đặt mật khẩu cho user trong tenant
- **WHEN** ADMIN gửi newPassword hợp lệ cho user khác chưa xóa thuộc tenant của mình
- **THEN** trả 200 và áp dụng cùng quy tắc đặt mật khẩu như API của SUPERADMIN

#### Scenario: Tự đặt mật khẩu
- **WHEN** ADMIN gọi PATCH /api/v1/tenant/users/:id/password với ID của chính mình
- **THEN** trả 409 và mật khẩu không đổi

#### Scenario: Tạo thêm ADMIN
- **WHEN** ADMIN tạo user với role_id của role ADMIN
- **THEN** trả 400 và không tạo user
