# Thiết kế

## Quản lý đăng ký (`specs/tenant-registration-management`)

### Bối cảnh

Xem `proposal.md` về mục đích và `specs/tenant-registration-management/spec.md` về hợp đồng. Backend dùng NestJS, Prisma và PostgreSQL. `tenants.package_id` hiện là liên kết gói trực tiếp; module tenant cho phép SUPERADMIN đặt trường này khi tạo/cập nhật. Module gói kiểm tra `tenants.package_id` trước khi sửa hoặc xóa gói. Hai tenant hiện có trong database được người dùng xác nhận đều có `package_id = null`.

### Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đưa quan hệ tenant–gói về một bảng đăng ký duy nhất; bảo đảm mỗi tenant chỉ có một đăng ký qua ràng buộc cơ sở dữ liệu; trả email tenant và dữ liệu gói đầy đủ; áp dụng điều kiện `PENDING` ngay trong thao tác ghi.

**Ngoài phạm vi:** Chuyển sang `ACTIVE`, kiểm tra giới hạn người dùng, API public và thanh toán. Việc bỏ `packageId` khỏi API tenant là thay đổi cần thiết cho nguồn dữ liệu duy nhất; các chức năng tenant khác giữ nguyên.

### Quyết định

1. **Nguồn dữ liệu duy nhất và ràng buộc.** Thêm enum `tenant_registration_status` gồm `PENDING`, `ACTIVE` và model `tenant_registrations` với `id UUID`, `tenant_id UUID NOT NULL UNIQUE`, `package_id UUID NOT NULL`, `status` mặc định `PENDING`, `created_at`, `updated_at` kiểu timestamptz. Hai khóa ngoại tới tenant và gói dùng `ON DELETE RESTRICT`. Bỏ FK và cột `tenants.package_id`. Unique `tenant_id` áp dụng cho mọi trạng thái, nên request đồng thời vẫn chỉ tạo được một bản ghi. `ACTIVE` được khai báo cho giai đoạn sau, change này không có thao tác ghi trạng thái đó.
2. **API tenant và ý nghĩa PENDING.** Bỏ `packageId` khỏi DTO tạo/cập nhật, mapper response và Swagger của module tenants; global validation từ chối body cũ có trường này. Không suy ra `packageId` từ đăng ký rồi trả lại ở API tenant, vì nơi đọc quan hệ gói chính thức là API đăng ký. Xóa mềm/khôi phục tenant giữ quan hệ qua khóa ngoại. Gói trong đăng ký cần tồn tại; không thêm quy tắc trạng thái gói mới vì API tenant cũ cũng không áp quy tắc đó. `PENDING` ghi nhận gói đã chọn trong đăng ký, chưa phải bước kích hoạt dịch vụ.
3. **API và điều kiện ghi.** Tạo `tenant-registrations` controller/service/repository/DTO theo cấu trúc module hiện có. Dùng `SuperadminAuthService` trên mọi route, `ParseUUIDPipe`, global validation, response interceptor và Swagger. `PUT` chỉ nhận `packageId`; `UPDATE ... WHERE id = ? AND status = PENDING` và `DELETE ... WHERE id = ? AND status = PENDING` thực hiện điều kiện ở DB để không ghi/xóa sau khi trạng thái thay đổi đồng thời. Nếu không ảnh hưởng bản ghi nào, truy vấn ID để phân biệt `404` và `409`. Khóa ngoại không hợp lệ trả `400`; unique tenant trả `409`.
4. **Trả dữ liệu liên quan trực tiếp.** Repository `include` hoặc `select` quan hệ tenant và gói cho tạo, danh sách, chi tiết và cập nhật; map `tenant.email` thành `tenantEmail` và gói thành `package: { id, code, name, description, maxUsers }`, bên cạnh `packageId`. Email tenant và dữ liệu gói phản ánh bản ghi hiện tại, không chụp bản sao lúc đăng ký. Danh sách phân trang theo convention tenant/package; trước mắt không cần cache để tránh email cũ khi tenant thay đổi.
5. **Bảo vệ gói đang được đăng ký.** Trong luồng sửa gói `INACTIVE`, thay truy vấn `tenants.package_id` bằng truy vấn `tenant_registrations.package_id` sau khi khóa hàng gói; FK đến gói bảo đảm đăng ký đồng thời chờ khóa. Luồng xóa gói kiểm tra quan hệ đăng ký và FK `RESTRICT` làm lớp bảo vệ cuối; giữ lỗi `409` với thông điệp phù hợp. Đổi trạng thái gói tiếp tục theo hành vi hiện có.

### Rủi ro / Đánh đổi

- [API tenant cũ có `packageId` không còn tương thích] → Gỡ trường khỏi DTO, response, Swagger và cập nhật test; client phải gọi API đăng ký để chọn hoặc xem gói.
- [Bản ghi `ACTIVE` không thể xóa hoặc tạo đăng ký mới cho tenant trong phiên bản này] → Đây là hệ quả của quy tắc một đăng ký mỗi tenant và chưa có luồng kích hoạt; khi cần gia hạn/đổi gói sau kích hoạt sẽ thiết kế vòng đời riêng.
- [Sửa/xóa gói có đăng ký sẽ phát sinh xung đột cho API gói] → Kiểm tra bảng đăng ký và trả `409`; FK ngăn xóa khi có request đồng thời.

### Kế hoạch migration

Thêm enum và bảng mới, rồi bỏ FK/cột `tenants.package_id` trong cùng migration. Trước khi bỏ cột, migration kiểm tra không có giá trị khác null; nếu có thì dừng để tránh mất dữ liệu và phải quyết định phương án chuyển dữ liệu. Theo dữ liệu người dùng xác nhận hiện nay, không cần backfill. Triển khai schema, Prisma client và cập nhật API tenant/package cùng module mới. Rollback cần khôi phục cột và chuyển ngược dữ liệu đăng ký nếu đã phát sinh; không xóa bảng đăng ký khi chưa xử lý dữ liệu của nó.

## Kích hoạt đăng ký (`specs/tenant-registration-activation`)

### Bối cảnh

Xem `proposal.md` và `specs/tenant-registration-activation/spec.md`. Backend dùng NestJS, Prisma, PostgreSQL; `tenant_registrations` hiện chỉ được tạo/sửa/xóa ở trạng thái `PENDING`. Bảng `users` yêu cầu `email` duy nhất toàn hệ thống, `name`, `password_hash`; role `ADMIN` đã được seed trong `roles`. `system_permissions.code` là khóa chính, `package_permissions` chứa `(package_id, permission_code)`. Frontend đã có trang quản lý đăng ký, service và form xem/sửa đăng ký.

### Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Một lần kích hoạt tạo đủ trạng thái, thời hạn, ADMIN và bản sao quyền; mọi trường hợp lỗi giữ dữ liệu cũ. Trang quản lý cho phép nhập thời hạn và hiển thị kết quả ngay sau thành công.

**Ngoài phạm vi:** Tự tính ngày hết hạn theo gói, đổi gói sau kích hoạt, thực thi kiểm tra quyền tenant, cấp thêm user, gửi email hoặc đặt lại mật khẩu, chỉnh sửa quyền tenant sau kích hoạt.

### Quyết định

Cập nhật hiện hành: `HC_FREE` kích hoạt bằng body `{}`, lưu `started_at` và `ended_at` là `null`; chỉ `HC_PRO` hiển thị hai ô chọn ngày bắt buộc. Các mô tả thời hạn bên dưới áp dụng cho Pro. Migration `20261119010000_allow_undated_tenant_activation` thay ràng buộc cũ bằng quy tắc hai ngày cùng null hoặc cùng có giá trị hợp lệ đối với `ACTIVE`; `PENDING` vẫn có hai ngày null. Backend kiểm tra lại gói trong transaction sau khi khóa hàng; nâng Pro nhận thời hạn từ body upgrade; hạ Free đặt bắt đầu hiện tại và kết thúc null theo migration `20261119020000_allow_open_ended_free_period`.

1. **Hợp đồng API.** Dùng `POST /api/v1/tenant-registrations/:id/active`, `ParseUUIDPipe`; body bắt buộc có `startedAt`, `endedAt` là ISO 8601 có `Z` hoặc offset, ngày bằng nhau hợp lệ. Response kích hoạt trả `{ registration, admin, permissions }`. Các API đọc đăng ký thêm `startedAt`, `endedAt` (null nếu `PENDING`) và không đọc/trả mật khẩu. Dùng `Cache-Control: no-store` cho response kích hoạt.
2. **Lược đồ và ràng buộc.** Thêm `started_at`, `ended_at` kiểu `timestamptz(6)` nullable. Migration thêm `CHECK`: `PENDING` có cả hai null; `ACTIVE` có cả hai ngày với `started_at <= ended_at`. Bảng `tenant_permissions` gồm `tenant_id UUID`, `permission_code varchar(100)`, `name varchar(150)`, `description text`, `group_code varchar(40)`, `display_order integer`, khóa chính `(tenant_id, permission_code)` và FK tenant `ON DELETE RESTRICT`. Giữ dữ liệu quyền dưới dạng bản sao, không đặt FK từ `tenant_permissions.permission_code` tới danh mục.
3. **Tạo user.** Lấy `tenants.name`, `tenants.email` hiện tại; tra role `ADMIN` theo `code`, dùng `role_id` của role đó và `tenant_id` từ đăng ký. Băm `123456789` bằng Argon2 đang có; không lưu plaintext và không trả `password_hash`. `users.email` unique là lớp bảo vệ cuối: nếu email đã thuộc user khác, trả `409` và không tái sử dụng hoặc chuyển user đó sang tenant mới. Không bổ sung luồng email hay reset. Mật khẩu cố định là yêu cầu giai đoạn này, dù dễ đoán.
4. **Giao dịch và cạnh tranh.** Service xác thực SUPERADMIN và kiểm tra định dạng ngày trước khi gọi repository. Repository dùng interactive transaction, khóa hàng đăng ký `SELECT ... FOR UPDATE` rồi đọc trạng thái. Kích hoạt chỉ chấp nhận `PENDING`; tạo ADMIN, sao chép quyền và cập nhật trạng thái/ngày trong cùng transaction. Khóa đăng ký tuần tự hóa các thao tác cùng ID; mọi lỗi rollback. Gói đang tham chiếu không thể sửa bộ quyền theo luồng hiện có.
5. **Xử lý lỗi.** Lỗi UUID/body/ngày trả `400`; không có đăng ký trả `404`; đã kích hoạt hoặc email đã tồn tại trả `409`. Nếu không tìm thấy role `ADMIN`, coi là lỗi cấu hình server và rollback, không tạo role mới âm thầm. Các lỗi DB khác không được chuyển thành thành công một phần. Không ghi mật khẩu plaintext vào log hoặc response lỗi.
6. **Tích hợp UI.** Hàng `PENDING` mở hai ô `type="date"` và client chuyển ngày đã chọn thành `00:00` theo múi giờ thiết bị rồi gửi ISO 8601. Sau kích hoạt, làm mới danh sách và hiển thị ADMIN cùng `initialPassword` trong dialog tạm, xóa khi đóng. API lỗi giữ form và hiển thị lỗi.

### Rủi ro / Đánh đổi

- [Mật khẩu ban đầu giống nhau và dễ đoán] → Giới hạn route cho SUPERADMIN, chỉ trả plaintext trên response thành công, không cache/ghi log và hiển thị trong dialog tạm. Đổi mật khẩu hoặc onboarding an toàn cần change riêng.
- [Email tenant đã được dùng ở bảng `users`] → Trả `409`, rollback toàn bộ; không tự gộp tài khoản vì `users.email` là unique toàn hệ thống.
- [Hai request kích hoạt cùng ID] → Khóa hàng đăng ký trong transaction và kiểm tra lại `PENDING` sau khi lấy khóa.
- [DB đã có đăng ký `ACTIVE` được tạo thủ công nhưng chưa có ngày] → Kiểm tra dữ liệu trước migration; migration phải dừng để xử lý rõ dữ liệu đó thay vì gán ngày tùy ý.
- [Ảnh chụp quyền không tự đổi khi danh mục hoặc gói thay đổi về sau] → Đây là chủ đích của bảng `tenant_permissions`; luồng cập nhật quyền tenant cần đặc tả riêng.

### Kế hoạch migration

1. Kiểm tra đăng ký `ACTIVE` hiện có; nếu có bản ghi thiếu ngày, quyết định dữ liệu trước khi áp dụng `CHECK`, không tự backfill.
2. Thêm cột thời gian, bảng `tenant_permissions`, FK/khóa chính/check trong một migration; cập nhật Prisma schema và generate client. Áp dụng migration trước khi triển khai API mới.
3. Triển khai backend và frontend, kiểm tra kích hoạt thành công, rollback, request đồng thời và việc UI chỉ hiển thị mật khẩu từ response kích hoạt.
4. Nếu rollback ứng dụng, giữ bảng và cột mới để không làm mất quyền và thời hạn đã kích hoạt; chỉ gỡ schema sau khi có kế hoạch chuyển dữ liệu rõ ràng.

## Chuyển gói (`specs/tenant-registration-package-change`)

### Bối cảnh

Xem `proposal.md` và đặc tả. `tenant_registrations` có một đăng ký cho mỗi tenant, tham chiếu gói qua `package_id`; mã gói được chuẩn hóa chữ hoa và là duy nhất. Quyền tenant là bản sao theo tenant. API sửa hiện tại chỉ cho `PENDING`; kích hoạt khóa hàng đăng ký rồi tạo ADMIN và quyền trong giao dịch. Migration của change kích hoạt còn một tác vụ chưa hoàn tất.

### Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đổi gói sau kích hoạt với kiểm tra và cập nhật quyền nhất quán, sử dụng xác thực SUPERADMIN hiện có.

**Ngoài phạm vi:** Thanh toán, cấp lại ADMIN, thay đổi cách kích hoạt, sửa gói `PENDING` và thay đổi cách các luồng user thực thi giới hạn; tự gỡ `EXCEEDED` khi xóa bớt user.

### Quyết định

1. **Hợp đồng:** `POST /api/v1/tenant-registrations/:id/upgrade` bắt buộc nhận body `{ started_at, ended_at }` là ISO 8601 có múi giờ và ngày bắt đầu không sau ngày kết thúc; thiếu/sai ngày trả `400`. `POST /api/v1/tenant-registrations/:id/downgrade` giữ hợp đồng không body. ID UUID; thành công trả mapper hiện có (`startedAt`, `endedAt`), UUID sai trả `400`, thiếu đăng ký/gói đích trả `404`, sai điều kiện trả `409`. Giữ xác thực SUPERADMIN và hợp đồng sửa `PENDING`.
2. **Giao dịch:** Khóa hàng đăng ký bằng `SELECT ... FOR UPDATE`, đọc lại trạng thái và mã gói sau khóa. Tra gói đích bằng mã duy nhất `HC_PRO` hoặc `HC_FREE`; Khóa thêm hàng tenant, đếm user `ACTIVE` và `INACTIVE` (không tính `DELETED`) và so sánh với `max_users` của gói đích theo quyết định 5. Đọc quyền qua `package_permissions` và `system_permissions`; xóa quyền cũ trong `tenant_permissions`, ghi bản sao quyền đích và cập nhật `package_id`, `updated_at` trong cùng transaction. Nếu bất kỳ bước nào lỗi, rollback. Hai request tuần tự hóa trên cùng hàng; request sau kiểm tra trạng thái mới. Không dùng API sửa thông thường vì API đó dành cho `PENDING`.
3. **Thời hạn và dữ liệu:** Nâng Pro lưu hai ngày từ body. Hạ Free đặt `started_at` bằng thời điểm server xử lý, `ended_at = NULL`. Cập nhật thời hạn trong cùng transaction với gói và quyền; không thay trạng thái đăng ký hay user, không gọi lại kích hoạt. Quyền tenant được thay hoàn toàn, kể cả khi tập quyền đích rỗng. Gói đích thiếu thì từ chối, không tự tạo.
4. **Frontend và database:** Modal nâng gói bắt buộc chọn đủ hai ngày; modal hạ gói giữ nguyên UI. Migration `20261119020000_allow_open_ended_free_period` cho phép có ngày bắt đầu và ngày kết thúc null; không sửa dữ liệu hiện có. Áp dụng migration trước khi triển khai.
5. **Cờ `EXCEEDED`:** Thêm giá trị `EXCEEDED` vào enum `tenant_status` bằng migration. Hạ gói vượt giới hạn chuyển tenant `ACTIVE` thành `EXCEEDED`; nâng gói đủ chỗ chuyển `EXCEEDED` về `ACTIVE`; `INACTIVE` và `DELETED` giữ nguyên. Cập nhật trong cùng transaction, sau đó làm mới cache tenant để API tenant không trả trạng thái cũ. Phương án từ chối hạ gói với `409` bị thay thế theo yêu cầu mới.

### Rủi ro / Đánh đổi

- [Quyền tùy chỉnh hiện có bị thay] → Đây là hành vi đã xác nhận: quyền sau chuyển khớp gói đích.
- [Các change kích hoạt và chuyển gói cùng tác động đăng ký] → Dùng chung khóa hàng, giữ nguyên mã kích hoạt; kiểm thử cạnh tranh và hồi quy.
- [Gói đích chưa tồn tại] → Trả lỗi rõ ràng, không đổi dữ liệu; vận hành cần tạo mã `HC_FREE` và `HC_PRO` trước.
- [Tenant `EXCEEDED` bị chặn thêm hoặc khôi phục user] → Do kiểm tra hiện có yêu cầu tenant `ACTIVE`; đây là hệ quả được chấp nhận.
- [Xóa bớt user không tự gỡ `EXCEEDED`] → Không đổi tay về `ACTIVE` được (chặn ở change `add-tenant-user-management`); phải nâng gói.
- [Tenant `INACTIVE` đang vượt giới hạn được bật lại mà không bị đánh dấu] → Chấp nhận; giới hạn khi thêm user vẫn được kiểm tra.
- [User được thêm hoặc khôi phục đồng thời với chuyển gói] → Khóa hàng tenant, cùng khóa mà các thao tác user đang dùng; giữ thứ tự khóa thống nhất để tránh deadlock.

### Triển khai

1. Hoàn tất và áp dụng migration của spec `tenant-registration-activation` trước; kiểm tra gói `HC_FREE` và `HC_PRO` tồn tại.
2. Áp dụng migration thêm `EXCEEDED` trước khi chạy mã mới.
3. Triển khai backend, kiểm thử điều kiện, cờ `EXCEEDED`, quyền, rollback, cạnh tranh và hồi quy kích hoạt.
4. Khi rollback ứng dụng, đưa các tenant `EXCEEDED` về trạng thái mã cũ hiểu được, giữ nguyên dữ liệu đã chuyển; không tự đảo gói hoặc quyền vì có thể làm mất thay đổi sau đó.

## Tự động hạ gói hết hạn (`specs/expired-package-downgrade`, `specs/registration-period`)

### Context

Xem proposal.md - Why.

- `TenantRegistrationsRepository.changePackage(id, 'HC_FREE')` đã làm toàn bộ việc hạ gói trong một transaction có khóa dòng; service xóa cache đăng ký, tenant và user sau đó.
- `QueueModule` (`src/infrastructure/queue/`) đã cấu hình BullMQ với mặc định 3 lần thử, backoff tăng dần, giữ lại job lỗi.
- API và cột `timestamptz` đã nhận thời điểm đầy đủ; mốc 00:00 chỉ do hai dialog ở frontend ghép vào.
- `route-protection.spec.ts` và `test/app.e2e-spec.ts` khởi động cả `AppModule`.

### Goals / Non-Goals

**Goals:**

- Dùng lại logic hạ gói hiện có, không chép lại.
- An toàn khi chạy nhiều instance hoặc chạy lại job.

**Non-Goals:**

- Tự động hạ các gói khác HC_PRO.
- Thông báo email trước hoặc sau khi hết hạn.
- Sửa dữ liệu cũ, đổi API, sửa hay xóa cột hiện có (chỉ thêm một cột và một index), thêm giao diện quản lý queue.

### Decisions

#### 1. Quét định kỳ thay vì hẹn giờ cho từng đăng ký

Một job scheduler của BullMQ (id cố định, mỗi 60 giây) tạo job `scan`. Job này lấy tối đa 100 đăng ký quá hạn, sắp theo `ended_at` tăng dần, và thêm mỗi đăng ký một job `downgrade` vào cùng queue. Phần còn lại được xử lý ở các lượt sau.

Phương án khác: delayed job tại đúng `ended_at`. Không chọn vì phải thêm/xóa job ở mọi API đổi thời hạn, cần backfill dữ liệu cũ, và mất lịch nếu Redis mất dữ liệu.

#### 2. Một queue, một processor trong module `tenant-registrations`

Queue được khai báo bằng `BullModule.registerQueue` trong module này; processor đặt ở `processors/`, đăng ký scheduler khi module khởi động và chỉ gọi service. Query nằm trong repository.

#### 3. Kiểm tra lại điều kiện bên trong transaction

`changePackage` nhận thêm tham số tùy chọn là mốc hết hạn. Khi có tham số này, sau khi khóa dòng, nếu đăng ký không còn ACTIVE + HC_PRO + `ended_at` trước mốc thì trả về `null` thay vì ném lỗi. Khi không có tham số (API thủ công), hành vi giữ nguyên.

Phương án khác: kiểm tra ở service trước khi gọi. Không chọn vì vẫn còn khoảng hở giữa lúc kiểm tra và lúc khóa dòng.

#### 4. Chống trùng bằng `jobId`, không giữ job đã xong

Job `downgrade` dùng `jobId` theo id đăng ký (không chứa dấu `:`), với `removeOnComplete: true` và `removeOnFail: true`. Nếu giữ job lỗi như mặc định của `QueueModule`, `jobId` cũ sẽ chặn lượt quét sau thêm lại. Lỗi được ghi log khi job thất bại. Việc không lấy lại đăng ký đã lỗi do quyết định 7 đảm nhận.

#### 5. Frontend gắn giờ hiện tại vào ngày đã chọn

Hai dialog lấy giờ hiện tại một lần khi bấm xác nhận và gắn vào cả hai ngày. So sánh hai mốc đổi thành bắt buộc kết thúc lớn hơn bắt đầu. Payload và API không đổi dạng. Backend vẫn chấp nhận hai mốc bằng nhau như hiện tại.

#### 6. Partial index để không quét toàn bảng

Thêm index `(package_id, ended_at) WHERE status = 'ACTIVE' AND downgrade_failed_at IS NULL` trên `tenant_registrations`, khai báo trong `schema.prisma` kèm migration. Job lấy id của gói HC_PRO trước, rồi lọc theo `package_id`, `status`, `downgrade_failed_at IS NULL` và `ended_at` để truy vấn đi qua index và dừng sau 100 dòng.

Phương án khác: chỉ dùng `LIMIT 100` không có index. Không chọn vì database vẫn phải đọc toàn bảng để lọc và sắp xếp.

#### 7. Thử 3 lần rồi đánh dấu bằng cột `downgrade_failed_at`

Job `downgrade` thử tối đa 3 lần (mặc định của `QueueModule`). Khi lần cuối thất bại, processor gọi service ghi `downgrade_failed_at`, chỉ khi đăng ký vẫn ACTIVE và còn quá hạn. Truy vấn quét bỏ qua đăng ký đã đánh dấu. `changePackage` thành công (thủ công hoặc tự động) đặt cột về null. Cột này không trả ra API.

Xử lý thủ công: sửa nguyên nhân lỗi rồi hạ gói bằng API hiện có; hoặc đặt `downgrade_failed_at` về null để job thử lại.

Phương án khác: giữ job lỗi trong Redis và loại các id đó khỏi truy vấn. Không chọn vì trạng thái mất khi Redis mất dữ liệu và khó tra cứu.

### Risks / Trade-offs

- [Lần chạy đầu hạ hàng loạt, nhiều tenant thành `EXCEEDED`] → Trước khi triển khai, đếm số đăng ký HC_PRO đã quá hạn và xác nhận.
- [Dữ liệu cũ lưu 00:00 hết hạn ngay đầu ngày kết thúc] → Chấp nhận, đã thống nhất giữ nguyên.
- [DB commit xong nhưng xóa cache lỗi; lần thử lại sẽ bỏ qua nên cache cũ còn tối đa 1 giờ] → Chấp nhận, hiếm gặp và tự hết theo TTL.
- [Ba lần thử chỉ cách nhau vài giây, sự cố ngắn cũng khiến đăng ký bị đánh dấu] → Chấp nhận; tìm các dòng có `downgrade_failed_at` để xử lý thủ công.
- [Database lỗi nên không ghi được dấu] → Đăng ký vẫn được lấy ở lượt quét sau, không bị bỏ sót.
- [Processor khiến test khởi động `AppModule` cần Redis thật] → Override queue và processor trong các test đó.
- [Redis xóa key khi đầy bộ nhớ làm mất job] → Đặt `maxmemory-policy noeviction`; lượt quét sau cũng tự tạo lại job.

### Migration Plan

1. Triển khai frontend trước để bản ghi mới có thời điểm chính xác.
2. Chạy migration thêm cột và index (`npm run prisma:migrate:deploy`), rồi triển khai backend.
3. Rollback: triển khai lại bản backend cũ và xóa job scheduler trong Redis. Cột và index có thể giữ lại. Các gói đã hạ không tự khôi phục, admin nâng lại thủ công.
