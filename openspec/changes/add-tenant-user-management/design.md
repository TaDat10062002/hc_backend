# Thiết kế

## Bối cảnh

Xem proposal.md về mục đích và hai spec trong specs/ về hợp đồng. Backend đã có SuperadminAuthService, response envelope, argon2 và cache auth:identity:<userId> với TTL 60 giây. users đã có tenant_id, role_id, avatar_url, status và timestamp; email được chuẩn hóa bằng check constraint và unique toàn bảng. Chưa có module users. Tenant có một đăng ký duy nhất, tham chiếu packages.max_users. Luồng đổi gói hiện khóa hàng tenant_registrations; hạ gói thủ công đếm ACTIVE và INACTIVE.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** tách module platform/users theo controller/service/repository/DTO hiện có; đặt quyết định nghiệp vụ ở server; bảo vệ tính nguyên tử khi nhiều thao tác user hoặc đổi gói cùng diễn ra.

**Ngoài phạm vi:** không đổi hành vi đăng nhập, session hoặc API của feature cũ; không thêm hệ thống quản lý role, tự tạo gói, gửi mật khẩu qua email, xóa cứng hay tính lại user cũ khi tenant mất ACTIVE. Chỉ các thay đổi được nêu ở đây thuộc change này.

## Quyết định

### Tenant cố định cho mọi role

SUPERADMIN không được chuyển user sang tenant khác, áp dụng cho ADMIN, EDITOR, role tùy chỉnh và role null, kể cả tài khoản từng là ADMIN rồi được hạ xuống EDITOR. Quy tắc dựa trên quan hệ user–tenant cố định sau khi tạo, không dựa vào role hiện tại hoặc lịch sử role; không cần thêm cờ từng là ADMIN. Các thao tác cập nhật, đổi trạng thái, đặt mật khẩu, xóa và khôi phục đơn/hàng loạt phải giữ tenant_id.

Xóa hẳn endpoint PATCH /api/v1/users/:id khỏi controller và Swagger. Mọi request đến route này trả 404, không ghi dữ liệu hay dọn cache, bất kể body, role hoặc trạng thái. Form chi tiết chỉ xem, khóa mọi trường và không có nút lưu; form tạo vẫn cho nhập dữ liệu. Endpoint trạng thái và mật khẩu riêng vẫn được giữ.

### 1. Hợp đồng API và các mặc định kỹ thuật

Tái sử dụng SuperadminAuthService.authorize trên mọi route; query tài khoản thực tế trước khi truy cập dữ liệu. Tất cả truy vấn user đều giới hạn tenant_id khác null và role không phải SUPERADMIN; tài khoản role null có tenant vẫn nằm trong phạm vi. Không cung cấp API sửa tên hoặc role trong module này sau khi tạo.

| Phương thức | Đường dẫn dưới /api/v1 | Nội dung |
| --- | --- | --- |
| POST | /users | name, email, password, tenant_id, role_id (UUID); mặc định ACTIVE |
| GET | /users | page, limit, search, status, tenant_id, created_from/to, updated_from/to |
| GET | /users/:id | Chi tiết, gồm user DELETED |
| PATCH | /users/:id | Đã xóa; request trả 404 |
| PATCH | /users/:id/status | status ACTIVE hoặc INACTIVE |
| DELETE | /users/:id | Xóa mềm |
| POST | /users/bulk-delete | ids: mảng 1–100 UUID không trùng nhau; xóa mềm nguyên tử |
| POST | /users/bulk-restore | ids: mảng 1–100 UUID không trùng nhau; khôi phục nguyên tử về ACTIVE |
| POST | /users/:id/restore | DELETED về ACTIVE |
| PATCH | /users/:id/password | newPassword |
| GET | /tenants/active | limit, cursor; chỉ tenant ACTIVE |

Các tên trường, user tạo mới ACTIVE, độ dài mật khẩu 10–128 và ngày lọc theo Asia/Ho_Chi_Minh là mặc định thiết kế để hợp đồng đủ cụ thể; độ dài lấy từ validation auth hiện tại (mô tả Swagger auth có chỗ ghi 12 nhưng validator là 10). Không sửa validator auth trong change này.

DTO tạo user phải từ chối field lạ và UUID sai, chuẩn hóa tên/email theo schema. Không công bố endpoint cập nhật thông tin user. Response chỉ map trường công khai, không serialize password_hash. 400 cho sai input tại các endpoint còn lại; 404 cho route đã xóa hoặc tài nguyên không tồn tại/ngoài phạm vi; 409 cho trùng email, trạng thái, hạn mức hoặc ADMIN xung đột.

Body POST /api/v1/users bắt buộc name, email, password, tenant_id và role_id. role_id là UUID, được chuẩn hóa chữ thường như tenant_id; thiếu, null hoặc sai UUID trả 400. Field role cũ, confirmPassword và field lạ đều trả 400, kể cả khi đã gửi role_id hợp lệ. confirmPassword chỉ dùng tại giao diện. Trim name, trim và hạ chữ email, mật khẩu giữ nguyên với độ dài 10–128 ký tự. Ví dụ: { "name": "Nguyễn Văn An", "email": "an@example.com", "password": "MatKhauMau123!", "tenant_id": "550e8400-e29b-41d4-a716-446655440000", "role_id": "550e8400-e29b-41d4-a716-446655440001" }; các UUID chỉ minh họa, role_id thực tế lấy từ database.

Service truyền role_id xuống repository; không đổi lại thành enum ADMIN/EDITOR hoặc tự gán role mặc định. Trong transaction tạo user, tra roles bằng id sau khi khóa đăng ký/tenant; role phải thuộc đúng tenant_id đích hoặc là role hệ thống có tenant_id null. Role không tồn tại hoặc thuộc tenant khác trả 404; role có code SUPERADMIN trả 400, không ghi dữ liệu. Không giới hạn role hợp lệ bằng danh sách code ADMIN/EDITOR cố định. Dùng id đã tra để ghi users.role_id và code thực tế của role để áp dụng kiểm tra ADMIN hiện có. Response giữ hợp đồng trường role hiện tại; thay đổi này chỉ thay cách chọn role trong request.

Phạm vi chỉnh body hiện tại chỉ thay field role thành role_id; giữ name, email, password và tenant_id cùng validation hiện có. Frontend gọi API cursor role theo tenant_id đã chọn rồi gửi ID role trong role_id. Backend vẫn yêu cầu tenant_id trong body và kiểm tra phạm vi role theo tenant đó; không bỏ tenant_id hoặc suy ra tenant từ role_id, kể cả khi role có tenant_id. Với ADMIN, mọi xử lý sau khi xác định role, cùng luồng tự tạo ADMIN khi kích hoạt đăng ký, giữ nguyên như hiện tại.

Việc đổi payload phía frontend theo role_id sẽ được mô tả trong frontend/openspec riêng; các tham chiếu form/createPayload chỉ dùng để phối hợp hợp đồng, không mở rộng phạm vi triển khai của backend change này. Tái sử dụng API cursor role đã có của Tenant RBAC, không thêm hoặc đổi hợp đồng endpoint cursor trong change này.

Theo quyết định mới, không còn PATCH /api/v1/users/:id. Frontend bỏ lời gọi service cập nhật, khóa toàn bộ trường của user hiện hữu và chỉ hiển thị chi tiết. Tạo user, đổi trạng thái, đặt mật khẩu, xóa và khôi phục giữ endpoint riêng.

### 2. Ràng buộc và xử lý đồng thời

Dùng transaction cho từng thao tác ghi user. Với tenant liên quan, khóa hàng đăng ký bằng SELECT FOR UPDATE theo thứ tự tenant_id cố định, tiếp đến khóa hàng tenant theo cùng thứ tự, rồi đọc lại/khóa user trước khi quyết định. Nếu tenant đọc lại khác tập khóa ban đầu thì rollback và retry hữu hạn; module không cung cấp thao tác chuyển tenant. Mọi route sửa user dùng cùng thứ tự khóa để tránh deadlock. Hash mật khẩu trước khi giữ khóa.

Khóa đăng ký dùng chung điểm tuần tự hóa với changePackage hiện có: sau khi có khóa mới đọc package_id và max_users, kiểm tra trạng thái tenant/đăng ký, đếm user và ghi. Đọc gói trong transaction; nếu cần khóa hàng packages thì lấy sau tenant/user theo thứ tự cố định. Cách này tốt hơn chỉ count trước transaction hoặc chỉ khóa user, vì hai request tạo user chưa có cùng hàng user để khóa. Khóa tenant khiến đổi status tenant phải chờ thao tác tiếp nhận hoàn tất. Không giữ khóa qua cuộc gọi Redis.

Số user được tính là count tenant_id với status IN (ACTIVE, INACTIVE), không phụ thuộc role. Tạo/khôi phục tăng một suất. Đổi ACTIVE/INACTIVE không bị chặn chỉ vì đang quá hạn mức, bởi không tăng số lượng. Các điều kiện tenant ACTIVE/đăng ký ACTIVE chỉ áp dụng cho hai thao tác tiếp nhận đã chốt; không tự mở rộng sang đổi trạng thái user hiện có.

Kiểm tra ADMIN ACTIVE khi tạo, kích hoạt và khôi phục. Khi POST /users nhận role_id trỏ đến ADMIN, vẫn thực hiện điều kiện tenant/đăng ký/gói, count ACTIVE+INACTIVE, kiểm tra ADMIN ACTIVE và ánh xạ xung đột về 409 như hiện tại; không bỏ qua kiểm tra vì client gửi UUID. Role tùy chỉnh không bị coi là ADMIN. Không cung cấp PATCH sửa tên, role hoặc tenant. Mọi lỗi rollback toàn bộ.

Bổ sung unique index có điều kiện trên users(tenant_id) cho status ACTIVE và role_id của ADMIN. Vì role_id được sinh khác nhau giữa môi trường, migration tra roles.code='ADMIN' và tenant_id null rồi dùng UUID thực tế để tạo predicate; không hard-code UUID từ máy phát triển và không thêm cột role trùng lặp. Nếu thiếu role ADMIN hoặc đã có nhiều ADMIN ACTIVE cùng tenant, migration dừng với thông tin định danh cần xử lý, không tự hạ role/trạng thái. Tenant RBAC quản lý role tùy chỉnh nhưng bảo vệ role hệ thống ADMIN; UUID ADMIN vẫn là tham chiếu ổn định. Index bảo vệ cả đường tạo ADMIN từ kích hoạt tenant; map lỗi unique tương ứng về 409. Việc nhận role_id không yêu cầu đổi index hoặc migration hiện có.

Luồng kích hoạt đăng ký hiện có khóa đăng ký trước tạo ADMIN; giữ nguyên hợp đồng, tự tra role hệ thống với code ADMIN và tenant_id null rồi tạo user, không nhận thêm role_id từ client và không dùng role tùy chỉnh thay ADMIN. Giữ thứ tự khóa, dữ liệu tài khoản, mật khẩu, snapshot quyền, response, tương thích index và rollback khi xung đột như hiện tại. Không thêm đường bỏ qua hạn mức. Hạ Pro tự động chưa triển khai: phối hợp khi change đó được áp dụng, giữ ngoại lệ cho phép tồn tại user vượt Free sau hạ tự động; module mới vẫn chặn thao tác tăng user khi tenant đã đầy. Không sửa artifact của change đó.

### 2.1. Xóa mềm hàng loạt

POST /api/v1/users/bulk-delete dùng cùng phân quyền SUPERADMIN và phạm vi tenant user như xóa đơn. Body chỉ nhận ids là mảng 1–100 UUID không trùng nhau; thiếu ids, sai kiểu, mảng rỗng, quá 100 phần tử, UUID sai, ID trùng hoặc field lạ trả 400 trước khi ghi. Không tự loại ID trùng hoặc chia nhỏ request để vượt giới hạn.

Xử lý toàn bộ batch trong một transaction, kể cả khi user thuộc nhiều tenant. Xác định đầy đủ tenant liên quan rồi khóa các hàng đăng ký theo tenant_id, các hàng tenant theo tenant_id và cuối cùng các hàng user theo id, cùng thứ tự khóa của thao tác đơn. Đọc lại phạm vi, tenant và trạng thái sau khóa; nếu user đổi tenant khiến tập khóa thiếu thì rollback và retry hữu hạn theo cơ chế hiện có. Kiểm tra đủ mọi ID trước khi ghi: có ID không tồn tại hoặc ngoài phạm vi trả 404; khi mọi ID trong phạm vi nhưng có user DELETED thì trả 409. Mọi lỗi rollback toàn bộ batch.

User ACTIVE hoặc INACTIVE, kể cả ADMIN, được chuyển sang DELETED và cập nhật updated_at, giữ nguyên tenant, role và dữ liệu liên kết. Xóa không tăng suất nên không yêu cầu tenant/đăng ký ACTIVE hoặc còn hạn mức. Thành công trả 200 với envelope hiện có, data { deletedCount: N }, trong đó N bằng số ID gửi lên; không trả dữ liệu nhạy cảm. Sau commit, dọn auth:identity:<userId> cho từng user; lỗi Redis được xử lý theo chính sách TTL hiện có, không báo database rollback và vẫn tiếp tục dọn cache các user còn lại.

### 2.2. Khôi phục hàng loạt về ACTIVE

POST /api/v1/users/bulk-restore dùng body ids và validation 1–100 UUID không trùng (chuẩn hóa chữ thường) như bulk-delete; chỉ SUPERADMIN được gọi. Dùng chung hàm khóa batch theo thứ tự đăng ký/tenant/user, đọc lại phạm vi và tenant sau khóa, retry hữu hạn. Thiếu user hoặc ngoài phạm vi trả 404 trước kiểm tra trạng thái; mọi user phải DELETED, nếu không trả 409.

Trong cùng transaction, kiểm tra điều kiện tiếp nhận và ADMIN ACTIVE rồi cập nhật từng user về ACTIVE với updated_at mới, giữ tenant/role và liên kết. Các lần kiểm tra sau thấy các user vừa được khôi phục trong transaction, nên hạn mức gồm toàn bộ batch và hai ADMIN DELETED cùng tenant không thể cùng trở thành ACTIVE. Nếu tenant/đăng ký/gói không đủ điều kiện, hết suất, xung đột ADMIN hoặc lỗi ghi ở bất kỳ user nào thì rollback cả batch. Không gọi restore đơn nhiều lần với transaction riêng. Unique index ADMIN vẫn là lớp bảo vệ cuối, lỗi unique trả 409.

Thành công trả 200 với envelope data { restoredCount: N }; dọn cache identity mọi ID sau commit, tiếp tục khi Redis lỗi và giữ giới hạn TTL 60 giây hiện có. Các lỗi nội bộ không chứa thông tin ghi dữ liệu trong response/log.

### 3. Danh sách user và ngày lọc


Dùng cùng where cho items/count; search là OR name/email contains không phân biệt hoa thường, kết hợp AND với status, tenant và các khoảng ngày. Mặc định loại DELETED. Dùng orderBy created_at desc, id desc và phân trang offset giống module tenants.

Ngày nhận YYYY-MM-DD, kiểm tra ngày lịch thực; chuyển đầu ngày giờ Việt Nam sang UTC, dùng gte cho cận đầu và lt đầu ngày kế tiếp cho cận cuối. Không dùng 23:59:59.999 vì database có microsecond. Giữ tên trường createdAt/updatedAt như API hiện có, còn tên cột database vẫn snake_case. Thêm index phục vụ tenant/status và created_at/id; không thêm công cụ tìm kiếm hoặc thư viện mới ở giai đoạn này.

### 4. Cursor tenant ACTIVE

Đăng ký route tĩnh active trước :id để không đi vào ParseUUIDPipe. Dùng keyset theo (created_at, id), điều kiện status ACTIVE và cặp khóa nhỏ hơn cặp trong cursor, ORDER BY created_at DESC, id DESC, lấy limit+1 để tính hasMore. Response bọc data { items, nextCursor, hasMore }; không count tổng.

Cursor base64url của payload có phiên bản, timestamp chuẩn có đầy đủ độ chính xác PostgreSQL và UUID; kiểm tra kích thước/cấu trúc/giá trị, dùng truy vấn tham số hóa. Chỉ base64url, không coi cursor là quyền truy cập. Không phụ thuộc việc tìm lại hàng mốc vì tenant có thể đổi trạng thái. Không đưa Date JavaScript đã làm tròn mili giây vào cursor: truy vấn timestamp chính xác dạng chuỗi UTC từ PostgreSQL để tạo token và so sánh. Đây là lý do không dùng offset hoặc chỉ created_at. Các tenant được thêm mới phía trước cursor xuất hiện khi tải lại từ đầu; không hứa snapshot bất biến giữa nhiều lần gọi.

Không cache endpoint cursor ban đầu để lọc ACTIVE theo trạng thái hiện tại; API tenants hiện có giữ cache/version như cũ. Danh sách cursor chỉ lọc tenant ACTIVE, không lọc đăng ký gói; API ghi user là nơi quyết định đủ điều kiện.

### 5. Mật khẩu và identity

Đặt mật khẩu trực tiếp bằng argon2 như auth; không cần mật khẩu cũ, không trả mật khẩu, không lưu vào log, không đổi status. DELETED phải khôi phục trước khi sửa mật khẩu. Không sửa cơ chế reset token/email hiện tại và không thêm cưỡng bức đăng xuất mọi session; mật khẩu mới tác động lần đăng nhập tiếp theo, session hiện hữu tiếp tục theo chính sách hiện tại. Đây là giới hạn vận hành cần nêu trong tài liệu API.

Sau thay đổi name/status, xóa mềm hoặc khôi phục, xóa auth:identity:<userId> sau commit để lần /me kế tiếp đọc lại dữ liệu. Không tạo cache danh sách user mới. Lỗi Redis sau commit không được báo như thể database đã rollback: ghi nhận lỗi không chứa thông tin nhạy cảm và cho cache cũ hết hạn tối đa 60 giây theo chính sách hiện tại; việc ghi user vẫn thành công. Không hứa thu hồi tức thời các session hoặc request đã đang chạy.

## Rủi ro / Đánh đổi

- [Dữ liệu cũ có nhiều ADMIN ACTIVE] → Kiểm tra trước migration, dừng và báo xung đột; không tự sửa dữ liệu nghiệp vụ.
- [Đua với đổi gói hoặc kích hoạt] → Dùng khóa đăng ký chung, unique index và kiểm thử PostgreSQL với kết nối độc lập; mock đơn lẻ không chứng minh được an toàn đồng thời. Theo yêu cầu người dùng, change này không chạy test database hoặc Docker; chỉ kiểm tra bằng unit test và ghi nhận giới hạn kiểm chứng này.
- [RLS hoặc quyền database chặn index/truy vấn] → Kiểm tra quyền trên môi trường triển khai, không tắt RLS.
- [Index predicate phụ thuộc UUID ADMIN] → Tra UUID tại migration và giữ role hiện có; nếu vận hành thay role phải cập nhật index cùng migration tương ứng.
- [Cursor thời gian bị làm tròn] → Giữ độ chính xác microsecond trong payload và test các hàng khác nhau dưới một mili giây.
- [Cache identity được ghi lại từ request cũ đang chạy] → Giữ giới hạn nhất quán cuối cùng tối đa TTL hiện tại; cơ chế phiên bản identity/thu hồi toàn session nằm ngoài change.

## Kế hoạch migration và triển khai

1. Chạy truy vấn kiểm tra trùng ADMIN ACTIVE và sự tồn tại role ADMIN; xử lý dữ liệu xung đột bằng quyết định vận hành riêng nếu có.
2. Áp dụng migration index và index truy vấn, không thay role/status dữ liệu cũ. Kiểm tra RLS/quyền và chạy Prisma generate/validate.
3. Triển khai backend users và cursor, cập nhật Swagger; xác minh API tenants/auth cũ giữ hợp đồng.
4. Kiểm tra API với hơn 100 tenant ACTIVE, tenant thiếu gói và gói đã đầy.
5. Rollback backend về bản trước nếu cần; dữ liệu user đã tạo/sửa không tự đảo ngược. Chỉ bỏ index mới bằng migration rollback có kiểm soát nếu thật sự cần, không xóa user hoặc role.
