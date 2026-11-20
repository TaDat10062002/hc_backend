# Thiết kế

## Bối cảnh

Xem proposal.md về mục đích và hai spec trong specs/ về hợp đồng. Backend đã có SuperadminAuthService, response envelope, argon2 và cache auth:identity:<userId> với TTL 60 giây. users đã có tenant_id, role_id, avatar_url, status và timestamp; email được chuẩn hóa bằng check constraint và unique toàn bảng. Chưa có module users. Tenant có một đăng ký duy nhất, tham chiếu packages.max_users. Luồng đổi gói hiện khóa hàng tenant_registrations; hạ gói thủ công đếm ACTIVE và INACTIVE. Frontend có feature tenants làm mẫu nhưng chưa có route users.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** tách module platform/users theo controller/service/repository/DTO hiện có; đặt quyết định nghiệp vụ ở server; bảo vệ tính nguyên tử khi nhiều thao tác user hoặc đổi gói cùng diễn ra. Feature frontend mới nằm tại ../frontend/src/features/users với components, hooks, services, types.

**Ngoài phạm vi:** không đổi hành vi đăng nhập, session hoặc API của feature cũ; không thêm hệ thống quản lý role, tự tạo gói, gửi mật khẩu qua email, xóa cứng hay tính lại user cũ khi tenant mất ACTIVE. Chỉ các thay đổi được nêu ở đây thuộc change này.

## Quyết định

### 1. Hợp đồng API và các mặc định kỹ thuật

Tái sử dụng SuperadminAuthService.authorize trên mọi route; query tài khoản thực tế trước khi truy cập dữ liệu. Tất cả truy vấn user đều giới hạn tenant_id khác null và role không phải SUPERADMIN; tài khoản role null có tenant vẫn nằm trong phạm vi, và chỉ có thể được gán ADMIN/EDITOR khi sửa role.

| Phương thức | Đường dẫn dưới /api/v1 | Nội dung |
| --- | --- | --- |
| POST | /users | name, email, password, tenant_id, role; mặc định ACTIVE |
| GET | /users | page, limit, search, status, tenant_id, created_from/to, updated_from/to |
| GET | /users/:id | Chi tiết, gồm user DELETED |
| PATCH | /users/:id | Sửa một phần name, email, avatar_url, role, tenant_id |
| PATCH | /users/:id/status | status ACTIVE hoặc INACTIVE |
| DELETE | /users/:id | Xóa mềm |
| POST | /users/:id/restore | DELETED về ACTIVE |
| PATCH | /users/:id/password | newPassword |
| GET | /tenants/active | limit, cursor; chỉ tenant ACTIVE |

Các tên trường, PATCH sửa một phần, user tạo mới ACTIVE, độ dài mật khẩu 10–128 và ngày lọc theo Asia/Ho_Chi_Minh là mặc định thiết kế để hợp đồng đủ cụ thể; độ dài lấy từ validation auth hiện tại (mô tả Swagger auth có chỗ ghi 12 nhưng validator là 10). Không sửa validator auth trong change này. Không có bulk users vì chưa được yêu cầu.

DTO phải từ chối field lạ, UUID sai, body sửa rỗng và giá trị không hợp lệ; chuẩn hóa tên/email theo schema. avatar_url cho null để xóa; không tự thay email_verified_at. PUT thay toàn bộ được cân nhắc nhưng PATCH phù hợp yêu cầu sửa thông tin khi cần. Response map rõ các trường công khai, tuyệt đối không serialize nguyên hàng có password_hash. 400 cho sai input; 404 cho tài nguyên không tồn tại/ngoài phạm vi; 409 cho trùng email, trạng thái, hạn mức hoặc ADMIN xung đột.

### 2. Ràng buộc và xử lý đồng thời

Dùng transaction cho từng thao tác ghi user. Với tenant liên quan, khóa hàng đăng ký bằng SELECT FOR UPDATE theo thứ tự tenant_id cố định, tiếp đến khóa hàng tenant theo cùng thứ tự, rồi đọc lại/khóa user trước khi quyết định. Khi chuyển tenant, lấy đủ hai tenant nguồn/đích; nếu đọc lại thấy user đã đổi tenant so với lần xác định ban đầu thì rollback và thử lại có giới hạn, không tiếp tục với tập khóa thiếu. Mọi route sửa user dùng cùng thứ tự khóa để tránh deadlock. Hash mật khẩu trước khi giữ khóa.

Khóa đăng ký dùng chung điểm tuần tự hóa với changePackage hiện có: sau khi có khóa mới đọc package_id và max_users, kiểm tra trạng thái tenant/đăng ký, đếm user và ghi. Đọc gói trong transaction; nếu cần khóa hàng packages thì lấy sau tenant/user theo thứ tự cố định. Cách này tốt hơn chỉ count trước transaction hoặc chỉ khóa user, vì hai request tạo user chưa có cùng hàng user để khóa. Khóa tenant khiến đổi status tenant phải chờ thao tác tiếp nhận hoàn tất. Không giữ khóa qua cuộc gọi Redis.

Số user được tính là count tenant_id với status IN (ACTIVE, INACTIVE), không phụ thuộc role. Tạo/khôi phục/chuyển khác tenant tăng một suất; cùng tenant không tăng. Đổi ACTIVE/INACTIVE, sửa role/thông tin không bị chặn chỉ vì đang quá hạn mức, bởi không tăng số lượng. Các điều kiện tenant ACTIVE/đăng ký ACTIVE chỉ áp dụng cho ba thao tác tiếp nhận đã chốt; không tự mở rộng sang sửa tên hay đổi trạng thái user hiện có.

Kiểm tra ADMIN ACTIVE loại chính ID user đang sửa. Chặn chuyển nếu role đọc lại trước sửa là ADMIN, kể cả body đồng thời hạ role. User không phải ADMIN có thể đổi tenant và role trong cùng PATCH; kiểm tra ADMIN ACTIVE ở tenant đích theo trạng thái cuối cùng. Mọi lỗi rollback toàn bộ, không thay tenant trước rồi sửa role sau.

Bổ sung unique index có điều kiện trên users(tenant_id) cho status ACTIVE và role_id của ADMIN. Vì role_id được sinh khác nhau giữa môi trường, migration tra roles.code='ADMIN' rồi dùng UUID thực tế để tạo predicate; không hard-code UUID từ máy phát triển và không thêm cột role trùng lặp. Nếu thiếu role ADMIN hoặc đã có nhiều ADMIN ACTIVE cùng tenant, migration dừng với thông tin định danh cần xử lý, không tự hạ role/trạng thái. Hiện không có API sửa/xóa danh mục role; UUID ADMIN là tham chiếu ổn định. Index bảo vệ cả đường tạo ADMIN từ kích hoạt tenant; map lỗi unique tương ứng về 409.

Luồng kích hoạt đăng ký hiện có khóa đăng ký trước tạo ADMIN; giữ thứ tự này, kiểm tra tương thích index mới và rollback khi xung đột. Không thêm đường bỏ qua hạn mức. Hạ Pro tự động chưa triển khai: phối hợp khi change đó được áp dụng, giữ ngoại lệ cho phép tồn tại user vượt Free sau hạ tự động; module mới vẫn chặn thao tác tăng user khi tenant đã đầy. Không sửa artifact của change đó.

### 3. Danh sách user và ngày lọc

Dùng cùng where cho items/count; search là OR name/email contains không phân biệt hoa thường, kết hợp AND với status, tenant và các khoảng ngày. Mặc định loại DELETED. Dùng orderBy created_at desc, id desc và phân trang offset giống module tenants.

Ngày nhận YYYY-MM-DD, kiểm tra ngày lịch thực; chuyển đầu ngày giờ Việt Nam sang UTC, dùng gte cho cận đầu và lt đầu ngày kế tiếp cho cận cuối. Không dùng 23:59:59.999 vì database có microsecond. Giữ giao diện createdAt/updatedAt như API hiện có, còn tên cột database vẫn snake_case. Thêm index phục vụ tenant/status và created_at/id; không thêm công cụ tìm kiếm hoặc thư viện mới ở giai đoạn này.

### 4. Cursor tenant ACTIVE

Đăng ký route tĩnh active trước :id để không đi vào ParseUUIDPipe. Dùng keyset theo (created_at, id), điều kiện status ACTIVE và cặp khóa nhỏ hơn cặp trong cursor, ORDER BY created_at DESC, id DESC, lấy limit+1 để tính hasMore. Response bọc data { items, nextCursor, hasMore }; không count tổng.

Cursor base64url của payload có phiên bản, timestamp chuẩn có đầy đủ độ chính xác PostgreSQL và UUID; kiểm tra kích thước/cấu trúc/giá trị, dùng truy vấn tham số hóa. Chỉ base64url, không coi cursor là quyền truy cập. Không phụ thuộc việc tìm lại hàng mốc vì tenant có thể đổi trạng thái. Không đưa Date JavaScript đã làm tròn mili giây vào cursor: truy vấn timestamp chính xác dạng chuỗi UTC từ PostgreSQL để tạo token và so sánh. Đây là lý do không dùng offset hoặc chỉ created_at. Các tenant được thêm mới phía trước cursor xuất hiện khi tải lại từ đầu; không hứa snapshot bất biến giữa nhiều lần gọi.

Không cache endpoint cursor ban đầu để lọc ACTIVE theo trạng thái hiện tại; API tenants hiện có giữ cache/version như cũ. Danh sách cursor chỉ lọc tenant ACTIVE, không lọc đăng ký gói; API ghi user là nơi quyết định đủ điều kiện.

### 5. Mật khẩu và identity

Đặt mật khẩu trực tiếp bằng argon2 như auth; không cần mật khẩu cũ, không trả mật khẩu, không lưu vào log, không đổi status. DELETED phải khôi phục trước khi sửa mật khẩu. Không sửa cơ chế reset token/email hiện tại và không thêm cưỡng bức đăng xuất mọi session; mật khẩu mới tác động lần đăng nhập tiếp theo, session hiện hữu tiếp tục theo chính sách hiện tại. Đây là giới hạn vận hành cần nêu trong tài liệu API.

Sau thay đổi name/email/avatar/role/tenant/status hoặc khôi phục, xóa auth:identity:<userId> sau commit để lần /me kế tiếp đọc lại dữ liệu. Không tạo cache danh sách user mới. Lỗi Redis sau commit không được báo như thể database đã rollback: ghi nhận lỗi không chứa thông tin nhạy cảm và cho cache cũ hết hạn tối đa 60 giây theo chính sách hiện tại; việc ghi user vẫn thành công. Không hứa thu hồi tức thời các session hoặc request đã đang chạy.

### 6. Frontend

Tạo feature users độc lập, route /users và mục menu trong khu vực SUPERADMIN; tái sử dụng component UI, API client, xử lý lỗi và mẫu trang tenants. Chỉ thêm service/hook/state cho feature mới; không thay logic API/state của feature tenants hoặc registrations.

Bộ lọc user reset về trang 1 khi thay đổi; hiển thị các trạng thái, ngày tạo/cập nhật và tenant. Form tạo/sửa có tên, email, avatar khi sửa, role, tenant và mật khẩu ban đầu khi tạo. Bộ chọn tenant dùng /tenants/active với nút tải thêm, nối items và loại trùng ID; thay bộ lọc/dỡ component hủy request cũ. Khi sửa user thuộc tenant không ACTIVE, vẫn hiển thị tenant hiện tại từ chi tiết như lựa chọn đang lưu, còn các tenant đích chỉ từ API ACTIVE. ADMIN không được đổi tenant trên UI và server vẫn kiểm tra độc lập.

Các thao tác xóa, khôi phục, đổi trạng thái và mật khẩu dùng xác nhận/feedback phù hợp. Làm sạch trường mật khẩu khi đóng dialog; không lưu trong localStorage. Khi nhận 409, hiển thị thông báo nghiệp vụ từ server và giữ form để sửa. Không suy ra hạn mức chỉ từ danh sách cursor vì không có thông tin gói trong endpoint này.

## Rủi ro / Đánh đổi

- [Dữ liệu cũ có nhiều ADMIN ACTIVE] → Kiểm tra trước migration, dừng và báo xung đột; không tự sửa dữ liệu nghiệp vụ.
- [Đua với đổi gói hoặc kích hoạt] → Dùng khóa đăng ký chung, unique index và kiểm thử PostgreSQL với kết nối độc lập; mock đơn lẻ không chứng minh được an toàn đồng thời.
- [RLS hoặc quyền database chặn index/truy vấn] → Kiểm tra quyền trên môi trường triển khai, không tắt RLS.
- [Index predicate phụ thuộc UUID ADMIN] → Tra UUID tại migration và giữ role hiện có; nếu vận hành thay role phải cập nhật index cùng migration tương ứng.
- [Cursor thời gian bị làm tròn] → Giữ độ chính xác microsecond trong payload và test các hàng khác nhau dưới một mili giây.
- [Cache identity được ghi lại từ request cũ đang chạy] → Giữ giới hạn nhất quán cuối cùng tối đa TTL hiện tại; cơ chế phiên bản identity/thu hồi toàn session nằm ngoài change.

## Kế hoạch migration và triển khai

1. Chạy truy vấn kiểm tra trùng ADMIN ACTIVE và sự tồn tại role ADMIN; xử lý dữ liệu xung đột bằng quyết định vận hành riêng nếu có.
2. Áp dụng migration index và index truy vấn, không thay role/status dữ liệu cũ. Kiểm tra RLS/quyền và chạy Prisma generate/validate.
3. Triển khai backend users và cursor, cập nhật Swagger; xác minh API tenants/auth cũ giữ hợp đồng.
4. Triển khai frontend users sau khi backend sẵn sàng. Kiểm tra với tenant có hơn 100 lựa chọn, tenant thiếu gói và gói đã đầy.
5. Rollback giao diện/backend về bản trước nếu cần; dữ liệu user đã tạo/sửa không tự đảo ngược. Chỉ bỏ index mới bằng migration rollback có kiểm soát nếu thật sự cần, không xóa user hoặc role.
