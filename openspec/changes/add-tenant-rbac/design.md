# Thiết kế

## Bối cảnh

Xem proposal.md về mục đích và hai spec về hợp đồng. Backend dùng NestJS, Prisma/PostgreSQL và Redis; các module platform có controller/service/repository/DTO, session cookie và response envelope dùng chung.

Các điểm đã kiểm tra trong mã nguồn:

- `prisma/schema.prisma`: roles hiện gồm id/code/name/description, code unique toàn bảng; users.role_id nullable với FK ON DELETE RESTRICT. Có role chung SUPERADMIN, ADMIN, EDITOR từ migration trước.
- `src/modules/platform/users/users.repository.ts`: tạo user nhận ADMIN/EDITOR và tìm role bằng code; thao tác ghi khóa đăng ký, tenant rồi user. Tenant user cố định, có kiểm tra hạn mức và ADMIN ACTIVE duy nhất. Controller không còn PATCH thông tin user dù service/repository vẫn còn phương thức nội bộ.
- `src/modules/platform/tenant-registrations/tenant-registrations.repository.ts`: kích hoạt tìm ADMIN bằng code; changePackage khóa đăng ký rồi thay toàn bộ tenant_permissions trong transaction.
- `src/modules/auth/auth.repository.ts`: identity mới có role code nhưng permissions luôn rỗng. `auth.service.ts` lưu bản sao identity vào session và cache auth:identity:<userId> với TTL 60 giây.
- `src/modules/platform/tenants/tenant-cursor.ts` có định dạng cursor; repository hiện tìm lại hàng mốc qua Prisma cursor. Không sao chép cách này cho role bị xóa cứng: cursor role phải giữ đủ giá trị để tiếp tục dù hàng mốc đã mất.
- `scripts/create-superadmin.mjs` chọn role theo code; migration ADMIN ACTIVE dùng UUID của ADMIN. Phải giữ UUID đó và phân biệt role chung với role tenant.
- Chưa có spec chính trong openspec/specs; các change user/auth/đổi gói đang tồn tại là ngữ cảnh phối hợp. Hạ Pro tự động vẫn là kế hoạch chưa triển khai.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** bổ sung tenant scope vào model role mà giữ dữ liệu cũ; quyết định quyền bằng dữ liệu hiện hành; dùng transaction và thứ tự khóa tương thích với user/đổi gói; API đủ cụ thể để frontend tích hợp sau.

**Ngoài phạm vi:** không tạo framework phân quyền tổng quát, bảng user_roles, guard cho mọi endpoint cũ, audit log mới, worker hạ gói, tự chuyển EDITOR chung thành nhiều role tenant hoặc migration tự sửa dữ liệu bất thường. SUPERADMIN/ADMIN tiếp tục được nhận diện bằng role hệ thống, không bằng permissionCodes do tenant tạo.

## Quyết định

### 1. Tổ chức module và phân quyền

Thêm `src/modules/platform/tenant-rbac/` với hai controller mỏng cho hai nhóm route, một service/repository dùng chung, DTO và helper cursor. Đăng ký module vào AppModule; tái sử dụng PrismaModule/RedisModule và hợp đồng response hiện có. Không thêm dependency hoặc nhân đôi logic nghiệp vụ theo người gọi.

Một dịch vụ phân quyền dùng chung cho tám thao tác đọc tài khoản người gọi từ database theo session.userId: thiếu/không ACTIVE trả 401. Với route `/api/v1/tenants/{tenant_id}/...`, chỉ SUPERADMIN chung được chọn tenant qua path; ADMIN bị 403 kể cả ID tenant của chính mình. Với route `/api/v1/tenant/...`, chỉ ADMIN chung được truy cập và tenant đích lấy trực tiếp từ user.tenant_id hiện hành; ADMIN có tenant null hoặc người gọi SUPERADMIN/role khác trả 403. Kiểm tra cả roles.tenant_id IS NULL; không tin session.role, session.tenantId, cache hoặc tenant do client gửi. Chỉ dùng dịch vụ này trong module mới; không nới lỏng SuperadminAuthService của các API platform khác.

Sau xác thực/ủy quyền, tạo ngữ cảnh nội bộ gồm actor và resolvedTenantId rồi kiểm tra tenant tồn tại. SUPERADMIN lấy resolvedTenantId từ path đã kiểm tra UUID; ADMIN lấy từ tài khoản đang đăng nhập, không nhận tham số tenant qua path/query/body. Query/body có tenant_id ở route ADMIN trả 400; header hoặc cursor không được dùng làm nguồn chọn tenant. Service/repository chỉ dùng resolvedTenantId cho mọi truy vấn role/user/snapshot. Các ID ngoài tenant và role chung trả 404. Tenant tồn tại được quản lý RBAC theo phạm vi trên; không thêm điều kiện tenant/đăng ký phải ACTIVE để quản lý cấu hình. Snapshot rỗng là kết quả hợp lệ.

Lựa chọn này giữ hai vai trò quản trị rõ ràng. Không cấp quyền quản lý RBAC cho role tùy chỉnh vì chưa có yêu cầu và dễ tạo đường tự nâng quyền.

### 2. Model dữ liệu và tương thích role chung

Mở rộng bảng roles:

| Cột/ràng buộc | Thiết kế |
| --- | --- |
| id | UUID hiện có, giữ nguyên khi migration |
| tenant_id | UUID nullable, FK tenants; null là role chung, khác null là role tenant |
| code/name/description | Giữ dữ liệu cũ; role tenant dùng validation theo spec |
| created_at/updated_at | timestamptz(6), default now(); backfill role cũ ở migration, giữ created_at bất biến |
| Unique role tenant | Unique (tenant_id, code); PostgreSQL cho nhiều tenant_id null nên cần ràng buộc riêng cho role chung |
| Unique role chung | Partial unique index trên code WHERE tenant_id IS NULL |
| Check role tenant | code chuẩn viết hoa, khớp định dạng và khác SUPERADMIN/ADMIN; không áp check chuẩn hóa mới lên role chung cũ |
| Index danh sách | (tenant_id, created_at DESC, id DESC) |

Xóa unique code toàn bảng sau khi có các ràng buộc thay thế. Giữ UUID/user liên kết của mọi role cũ, đánh dấu tenant_id null. EDITOR chung vẫn dùng bởi API tạo user; không cho CRUD hoặc làm role đích qua module tenant. Role tenant code EDITOR được phép nếu cần, nhưng lookup role chung luôn thêm tenant_id null để không nhầm.

Đổi `roles.findUnique({ where: { code } })` trong users và kích hoạt đăng ký sang truy vấn có tenant_id null, được bảo vệ duy nhất bởi index partial. Sửa script create-superadmin tương tự. Không sửa migration lịch sử; các thay đổi nằm trong migration mới. Giữ UUID ADMIN và index một ADMIN ACTIVE hiện có.

Bảng role_permissions chỉ cần hai cột nghiệp vụ:

| Cột/ràng buộc | Thiết kế |
| --- | --- |
| role_id | UUID NOT NULL, FK roles.id ON DELETE CASCADE |
| code | varchar(100) NOT NULL, giữ nguyên mã snapshot |
| Khóa chính | (role_id, code) |

Không FK code trực tiếp sang tenant_permissions: snapshot bị xóa và tạo lại khi đổi gói, còn quyền cấu hình phải sống qua hạ gói. Không thêm tenant_id trùng lặp trong role_permissions; tenant xác định qua role. Validation cùng transaction bảo đảm mã mới thuộc snapshot. Mã cũ còn lưu nhưng ngoài snapshot không có hiệu lực. Không phụ thuộc việc catalog toàn hệ thống còn giữ mã đó.

Giữ users.role_id ON DELETE RESTRICT và thêm index users(role_id) không có điều kiện status, phục vụ kiểm tra mọi tham chiếu. Không đổi thành SET NULL vì người dùng đã chọn chặn xóa. Kiểm tra phạm vi user-role tại server trong transaction; không thêm trigger hay composite FK làm hỏng quan hệ role chung nullable hiện có.

### 3. Hợp đồng HTTP

Tám thao tác có hai nhóm route, tổng cộng 16 tổ hợp method/path, dùng chung hợp đồng dữ liệu:

| Người gọi | Prefix | Nguồn tenant |
| --- | --- | --- |
| SUPERADMIN | `/api/v1/tenants/{tenant_id}` | UUID trên path do SUPERADMIN chọn |
| ADMIN | `/api/v1/tenant` | user.tenant_id hiện hành, tra theo session.userId |

Mỗi hậu tố ở bảng dưới được ghép với cả hai prefix. Ví dụ GET `/api/v1/tenants/{tenant_id}/roles` chỉ cho SUPERADMIN và GET `/api/v1/tenant/roles` chỉ cho ADMIN. Route ADMIN không có path/query/body tenant_id. Dùng envelope success/message/data hiện có; create trả 201, các thao tác thành công khác trả 200.

| Method | Route | Input chính | data |
| --- | --- | --- | --- |
| GET | /permissions | Không query | Mảng code/name/description/groupCode/displayOrder |
| GET | /roles | cursor?, limit?=20, search? | items, nextCursor, hasMore |
| POST | /roles | code, name, description?, permissionCodes | Chi tiết role |
| DELETE | /roles | ids | deletedCount |
| GET | /roles/{id} | UUID id | Chi tiết role |
| PATCH | /roles/{id} | Một hoặc nhiều trường role | Chi tiết role |
| POST | /roles/bulk-assign | role_id, user_ids | assignedCount |
| POST | /roles/bulk-unassign | role_id, user_ids | unassignedCount |

Chi tiết role gồm id, tenant_id, code, name, description, createdAt, updatedAt, permissionCodes và effectivePermissionCodes; hai mảng mã quyền sắp code tăng dần. Item danh sách chỉ gồm id, tenant_id, code, name, description, createdAt, updatedAt để không tải toàn bộ quyền mỗi trang. Không đưa user hoặc dữ liệu xác thực vào response role.

Đăng ký các route tĩnh bulk-assign/bulk-unassign rõ ràng, trước route động khi cần. Swagger có tag Tenant RBAC, cookie auth, body DELETE, ví dụ cursor và bảng lỗi; thể hiện đủ hai nhóm route và chỉ nhóm SUPERADMIN có path parameter tenant_id. 400 cho input, code đặc quyền, quyền ngoài snapshot hoặc tenant_id trong query/body không hỗ trợ; 401/403 cho người gọi, gồm ADMIN gọi nhóm route chọn tenant; 404 cho tài nguyên ngoài phạm vi; 409 cho trùng code, role đang được dùng hoặc unassign sai role. Lỗi database không được trả nguyên văn.

Các mặc định kỹ thuật được chọn để hợp đồng hoàn chỉnh: limit tối đa 100; batch 1–100 UUID, chuẩn hóa UUID chữ thường trước phát hiện trùng; search trim tối đa 150 ký tự, rỗng coi như không lọc; description là string hoặc null; code/name bắt buộc khi tạo, permissionCodes bắt buộc và có thể rỗng. Code trim/viết hoa trước kiểm tra; mã quyền không đổi hoa/thường. Không có giới hạn số role theo gói vì chưa được yêu cầu.

PATCH bỏ qua trường thì giữ nguyên, description null thì xóa mô tả, body rỗng hoặc null ở trường khác trả 400. permissionCodes được gửi là thay toàn bộ, không merge. PATCH metadata sau hạ gói giữ quyền cũ ngoài gói; PATCH gửi lại toàn bộ quyền phải loại các mã ngoài snapshot hoặc sẽ bị từ chối.

### 4. Cursor độc lập hàng mốc

Sử dụng keyset thật theo (created_at, id), ORDER BY created_at DESC, id DESC và lấy limit+1. Cursor base64url chứa version, tenantId, search đã chuẩn hóa, timestamp UTC đầy đủ sáu chữ số phần giây và UUID. Token giới hạn 2048 ký tự; kiểm tra encoding/cấu trúc/phiên bản/UUID/thời gian. Tenant trong cursor phải khớp resolvedTenantId đã xác định độc lập từ path SUPERADMIN hoặc tài khoản ADMIN, search khớp query; không lấy tenant từ cursor để chọn dữ liệu. Đổi limit vẫn được, đổi search thì phải bỏ cursor.

Đọc timestamp chính xác dạng chuỗi từ PostgreSQL và so sánh trong database, không dùng Date JavaScript bị làm tròn mili giây để tạo mốc. Truy vấn tham số hóa lấy các cặp nhỏ hơn mốc; không tìm lại hàng mốc, không offset, không count. Cursor không ký và không phải bằng chứng được truy cập: luôn kiểm tra tenant của người gọi và áp điều kiện tenant độc lập. Chỉnh token chỉ thay vị trí trong danh sách tenant đã được phép.

Không cache danh sách role ban đầu; dữ liệu tạo mới phía trước cursor xuất hiện khi tải lại từ đầu. Không hứa snapshot bất biến xuyên nhiều request. Chọn cách này thay Prisma cursor hiện có vì role có thể bị xóa cứng giữa hai trang.

### 5. Ghi nguyên tử và thứ tự khóa

Các thao tác ghi dùng transaction, cùng điểm tuần tự hóa với users/changePackage: khóa hàng tenant_registrations theo tenant_id nếu tồn tại, rồi khóa hàng tenants. Sau đó khóa các role liên quan theo id, cuối cùng khóa người gọi và user đích theo id trước kiểm tra/ghi. Tất cả luồng RBAC dùng cùng thứ tự; không giữ khóa khi gọi Redis.

Trong transaction, đọc lại trạng thái/role/tenant người gọi sau khóa; không tin kết quả authorize ngoài transaction để quyết định ghi. Kiểm tra lại người gọi đúng nhóm route; với ADMIN, user.tenant_id đọc lại phải bằng resolvedTenantId đã khóa, nếu không thì từ chối và rollback thay vì dùng tenant cũ. Với tài khoản quản trị bị vô hiệu hóa trước bước kiểm tra này, không cho thao tác ghi tiếp. SUPERADMIN không là user đích của module, tránh thêm đường thay role quản trị trong các batch.

Create/update role lấy khóa đăng ký trước đọc snapshot và validation. Nếu hạ gói đã commit trước thì quyền ngoài gói bị từ chối; nếu cập nhật role commit trước thì hạ gói vẫn giữ cấu hình và giao quyền tự giảm. Check rồi ghi ngoài transaction không đủ vì snapshot có thể đổi ở giữa.

Bulk assign/unassign khóa toàn bộ user đích và đọc lại trước kiểm tra: đủ mọi ID, tenant đúng, role hiện tại không SUPERADMIN/ADMIN. Mặc định thiết kế là áp dụng cho mọi status mà không thay status; đây là cập nhật cấu hình, không phải khôi phục user. Không gọi kiểm tra admission/hạn mức vì không tăng số user. Chỉ user có role_id thực sự đổi mới cập nhật updated_at và được tính vào count.

Bulk unassign dùng cả role_id làm điều kiện để request cũ không gỡ role mới: user null là không đổi; user mang role khác trả 409 cho toàn bộ batch. Không tự bỏ qua những user sai role vì sẽ che xung đột người quản trị.

Xóa khóa các role theo id, kiểm tra đủ ID rồi kiểm tra EXISTS trên users.role_id thuộc tập role, không thêm điều kiện tenant hoặc status của user. Chỉ một tham chiếu là rollback/409; nếu không có thì delete role để FK cascade xóa role_permissions. FK RESTRICT là lớp bảo vệ cuối cho đường ghi khác; map vi phạm FK do tham chiếu user thành 409. Không cascade user, không tự unassign, không xóa một phần.

Role đích của gán/gỡ phải tồn tại và thuộc tenant ngay cả khi user đã có role/null. Xóa role và gán role cùng tenant được tuần tự hóa bởi khóa tenant/role: gán trước thì xóa bị chặn; xóa trước thì gán 404. Unique index là bảo vệ cuối chống tạo/đổi code đồng thời. Retry hữu hạn tối đa ba lần cho deadlock/serialization conflict phù hợp cách repository user hiện tại; hết lượt trả 409 yêu cầu thử lại.

### 6. Quyền hiệu lực và dữ liệu identity hiện hành

```text
users.role_id --> roles.id --> role_permissions.code
       |                             |
       v                             v
users.tenant_id --> tenant_permissions.permission_code
                                     |
                                     v
                       effective_permissions
```

Một truy vấn đọc database nhất quán lấy user hiện hành, role, tenant của role và giao các mã. Dùng một statement tham số hóa, hoặc transaction read-only có snapshot nhất quán nếu cần nhiều statement; không để các SELECT rời ở READ COMMITTED trộn role/snapshot từ hai trạng thái. Trả map chỉ các mã hiệu lực với giá trị true. Role null, không thuộc tenant user hoặc snapshot rỗng trả map rỗng.

Không tái sử dụng permissions trong session hay cache identity như nguồn quyền. Giữ cache 60 giây cho phần hồ sơ nếu cần, nhưng mỗi lần tải identity qua currentUser/currentSession/cachedCurrentUser đều lấy lại phần phân quyền (role code, tenant và permissions) từ database hiện hành và ghi đè bản cũ trước khi trả. Lookup dùng userId, không dựa vào role/tenant cache. Kiểm tra user tồn tại và trạng thái hợp lệ theo auth hiện có; lỗi nguồn quyền không fallback sang quyền cũ. Session vẫn lưu bản sao để tương thích định dạng, lần đọc tiếp theo phải làm mới.

Chọn đọc trực tiếp phần phân quyền thay cache có version/outbox vì yêu cầu thu hồi quyền sau commit cần chính xác, trong khi PostgreSQL/Redis không commit chung. Chỉ xóa cache sau ghi không đủ: có thể thất bại hoặc request đọc cũ ghi lại cache sau lần xóa. Không triển khai cơ chế version/queue mới cho phạm vi này.

SUPERADMIN/ADMIN chung giữ permissions rỗng như trước; quyền quản trị tám API được xác định riêng bởi role hệ thống và tenant, không suy từ map. EDITOR chung cũng giữ permissions rỗng đến khi được gán role tenant. Mở rộng guard nghiệp vụ sử dụng các mã quyền trên toàn ứng dụng là việc khác; không tuyên bố tám API đã áp quyền cho mọi route cũ.

Sau gán/gỡ, dọn auth:identity của user đích và tăng users:cache:version để danh sách/chi tiết user không hiển thị role cũ. Sau đổi code role, dọn identity của mọi user tham chiếu và tăng version danh sách user. Dọn cache là làm mới dữ liệu hiển thị, không phải lớp bảo đảm thu hồi quyền; lỗi sau commit được ghi nhận an toàn, tiếp tục xử lý các key còn lại, không báo rollback database. Cache profile/list hiện có vẫn có thể cũ tới TTL khi Redis lỗi; quyền hiệu lực không chịu giới hạn đó.

### 7. Nâng/hạ gói và tương thích các change

Luồng changePackage hiện có tiếp tục thay toàn bộ tenant_permissions và cập nhật đăng ký trong một transaction. Không thêm FK snapshot làm deleteMany thất bại, không sửa role_permissions khi đổi gói. Cách tính giao tự phản ánh snapshot đã commit nên không cần cập nhật từng user hoặc từng role lúc nâng/hạ, không cần cache quyền riêng để vô hiệu hóa.

Giữ nguyên kiểm tra max_users, started_at/ended_at và trạng thái hiện có của kích hoạt/nâng/hạ. Change auto-downgrade-expired-pro chưa triển khai; tài liệu chỉ ghi điểm tích hợp: worker tương lai phải dùng cùng khóa đăng ký, giữ role_permissions và để resolver đọc snapshot đã commit. Không tạo worker/job ở change này.

Spec add-tenant-user-management trước đây loại cập nhật role khỏi PATCH thông tin user. Tính năng mới thêm hai endpoint chuyên biệt cho role tenant không đặc quyền, không mở lại route PATCH bị loại bỏ, không đổi tenant và không cho sửa role ADMIN. Spec auth trước đây coi permissions rỗng là trạng thái hiện tại; change này bổ sung hành vi mới có chủ đích cho role tenant. Không chỉnh artifact change khác để che các điểm khác biệt này.

### 8. Kiểm chứng khi triển khai

- HTTP/Swagger: ma trận người gọi cho tám thao tác ở cả hai nhóm route; ADMIN gọi route có tenant_id trả 403 kể cả tenant mình, ADMIN truyền tenant_id qua query/body route đăng nhập trả 400, tenant null trả 403, tenant cũ trong session không đổi phạm vi; DELETE có body, cursor mặc định 20, giới hạn và search.
- PostgreSQL thực trên database test riêng: migration giữ UUID/user cũ; code trùng giữa tenant; partial unique role chung; FK RESTRICT với mọi status; cascade chỉ role_permissions; rollback batch; request đồng thời xóa/gán, trùng code và đổi snapshot/sửa role.
- Cursor: microsecond, thời gian trùng, xóa hàng mốc, cursor sai tenant/search, giới hạn 20/100, trang cuối.
- Auth: giao quyền, snapshot rỗng, nâng/hạ/nâng lại, sửa metadata, gỡ role, sửa quyền role có nhiều user; session/cache cũ và lỗi Redis không giữ quyền đã thu hồi; lỗi database không dùng quyền cũ.
- Hồi quy: tạo user ADMIN/EDITOR, SUPERADMIN script, kích hoạt tenant, một ADMIN ACTIVE, hạn mức, không chuyển tenant, PATCH user vẫn 404, cookie/login/logout và response envelope không đổi.

Không dùng mock transaction để kết luận tính đúng của khóa/FK; mock chỉ kiểm chứng điều phối và mapping lỗi.

## Rủi ro / Đánh đổi

- [Tăng truy vấn database mỗi lần đọc identity] -> Gom quyền hiện hành vào một query, index users.role_id và khóa chính các bảng quyền; chưa cache quyền cho đến khi có số liệu cần tối ưu.
- [Code role không còn unique toàn hệ thống] -> Sửa mọi lookup role chung và script, kiểm thử có role tenant trùng EDITOR; reserve ADMIN/SUPERADMIN ở cả validation và check database.
- [User DELETED vẫn giữ role, làm chặn xóa] -> Đây là quyết định đã chốt cho mọi status; UI tương lai cần gỡ/chuyển role trước, không tự sửa dữ liệu migration.
- [Role còn mã quyền ngoài gói] -> Trả riêng permissionCodes và effectivePermissionCodes; server luôn tính giao, PATCH chọn lại quyền phải hợp lệ theo snapshot mới.
- [Schema có dữ liệu cũ không đúng kỳ vọng] -> Migration kiểm tra role chung bắt buộc và tham chiếu, dừng có thông tin định danh khi bất thường; không tự hạ role hoặc chuyển tenant.
- [Khóa không đồng nhất với luồng user/đổi gói] -> Dùng thứ tự đăng ký/tenant/role/user, kiểm thử đồng thời bằng PostgreSQL và giới hạn retry.
- [Cache profile/list cũ sau lỗi Redis] -> Ghi nhận giới hạn TTL hiện có cho hiển thị; luôn đọc phần quyền hiện hành, không dựa vào dọn cache để bảo đảm thu hồi.

## Kế hoạch migration và quay lui

1. Triển khai/kiểm thử trên database riêng; ghi nhận UUID role chung và số user liên kết trước migration. Không chạy migrate deploy production trong bước lập kế hoạch.
2. Migration mới bổ sung tenant_id/timestamp, backfill role cũ thành role chung, tạo role_permissions và các index/check. Tạo ràng buộc thay thế trước bỏ unique code cũ; giữ FK user và index ADMIN ACTIVE. Generate Prisma Client tương ứng.
3. Phối hợp triển khai migration và phiên bản backend đã sửa scoped lookup trước khi mở ghi role tenant. Tránh chạy lẫn binary cũ còn Prisma findUnique(code) sau khi đã cho phép code trùng giữa tenant.
4. Chạy kiểm thử hồi quy và tám thao tác trên cả hai nhóm route ở staging; xác nhận nguồn tenant của SUPERADMIN/ADMIN, gán/gỡ, hạ/nâng, cursor và chặn xóa mọi status. Chưa bật tính năng nếu checks bắt buộc thất bại.
5. Nếu cần quay lui trước khi có role tenant, có thể khôi phục phiên bản và schema theo migration quay lui được review. Sau khi đã có role tenant trùng code, không thể khôi phục unique code toàn bảng hoặc binary cũ một cách an toàn: dừng endpoint mới và ưu tiên sửa tiến tới, giữ bảng/cột/dữ liệu.
6. Mọi phương án rollback dữ liệu sau khi có user dùng role mới phải được lập riêng dựa trên dữ liệu thực tế; không tự xóa role, gỡ user hoặc đổi code để ép rollback.
