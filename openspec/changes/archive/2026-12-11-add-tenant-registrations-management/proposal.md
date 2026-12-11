# Đề xuất

## Quản lý đăng ký (`specs/tenant-registration-management`)

### Vì sao

SUPERADMIN cần ghi nhận gói của tenant tại một nơi duy nhất trước khi có quy trình kích hoạt. Hiện quan hệ này nằm ở `tenants.package_id` và chưa có bảng lưu đăng ký cùng trạng thái.

### Thay đổi gì

- Thêm bản ghi `tenant_registrations` liên kết một tenant với một gói, mặc định `PENDING`; mỗi tenant chỉ có tối đa một bản ghi đăng ký tại một thời điểm.
- Xóa `tenants.package_id`; quan hệ tenant–gói chỉ được lưu tại `tenant_registrations`. API tenant không còn nhận hoặc trả `packageId`; chọn và đổi gói qua API đăng ký.
- Cung cấp API cho SUPERADMIN tạo, xem danh sách, xem chi tiết, đổi gói và xóa cứng đăng ký `PENDING`. Tạo trùng cho cùng tenant, kể cả chọn gói khác, trả `409`.
- Trả email hiện tại của tenant (`tenantEmail`) và thông tin gói trong dữ liệu đăng ký: `id`, `code`, `name`, `description`, `maxUsers`.
- Chưa cung cấp thao tác chuyển sang `ACTIVE` hoặc API public cho tenant tự đăng ký.

### Năng lực

#### Năng lực mới

- `tenant-registration-management`: Quản lý yêu cầu đăng ký gói cho tenant, vòng đời `PENDING` hiện tại và dữ liệu gói đi kèm.

#### Năng lực thay đổi

Không có đặc tả năng lực chính hiện hữu cần sửa; dự án chưa có spec đã đồng bộ trong `openspec/specs/`.

### Tác động

- Backend NestJS: module, DTO, API `/api/v1/tenant-registrations`, xác thực SUPERADMIN và Swagger.
- Prisma/PostgreSQL: enum trạng thái, bảng đăng ký, khóa ngoại tenant/gói, ràng buộc duy nhất trên `tenant_id` và bỏ FK/cột `tenants.package_id`.
- API tenant: bỏ `packageId` khỏi tạo, cập nhật và response; các request còn gửi trường này sẽ bị từ chối theo validation hiện có. Đây là thay đổi hợp đồng API.
- API gói: kiểm tra quan hệ qua đăng ký khi sửa/xóa gói; không còn kiểm tra `tenants.package_id`.
- Theo thông tin hiện tại, hai tenant trong database đều có `package_id = null`, nên không cần chuyển dữ liệu gói cũ. Migration phải dừng nếu phát hiện giá trị khác null trước lúc bỏ cột.

## Kích hoạt đăng ký (`specs/tenant-registration-activation`)

### Vì sao

Đăng ký gói của tenant hiện dừng ở `PENDING`, chưa có thao tác cấp tài khoản quản trị và bộ quyền để tenant sử dụng dịch vụ. Cần một bước kích hoạt nguyên tử để trạng thái đăng ký, thời hạn sử dụng, tài khoản ADMIN và quyền của tenant luôn nhất quán.

### Thay đổi

- Thêm API chỉ dành cho SUPERADMIN đang hoạt động: `POST /api/v1/tenant-registrations/:id/active`, nhận khoảng ngày từ client khi kích hoạt.
- Thêm `started_at`, `ended_at` cho đăng ký; khi `ACTIVE` phải có cả hai ngày và `started_at <= ended_at`.
- Khi kích hoạt, tạo user role `ADMIN` cho tenant bằng tên và email hiện tại của tenant; mật khẩu ban đầu cố định `123456789` được băm trước khi lưu.
- Thêm `tenant_permissions` và sao chép tập quyền của gói từ `package_permissions` cùng thông tin trong `system_permissions` cho tenant.
- Trả đầy đủ dữ liệu kích hoạt và tài khoản vừa tạo cho UI, gồm mật khẩu ban đầu ở response kích hoạt thành công; không trả bản băm mật khẩu.
- Bổ sung thao tác kích hoạt trên trang quản lý đăng ký tenant: chọn hai ngày với giờ phút mặc định `00:00`.
- Giữ các thao tác tạo, sửa và xóa đăng ký hiện có theo quy tắc `PENDING`; không thêm luồng đặt lại mật khẩu trong change này.

### Năng lực

#### Năng lực mới

- `tenant-registration-activation`: Kích hoạt đăng ký, ghi thời hạn, khởi tạo ADMIN và lưu bộ quyền tenant theo gói.

#### Năng lực được sửa đổi

Không có đặc tả chính hiện hành trong `openspec/specs/` cần sửa. Đặc tả thuộc change `add-tenant-registrations-management` đã giới hạn phạm vi change đó trước bước kích hoạt; năng lực mới mô tả hành vi bổ sung.

### Tác động

- Backend NestJS: controller, service, repository, DTO và Swagger của `tenant-registrations`.
- PostgreSQL/Prisma: hai cột thời gian, bảng `tenant_permissions`, ràng buộc dữ liệu và migration.
- Auth: tài khoản ADMIN mới dùng bảng `users`, `roles` và thuật toán Argon2 đã có. Email trùng trên `users.email` cần được xử lý thành xung đột; không thêm dependency mới.
- Frontend `tenant-registrations`: thêm thao tác kích hoạt, form thời hạn, kiểu dữ liệu response và màn hình kết quả; không đổi các luồng CRUD hiện có. Mật khẩu cố định dễ đoán là rủi ro bảo mật đã được chấp nhận cho giai đoạn này; luồng đổi hoặc đặt lại mật khẩu sẽ được thiết kế sau.

## Chuyển gói (`specs/tenant-registration-package-change`)

### Vì sao

Tenant cần chuyển giữa gói miễn phí và gói chuyên nghiệp sau khi đăng ký. Việc đổi gói phải kiểm tra trạng thái và đồng bộ quyền để dữ liệu đăng ký và quyền sử dụng nhất quán.

### Thay đổi

- Cho phép nâng từ `HC_FREE` sang `HC_PRO` khi đăng ký `ACTIVE` và gói hiện tại là `HC_FREE`.
- Cho phép hạ từ `HC_PRO` sang `HC_FREE` khi đăng ký `ACTIVE` và gói hiện tại là `HC_PRO`; đăng ký `PENDING` tiếp tục dùng chức năng chỉnh sửa hiện có.
- Khi hạ gói, đếm user `ACTIVE` và `INACTIVE` của tenant (không tính `DELETED`). Nếu lớn hơn `max_users` của `HC_FREE`, vẫn hạ gói và đổi trạng thái tenant `ACTIVE` thành `EXCEEDED`; không xóa hay sửa user. Nâng lại Pro đưa `EXCEEDED` về `ACTIVE` khi số user không vượt giới hạn gói Pro.
- Thay quyền trong `tenant_permissions` bằng tập quyền của gói đích khi chuyển gói thành công; mọi thay đổi cùng thành công hoặc cùng thất bại.
- Giữ nguyên luồng kích hoạt và CRUD đăng ký hiện có. Không bổ sung thanh toán hoặc tính phí.
- Nâng Free → Pro bắt buộc body `{ started_at, ended_at }` hợp lệ và ghi thời hạn mới; modal FE yêu cầu chọn đủ hai ngày. Hạ Pro → Free giữ UI và API không body; BE đặt ngày bắt đầu hiện tại, ngày kết thúc null. Thời hạn, gói và quyền cập nhật nguyên tử.

### Năng lực

#### Năng lực mới

- `tenant-registration-package-change`: Chuyển gói đăng ký giữa `HC_FREE` và `HC_PRO`, đồng bộ quyền tenant.

#### Năng lực được sửa đổi

Không có đặc tả chính hiện hành. Change này phụ thuộc vào dữ liệu và luồng kích hoạt của spec `tenant-registration-activation`.

### Tác động

- Backend quản lý đăng ký tenant: API, xác thực, giao dịch và kiểm thử; dùng bảng đăng ký, gói và quyền hiện có.
- Database và module tenants: thêm giá trị `EXCEEDED` vào enum `tenant_status`, hỗ trợ trạng thái này khi lọc, trả dữ liệu và làm mới cache tenant.

## Tự động hạ gói hết hạn (`specs/expired-package-downgrade`, `specs/registration-period`)

### Why

Gói HC_PRO hết hạn (`ended_at` đã qua) hiện vẫn giữ nguyên quyền Pro cho đến khi admin hạ gói thủ công. Ngoài ra, giao diện đang lưu thời hạn gói ở mốc 00:00 chứ không phải thời điểm thực tế, nên chưa thể xác định chính xác lúc gói hết hạn.

### What Changes

- Khi kích hoạt gói Pro hoặc nâng lên Pro, admin vẫn chỉ chọn ngày; hệ thống gắn giờ, phút, giây tại lúc bấm xác nhận vào cả thời điểm bắt đầu và kết thúc.
- Form yêu cầu ngày kết thúc phải sau ngày bắt đầu (hiện cho phép trùng ngày).
- Hệ thống tự động hạ đăng ký HC_PRO đã hết hạn về HC_FREE bằng tác vụ nền chạy qua hàng đợi, quét mỗi 60 giây, tối đa 100 đăng ký mỗi lượt, không quét toàn bảng.
- Hạ gói lỗi được thử tối đa 3 lần; vẫn lỗi thì đánh dấu và chờ xử lý thủ công.
- Việc hạ gói tự động cho kết quả giống hạ gói thủ công. API hạ gói thủ công không đổi.
- Dữ liệu cũ đang lưu mốc 00:00 được giữ nguyên.

### Capabilities

#### New Capabilities

- `registration-period`: cách xác định thời điểm bắt đầu và kết thúc của thời hạn gói Pro.
- `expired-package-downgrade`: tự động hạ gói Pro đã hết hạn về gói Free.

#### Modified Capabilities

Không có (dự án chưa có spec chính trong `openspec/specs/`).

### Impact

- Frontend (`../frontend/src/features/tenant-registrations/components/`): `activate-registration-dialog.tsx`, `change-package-dialog.tsx`.
- Backend (`src/modules/platform/tenant-registrations/`): module, service, repository, thêm processor chạy nền.
- Dùng `QueueModule` (BullMQ) và Redis đã có; không thêm dependency, không đổi API.
- Database: thêm cột `downgrade_failed_at` (cho phép null) và một index trên `tenant_registrations` (cần chạy migration).
- Lần chạy đầu sau khi triển khai sẽ hạ toàn bộ gói Pro đã quá hạn; tenant vượt giới hạn user của gói Free sẽ chuyển sang `EXCEEDED`.
