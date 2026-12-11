# api-authorization Specification

## Purpose

Bảo vệ mọi endpoint của API bằng một lớp phân quyền thống nhất. Lớp này đọc quyền hiệu lực của người gọi từ cache Redis ở mỗi request, rồi kiểm tra vai trò hệ thống hoặc mã quyền trước khi request vào controller.

## Requirements

### Requirement: Mặc định yêu cầu đăng nhập
Mọi endpoint dưới `/api/v1` MUST yêu cầu session hợp lệ của user ACTIVE, trừ endpoint được khai báo công khai. Các endpoint công khai gồm `POST /auth/login`, `POST /auth/forgot-password` và `POST /auth/reset-password`. Request thiếu session hoặc session không còn hợp lệ MUST bị từ chối với 401 trước khi vào controller.

#### Scenario: Gọi endpoint bảo vệ khi chưa đăng nhập
- **WHEN** client gọi `GET /api/v1/tenants` không kèm cookie session
- **THEN** API trả 401 và không thực thi logic của controller

#### Scenario: Gọi endpoint công khai
- **WHEN** client chưa đăng nhập gọi `POST /api/v1/auth/login`
- **THEN** request được xử lý bình thường, không bị lớp phân quyền chặn

#### Scenario: Endpoint mới không khai báo gì
- **WHEN** một endpoint mới được thêm mà không khai báo public, vai trò hay mã quyền
- **THEN** endpoint đó vẫn yêu cầu session hợp lệ

#### Scenario: User đã bị vô hiệu hoá
- **WHEN** user có session nhưng trạng thái không còn ACTIVE, và cache identity đã hết hạn hoặc bị xoá
- **THEN** API trả 401

### Requirement: Nạp identity từ Redis ở mỗi request
Với mỗi request vào endpoint được bảo vệ, hệ thống MUST lấy identity gồm role, tenantId và permissions từ cache Redis của user. Khi cache thiếu, hệ thống MUST đọc database rồi ghi lại cache với thời hạn tối đa 60 giây. Lỗi khi ghi cache MUST NOT làm hỏng request.

#### Scenario: Cache còn hiệu lực
- **WHEN** identity của user đã có trong cache
- **THEN** quyết định phân quyền dùng identity trong cache, không đọc database để lấy quyền

#### Scenario: Cache thiếu
- **WHEN** identity của user không có trong cache
- **THEN** hệ thống đọc identity từ database, ghi cache 60 giây và dùng kết quả đó để phân quyền

#### Scenario: Ghi cache thất bại
- **WHEN** đọc database thành công nhưng ghi cache Redis lỗi
- **THEN** request vẫn được phân quyền bằng identity vừa đọc

### Requirement: Không cấp quyền khi không nạp được identity
Khi không nạp được identity từ cả cache lẫn database, hệ thống MUST từ chối request với 503. Hệ thống MUST NOT dùng quyền lưu trong session để cấp truy cập.

#### Scenario: Database lỗi khi cache thiếu
- **WHEN** cache identity thiếu và truy vấn database lỗi
- **THEN** API trả 503 kèm mã lỗi ổn định và không thực thi controller

#### Scenario: Session còn lưu quyền cũ
- **WHEN** session có `permissions` nhưng không nạp được identity
- **THEN** quyền trong session không được dùng và request bị từ chối

### Requirement: Kiểm tra vai trò hệ thống cho API platform
Endpoint quản trị platform MUST chỉ cho phép user có role SUPERADMIN theo identity hiện hành. User đã đăng nhập nhưng không phải SUPERADMIN MUST nhận 403.

Các endpoint này gồm tenants, packages, tenant-registrations, users, system-permissions, và RBAC theo `tenants/:tenant_id`.

#### Scenario: SUPERADMIN gọi API platform
- **WHEN** SUPERADMIN ACTIVE gọi `POST /api/v1/packages`
- **THEN** request được chuyển vào controller

#### Scenario: ADMIN gọi API platform
- **WHEN** ADMIN của một tenant gọi `GET /api/v1/tenants`
- **THEN** API trả 403

#### Scenario: Role vừa bị đổi
- **WHEN** role của user bị đổi khỏi SUPERADMIN và cache identity đã được xoá sau commit
- **THEN** request kế tiếp của user vào API platform nhận 403

### Requirement: SUPERADMIN không thao tác trên module của ADMIN
SUPERADMIN MUST NOT được truy cập endpoint thuộc module của ADMIN, gồm mọi endpoint dưới `/api/v1/workspace/` và `/api/v1/tenant/...`. Ngoại lệ duy nhất là hai module users (`/api/v1/users`) và RBAC (`/api/v1/tenants/:tenant_id/...`). Endpoint kiểm tra theo mã quyền tenant MUST yêu cầu người gọi thuộc một tenant, bất kể permissions trong identity.

#### Scenario: SUPERADMIN gọi module workspace
- **WHEN** SUPERADMIN ACTIVE gọi `GET /api/v1/workspace/categories`
- **THEN** API trả 403

#### Scenario: SUPERADMIN gọi API RBAC phía ADMIN
- **WHEN** SUPERADMIN gọi `GET /api/v1/tenant/roles`
- **THEN** API trả 403

#### Scenario: SUPERADMIN quản lý user của tenant
- **WHEN** SUPERADMIN gọi `GET /api/v1/users`
- **THEN** request được chuyển vào controller

#### Scenario: SUPERADMIN quản lý RBAC của một tenant
- **WHEN** SUPERADMIN gọi `GET /api/v1/tenants/:tenant_id/roles`
- **THEN** request được chuyển vào controller

#### Scenario: Identity không có tenant nhưng có mã quyền
- **WHEN** identity có `tenantId = null` nhưng permissions chứa mã endpoint yêu cầu
- **THEN** API trả 403

### Requirement: Kiểm tra vai trò ADMIN cho API RBAC của tenant
Endpoint `/api/v1/tenant/...` quản lý role của tenant MUST chỉ cho phép user có role ADMIN và thuộc một tenant. Nghiệp vụ RBAC hiện có MUST giữ nguyên.

#### Scenario: ADMIN quản lý role
- **WHEN** ADMIN ACTIVE của tenant gọi `GET /api/v1/tenant/roles`
- **THEN** request được chuyển vào controller

#### Scenario: Role tuỳ chỉnh gọi API RBAC
- **WHEN** user mang role tenant tuỳ chỉnh gọi `POST /api/v1/tenant/roles`
- **THEN** API trả 403

### Requirement: Kiểm tra mã quyền cho endpoint
Endpoint có thể khai báo mã quyền yêu cầu theo một trong hai dạng: cần tất cả mã, hoặc cần ít nhất một mã. Hệ thống MUST cho qua khi permissions trong identity đáp ứng yêu cầu và MUST trả 403 khi không đáp ứng. Mã không có giá trị true MUST được coi là không có.

#### Scenario: Có đủ mã quyền
- **WHEN** endpoint yêu cầu `article.create` và identity có `{ "article.create": true }`
- **THEN** request được chuyển vào controller

#### Scenario: Thiếu mã quyền
- **WHEN** endpoint yêu cầu `article.create` và identity chỉ có `article.read.own`
- **THEN** API trả 403

#### Scenario: Yêu cầu ít nhất một mã
- **WHEN** endpoint yêu cầu một trong `article.update.own` hoặc `article.update.all`, và identity chỉ có `article.update.own`
- **THEN** request được chuyển vào controller

#### Scenario: User không có role
- **WHEN** user mang role null gọi endpoint yêu cầu mã quyền
- **THEN** API trả 403

### Requirement: Mã quyền phụ thuộc gói đang đăng ký
Mã quyền dùng để phân quyền MUST là quyền hiệu lực theo `tenant-effective-permissions`:
- ADMIN nhận snapshot `tenant_permissions`;
- role tenant tuỳ chỉnh nhận `role_permissions ∩ tenant_permissions`;
- SUPERADMIN không có quyền tenant.

Quyền không thuộc gói hiện hành MUST NOT được cấp, kể cả với ADMIN.

#### Scenario: ADMIN của gói không có tính năng
- **WHEN** ADMIN gọi endpoint yêu cầu `chatbot.settings.update` trong khi snapshot của tenant không có mã đó
- **THEN** API trả 403

#### Scenario: Hạ gói làm mất quyền
- **WHEN** tenant bị hạ gói làm mất `article.publish` và cache identity đã hết hạn
- **THEN** user của tenant gọi endpoint yêu cầu `article.publish` nhận 403

#### Scenario: SUPERADMIN gọi endpoint yêu cầu mã quyền tenant
- **WHEN** SUPERADMIN gọi endpoint chỉ khai báo mã quyền tenant
- **THEN** API trả 403

### Requirement: Endpoint workspace stub để kiểm thử phân quyền
Hệ thống MUST cung cấp endpoint stub dưới `/api/v1/workspace/` cho các nhóm articles, categories, sections, media, reviews, chatbot và tenant-settings. Mỗi endpoint MUST khai báo mã quyền tenant tương ứng trong catalog.

Khi guard cho qua, endpoint MUST trả 200 với tên action và danh sách mã quyền yêu cầu. Endpoint MUST NOT đọc hoặc ghi dữ liệu nghiệp vụ.

#### Scenario: Role có quyền gọi endpoint stub
- **WHEN** user có `{ "category.create": true }` gọi `POST /api/v1/workspace/categories`
- **THEN** API trả 200 với `data` chứa action `category.create`, mã quyền yêu cầu, và không tạo bản ghi nào trong database

#### Scenario: Role thiếu quyền gọi endpoint stub
- **WHEN** user không có `category.create` gọi `POST /api/v1/workspace/categories`
- **THEN** API trả 403 `AUTHZ_PERMISSION_DENIED`

#### Scenario: Endpoint stub yêu cầu một trong cặp own/all
- **WHEN** user chỉ có `article.update.own` gọi `PATCH /api/v1/workspace/articles/:id`
- **THEN** API trả 200. Stub không kiểm tra chủ sở hữu bản ghi.

#### Scenario: Gói không có tính năng chatbot
- **WHEN** ADMIN của tenant có snapshot không chứa `chatbot.settings.view` gọi `GET /api/v1/workspace/chatbot/settings`
- **THEN** API trả 403

#### Scenario: SUPERADMIN gọi endpoint stub
- **WHEN** SUPERADMIN gọi bất kỳ endpoint nào dưới `/api/v1/workspace/`
- **THEN** API trả 403

#### Scenario: Chưa đăng nhập gọi endpoint stub
- **WHEN** client không có session gọi `GET /api/v1/workspace/articles`
- **THEN** API trả 401

### Requirement: Phản hồi lỗi phân quyền thống nhất
Từ chối phân quyền MUST dùng định dạng lỗi chung của API (`success: false`, `message`, `code`) với mã HTTP sau:
- 401: chưa xác thực hoặc session không hợp lệ;
- 403: không đủ vai trò hoặc quyền;
- 503: không nạp được identity.

Phản hồi 403 MUST NOT liệt kê quyền của user.

#### Scenario: Phản hồi 403
- **WHEN** request bị từ chối vì thiếu mã quyền
- **THEN** body có `success: false`, có `code` ổn định cho lỗi thiếu quyền, và không chứa danh sách permissions của user
