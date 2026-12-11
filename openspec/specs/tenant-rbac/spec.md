# tenant-rbac Specification

## Purpose

Cung cấp quản lý role và quyền trong từng tenant cho SUPERADMIN và ADMIN, bảo đảm cách ly tenant, bảo vệ role hệ thống và tính nguyên tử của thao tác hàng loạt.

## Requirements

### Requirement: Xác thực người quản trị hiện hành
Tám thao tác Tenant RBAC MUST yêu cầu session hợp lệ và tài khoản hiện tại ACTIVE. SUPERADMIN MUST quản lý được mọi tenant qua route chọn tenant; ADMIN MUST quản lý tenant lấy từ user.tenant_id của tài khoản đang đăng nhập qua route không có tenant_id. Role khác hoặc null MUST không có quyền quản lý RBAC.

#### Scenario: SUPERADMIN quản lý tenant bất kỳ
- **WHEN** SUPERADMIN ACTIVE gọi route /api/v1/tenants/{tenant_id}/... với tenant tồn tại
- **THEN** request được xét theo hợp đồng của API, không yêu cầu SUPERADMIN thuộc tenant đó

#### Scenario: ADMIN quản lý tenant mình
- **WHEN** ADMIN ACTIVE gọi /api/v1/tenant/... mà không truyền tenant_id
- **THEN** backend dùng user.tenant_id của tài khoản hiện hành theo session đăng nhập và xét request theo hợp đồng của thao tác

#### Scenario: Truy cập không hợp lệ
- **WHEN** thiếu session, tài khoản không còn tồn tại hoặc tài khoản không ACTIVE
- **THEN** trả 401 và không truy cập hoặc thay đổi dữ liệu RBAC

#### Scenario: Không đủ quyền quản trị
- **WHEN** người gọi mang role tùy chỉnh, EDITOR hoặc role null
- **THEN** trả 403, kể cả session từng lưu SUPERADMIN hoặc ADMIN

### Requirement: Tách đường dẫn chọn tenant và tenant đăng nhập
Mỗi thao tác MUST có hai prefix: /api/v1/tenants/{tenant_id} chỉ dành cho SUPERADMIN và /api/v1/tenant chỉ dành cho ADMIN. Trong các hợp đồng bên dưới, {rbac_prefix} MUST được thay bằng prefix tương ứng. ADMIN MUST không được gọi route chọn tenant, kể cả tenant của mình, và MUST không được truyền tenant_id trong query/body của route tenant đăng nhập.

#### Scenario: ADMIN gọi route có tenant_id
- **WHEN** ADMIN gọi /api/v1/tenants/{tenant_id}/roles với ID tenant của mình hoặc tenant khác
- **THEN** trả 403, không dùng ID đó để truy cập dữ liệu

#### Scenario: ADMIN cố chọn tenant qua dữ liệu đầu vào
- **WHEN** ADMIN gửi tenant_id trong query hoặc body của /api/v1/tenant/...
- **THEN** trả 400, không dùng tenant do client gửi và không ghi dữ liệu

#### Scenario: ADMIN không có tenant
- **WHEN** tài khoản ACTIVE mang ADMIN nhưng user.tenant_id là null
- **THEN** trả 403, không suy đoán tenant hoặc lấy tenant mặc định

#### Scenario: SUPERADMIN không dùng route tenant đăng nhập
- **WHEN** SUPERADMIN gọi /api/v1/tenant/...
- **THEN** trả 403; người gọi phải chọn tenant qua /api/v1/tenants/{tenant_id}/...

### Requirement: Phạm vi tài nguyên theo tenant
Mọi thao tác MUST giới hạn vào tenant đã xác định từ URL của SUPERADMIN hoặc user.tenant_id của ADMIN. Tenant của ADMIN MUST lấy từ tài khoản hiện hành theo session.userId, không tin bản sao tenant cũ trong session/cache hoặc dữ liệu client. Role MUST thuộc đúng tenant; tenant thiếu hoặc role thiếu/khác tenant MUST trả 404. Client MUST NOT thay tenant của role/user.

#### Scenario: ID role của tenant khác
- **WHEN** người gọi có quyền trên tenant A nhưng dùng ID role thuộc tenant B
- **THEN** trả 404 và không lộ chi tiết hoặc thay đổi role B

#### Scenario: Không cho thay tenant
- **WHEN** body tạo/sửa/gán/gỡ chứa tenant_id hoặc trường không được hỗ trợ
- **THEN** trả 400 và không ghi dữ liệu

### Requirement: Danh mục quyền snapshot tenant
GET {rbac_prefix}/permissions MUST trả quyền từ snapshot tenant hiện hành, gồm code, name, description, groupCode và displayOrder; sắp displayOrder tăng dần rồi code tăng dần. API MUST NOT đọc danh sách quyền trực tiếp từ cấu hình gói để thay thế snapshot.

#### Scenario: Cấu hình gói khác snapshot
- **WHEN** gói được sửa nhưng snapshot tenant chưa được thay bởi luồng đổi gói
- **THEN** API trả quyền trong snapshot tenant, không trả thêm quyền vừa sửa ở gói

#### Scenario: Snapshot rỗng
- **WHEN** tenant tồn tại nhưng không có quyền snapshot
- **THEN** trả 200 với danh sách rỗng, không tự gán gói hoặc kích hoạt đăng ký

### Requirement: Danh sách role theo cursor
GET {rbac_prefix}/roles MUST nhận cursor, limit và search tùy chọn; mặc định limit 20, tối đa 100. API MUST chỉ trả role tenant, sắp created_at DESC rồi id DESC, tìm code/name không phân biệt hoa thường và trả data gồm items, nextCursor, hasMore; không yêu cầu tổng số lượng.

#### Scenario: Tải trang đầu và tiếp theo
- **WHEN** gọi không cursor rồi gọi lại bằng nextCursor với cùng search
- **THEN** trang sau tiếp tục sau cặp created_at/id cuối trang trước, không lặp bản ghi mốc; trang cuối có nextCursor null và hasMore false

#### Scenario: Role mốc đã bị xóa
- **WHEN** role cuối trang trước đã bị xóa cứng trước khi tải trang sau
- **THEN** cursor vẫn tiếp tục theo cặp giá trị đã lưu, không phụ thuộc role mốc còn tồn tại

#### Scenario: Thời gian tạo gần nhau
- **WHEN** nhiều role có thời gian tạo trùng nhau hoặc chỉ khác phần microsecond
- **THEN** tải tiếp không bỏ sót do làm tròn thời gian và dùng id để phân định khi thời gian bằng nhau

### Requirement: Kiểm tra tham số phân trang
API danh sách role MUST từ chối cursor sai định dạng/phiên bản, cursor không khớp tenant hoặc search, limit ngoài 1–100 và query không hỗ trợ bằng 400. Cursor MUST NOT được coi là quyền truy cập. Thay search MUST bắt đầu lại không cursor.

#### Scenario: Tái sử dụng cursor sai phạm vi
- **WHEN** người gọi có quyền truy cập nhưng dùng cursor của tenant khác hoặc search khác
- **THEN** trả 400, không tự quay lại trang đầu hoặc trả role ngoài phạm vi

### Requirement: Tạo role duy nhất trong tenant
POST {rbac_prefix}/roles MUST nhận code, name, description tùy chọn và permissionCodes bắt buộc; trả 201 với chi tiết role. Code MUST được trim, viết hoa và khớp [A-Z][A-Z0-9_]{0,99}; name MUST được trim, dài 1–150. Cặp tenant_id/code sau chuẩn hóa MUST duy nhất; trùng trả 409.

#### Scenario: Trùng code trong tenant
- **WHEN** tenant đã có SUPPORT và request tạo role với code có khoảng trắng hoặc khác chữ hoa/thường tương đương SUPPORT
- **THEN** trả 409 và không tạo role/quyền mới, kể cả hai request chạy đồng thời

#### Scenario: Code giống nhau ở hai tenant
- **WHEN** tenant A và tenant B tạo cùng code hợp lệ
- **THEN** mỗi tenant có role riêng với ID và quyền độc lập

### Requirement: Quyền cấu hình hợp lệ
Khi tạo hoặc gửi permissionCodes trong PATCH, danh sách MUST gồm mã không trùng, phân biệt hoa thường và đều thuộc snapshot tenant hiện hành. Mã sai/không còn trong gói MUST trả 400. Danh sách rỗng MUST được chấp nhận; thao tác MUST không tạo danh mục quyền mới.

#### Scenario: Quyền ngoài snapshot
- **WHEN** request chứa mã chỉ có trong catalog hoặc gói khác nhưng không có trong snapshot tenant
- **THEN** trả 400 và không cập nhật một phần role hoặc quyền

#### Scenario: Role không có quyền
- **WHEN** tạo role với permissionCodes rỗng
- **THEN** tạo thành công role với tập quyền cấu hình và quyền hiệu lực rỗng

### Requirement: Chi tiết role
GET {rbac_prefix}/roles/{id} MUST trả 200 với id, tenant_id, code, name, description, createdAt, updatedAt, permissionCodes và effectivePermissionCodes. permissionCodes MUST phản ánh cấu hình đã lưu; effectivePermissionCodes MUST phản ánh giao với snapshot tenant hiện hành.

#### Scenario: Xem role sau hạ gói
- **WHEN** role vẫn lưu quyền A/B nhưng snapshot tenant chỉ còn A
- **THEN** chi tiết trả permissionCodes chứa A/B và effectivePermissionCodes chỉ chứa A

### Requirement: Cập nhật role nguyên tử
PATCH {rbac_prefix}/roles/{id} MUST nhận ít nhất một trong code, name, description, permissionCodes; giữ nguyên trường bỏ qua, chỉ description được null. Nếu gửi permissionCodes thì MUST thay toàn bộ tập quyền. Trùng code của role khác trong cùng tenant MUST trả 409, không gộp hoặc ghi đè role khác.

#### Scenario: Giữ code của chính role
- **WHEN** cập nhật tên hoặc gửi lại code hiện tại của cùng role
- **THEN** cập nhật thành công, không coi chính role là bản ghi trùng

#### Scenario: Trùng role khác
- **WHEN** đổi code thành code của role khác trong tenant
- **THEN** trả 409 và giữ nguyên thông tin cùng quyền của cả hai role

#### Scenario: Bỏ qua hoặc làm rỗng quyền
- **WHEN** PATCH bỏ qua permissionCodes hoặc gửi permissionCodes là mảng rỗng
- **THEN** lần lượt giữ nguyên cấu hình quyền hoặc xóa toàn bộ quyền cấu hình, không làm thay đổi users.role_id

### Requirement: Bảo vệ role hệ thống
Role dùng chung không thuộc tenant MUST không xuất hiện trong danh sách và không được sửa/xóa qua module này. Code SUPERADMIN và ADMIN MUST bị cấm cho role tenant sau chuẩn hóa. Module MUST giữ UUID và user liên kết của role chung SUPERADMIN/ADMIN/EDITOR hiện hữu.

#### Scenario: Giả danh role đặc quyền
- **WHEN** tạo/sửa role tenant với code admin hoặc superadmin sau chuẩn hóa
- **THEN** trả 400 và không tạo đường nâng quyền

#### Scenario: Tác động role chung
- **WHEN** dùng ID role chung trong chi tiết, cập nhật, xóa hoặc làm role đích của bulk assign/unassign
- **THEN** trả 404 vì ngoài phạm vi role tenant và giữ nguyên role chung

### Requirement: Xóa cứng chặn mọi user tham chiếu
DELETE {rbac_prefix}/roles MUST nhận body { ids: [...] }. Nếu bất kỳ user nào tham chiếu một role được yêu cầu, API MUST trả 409; kiểm tra MUST không lọc status hoặc tenant của user tham chiếu. Nếu mọi role không được dùng, API MUST xóa cứng role cùng các quyền liên kết và trả data { deletedCount: N }.

#### Scenario: User ở bất kỳ status nào
- **WHEN** role có user tham chiếu ở ACTIVE, INACTIVE, DELETED hoặc status được bổ sung sau này
- **THEN** trả 409 và giữ nguyên role, role_permissions và users.role_id; không tự gỡ hoặc xóa user

#### Scenario: Batch có một role đang được dùng
- **WHEN** gửi nhiều role và chỉ một role có user tham chiếu
- **THEN** toàn bộ batch bị chặn, không role hoặc dòng quyền nào bị xóa

#### Scenario: Không còn user tham chiếu
- **WHEN** tất cả role trong batch thuộc tenant và không có bất kỳ user tham chiếu
- **THEN** xóa thành công cả batch, deletedCount bằng số ID và giữ nguyên snapshot tenant

### Requirement: Gán role cho nhiều user
POST {rbac_prefix}/roles/bulk-assign MUST nhận role_id và user_ids. Role đích MUST thuộc tenant. Mọi user MUST thuộc tenant và không đang mang SUPERADMIN/ADMIN; vi phạm phạm vi MUST trả 404. Thành công MUST thay role cũ hoặc null bằng role đích, giữ tenant/status và trả data { assignedCount: N } đếm user thực sự đổi role.

#### Scenario: Thay role cũ hoặc null
- **WHEN** gán role tenant cho user cùng tenant có role tùy chỉnh, EDITOR chung hoặc null
- **THEN** users.role_id được thay bằng role đích; không thay status, tenant hoặc thông tin cá nhân

#### Scenario: User ngoài phạm vi hoặc đặc quyền
- **WHEN** batch có user thiếu, thuộc tenant khác hoặc đang mang SUPERADMIN/ADMIN
- **THEN** trả 404 và không đổi role của bất kỳ user nào trong batch

#### Scenario: Gán lại đúng role
- **WHEN** mọi user đã mang role đích
- **THEN** trả thành công với assignedCount bằng 0, không tạo liên kết role trùng

### Requirement: Gỡ đúng role cho nhiều user
POST {rbac_prefix}/roles/bulk-unassign MUST nhận role_id và user_ids, cùng quy tắc phạm vi user/role như bulk-assign. Chỉ role trùng role_id được gửi MUST được gỡ về null; user đã null MUST là thao tác không đổi. User đang mang role khác MUST gây 409 cho cả batch. Thành công MUST trả data { unassignedCount: N }.

#### Scenario: Gỡ đúng role và gửi lại
- **WHEN** user đang mang role yêu cầu hoặc đã có role null
- **THEN** user có role yêu cầu trở thành null, user null giữ nguyên và chỉ user thực sự đổi được tính vào unassignedCount

#### Scenario: Không xóa role vừa được thay
- **WHEN** user đã chuyển sang role khác trước khi bulk-unassign kiểm tra trạng thái hiện hành
- **THEN** trả 409 và không gỡ role mới hoặc cập nhật user khác trong batch

### Requirement: Giữ status user khi gán và gỡ
Bulk assign/unassign MUST chỉ thay role_id và updated_at của user thực sự đổi role, không lọc status user trong phạm vi. Thao tác MUST NOT kích hoạt, khôi phục, xóa user, thay tenant hoặc thay số lượng user tính hạn mức; user DELETED vẫn giữ DELETED.

#### Scenario: Thay role của user không hoạt động
- **WHEN** gán/gỡ hợp lệ cho user INACTIVE hoặc DELETED cùng tenant
- **THEN** chỉ role được đổi, status và số lượng user theo hạn mức không thay đổi

### Requirement: Validation batch và hợp đồng phản hồi
Danh sách ids/user_ids MUST gồm 1–100 UUID không trùng sau chuẩn hóa chữ thường. Body sai, null không được hỗ trợ, trường lạ, UUID sai, mảng rỗng, quá giới hạn hoặc ID trùng MUST trả 400. Tất cả response MUST dùng envelope hiện có; dữ liệu role/user MUST không chứa mật khẩu, bản băm hoặc session.

#### Scenario: Batch sai định dạng
- **WHEN** gửi 101 UUID, UUID trùng khác hoa/thường hoặc field ngoài hợp đồng
- **THEN** trả 400 và không ghi dữ liệu

### Requirement: Nguyên tử và xử lý đồng thời
Mỗi thao tác ghi MUST kiểm tra và ghi trên trạng thái hiện hành trong một transaction. Lỗi bất kỳ MUST rollback toàn bộ. Tạo/sửa role MUST được tuần tự hóa với thay snapshot; xóa role và gán role đồng thời MUST không tạo user tham chiếu role không còn tồn tại.

#### Scenario: Xóa và gán đồng thời
- **WHEN** một request xóa role và request khác gán role đó cho user
- **THEN** nếu gán hoàn tất trước thì xóa trả 409; nếu xóa hoàn tất trước thì gán trả 404, không tồn tại tham chiếu mồ côi

#### Scenario: Hạ gói cùng lúc cập nhật quyền
- **WHEN** thay snapshot và tạo/sửa role diễn ra đồng thời
- **THEN** validation quyền dựa trên snapshot theo thứ tự transaction đã được tuần tự hóa; quyền ngoài gói sau hạ không có hiệu lực

### Requirement: Tương thích quản lý user và đăng ký hiện có
Các API quản lý user/đăng ký hiện có MUST giữ hợp đồng tạo ADMIN/EDITOR, hạn mức, ADMIN ACTIVE duy nhất, tenant user cố định và PATCH thông tin user bị loại bỏ. Việc đổi role qua hai API RBAC mới MUST NOT mở lại PATCH /api/v1/users/{id} hoặc chuyển tenant user.

#### Scenario: Tạo user và kích hoạt tenant sau migration
- **WHEN** tạo user ADMIN/EDITOR hoặc kích hoạt đăng ký tenant
- **THEN** dùng đúng role chung tương ứng, không nhầm với code trùng của role tenant, giữ các điều kiện nghiệp vụ hiện có

#### Scenario: PATCH thông tin user vẫn bị loại bỏ
- **WHEN** gọi PATCH /api/v1/users/{id} sau khi thêm module RBAC
- **THEN** vẫn trả 404; thay role chỉ thực hiện qua endpoint RBAC mới trong phạm vi cho phép
