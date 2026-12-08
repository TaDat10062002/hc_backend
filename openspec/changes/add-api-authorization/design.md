# Thiết kế: Bảo vệ endpoint API bằng phân quyền

## Context

Động cơ của change: xem `proposal.md`, mục Why. Yêu cầu hành vi: xem `specs/api-authorization/spec.md`.

Hiện trạng liên quan:

- **Session**: `express-session` dùng `RedisStore` với cookie `helpcenter.sid`. `request.session.userId` là định danh duy nhất đáng tin.
- **Nạp identity**: `AuthRepository.findIdentityById` đọc trong một transaction `RepeatableRead` và trả `{ id, email, name, status, tenantId, role, permissions }`, trong đó:
  - ADMIN hệ thống (`roles.tenant_id = null`) → permissions = snapshot `tenant_permissions`;
  - role tenant khớp tenant của user → permissions = `role_permissions ∩ tenant_permissions`;
  - các trường hợp còn lại → permissions rỗng.
- **Cache identity**: `AuthService.currentSession` đọc và ghi `auth:identity:<userId>` (EX 60). Cache bị xoá sau commit ở `TenantRbacService.invalidate`, `UsersService` và `AuthService.updateProfile`.
- **Kiểm tra quyền hiện tại** nằm rải rác trong service:
  - `SuperadminAuthService.authorize(userId, resource)` đọc DB ở mỗi lời gọi, trả 401 hoặc 403;
  - `TenantRbacService.actor()` kiểm tra SUPERADMIN hoặc ADMIN trong transaction.
- **Hạ tầng sẵn có**: global prefix `api/v1`, `HttpExceptionFilter` trả `{ success:false, data, message, code }`, `ValidationPipe` toàn cục. Chưa có `APP_GUARD` nào.
- **Ràng buộc từ AGENTS.md**:
  - giữ nghiệp vụ;
  - không thêm thư viện;
  - thư mục gốc của module chỉ chứa 4 file chính, phần phụ đặt trong thư mục con.

## Goals / Non-Goals

**Goals:**

- Một điểm kiểm tra duy nhất, mặc định từ chối, chạy trước mọi controller.
- Quyết định phân quyền dựa trên identity trong Redis. Cache miss thì đọc DB một lần rồi ghi cache.
- Hai cách khai báo yêu cầu ở endpoint: vai trò hệ thống hoặc mã quyền (allOf / anyOf).
- Gỡ các lời gọi `SuperadminAuthService.authorize` trùng lặp trong service platform.

**Non-Goals:**

- Triển khai nghiệp vụ của bất kỳ module nào. Module trong `workspace/` chỉ là khung có endpoint stub (D7), không truy cập database.
- Kiểm tra cấp resource: lọc theo tenant của bản ghi, so chủ sở hữu cho cặp `.own` / `.all`, trả 404 cho resource ngoài tenant. Các kiểm tra này nằm trong service hoặc repository của từng module, và sẽ được đặc tả trong change của module đó. Guard chỉ cho qua khi có ít nhất một mã trong cặp.
- Helper hoặc param decorator để service đọc identity (`@CurrentIdentity`, `hasPermission`). Sẽ thêm khi có module đầu tiên cần dùng.
- Thêm mã quyền platform mới (ví dụ `tenant.create`), hoặc chuyển API RBAC của tenant sang mã `role.*`. Làm vậy sẽ đổi nghiệp vụ hiện có.
- Chặn tenant INACTIVE hoặc gói hết hạn ở guard. Trạng thái gói đã phản ánh qua snapshot `tenant_permissions`.
- Thay đổi TTL cache, cơ chế xoá cache hoặc công thức quyền hiệu lực.
- Phân quyền theo trường dữ liệu (field-level) hoặc ABAC tổng quát.

## Decisions

### D1. Global guard qua `APP_GUARD`, mặc định yêu cầu đăng nhập

Đăng ký `AuthorizationGuard` làm `APP_GUARD` trong `AuthModule`. Endpoint công khai gắn `@Public()`. Mọi endpoint khác ít nhất phải có session hợp lệ.

- *Lý do*: endpoint mới quên khai báo vẫn được bảo vệ (secure by default).
- *Phương án khác*: gắn `@UseGuards` cho từng controller. Cách này dễ sót, đúng như vấn đề hiện tại.

### D2. Decorator khai báo yêu cầu

Đặt trong `src/modules/auth/decorators/`:

| Decorator | Ý nghĩa |
| --- | --- |
| `@Public()` | Bỏ qua guard (login, forgot-password, reset-password). |
| `@Roles('SUPERADMIN')` / `@Roles('ADMIN')` | Yêu cầu role hệ thống. Với `ADMIN`, user còn phải có `tenantId`. |
| `@RequirePermissions(...codes)` | Cần **tất cả** mã (allOf). |
| `@RequireAnyPermission(...codes)` | Cần **ít nhất một** mã (anyOf), dùng cho cặp `.own` / `.all`. |

Decorator ở mức method ghi đè mức class, đọc bằng `Reflector.getAllAndOverride`.

- *Phương án khác*: một decorator nhận object `{ roles, all, any }`. Cách này linh hoạt hơn nhưng khó đọc. Chọn decorator tách riêng cho rõ ràng.

### D3. Nạp identity dùng chung với `/auth/me`

Tách phần đọc cache / đọc DB / ghi cache của `AuthService.currentSession` thành `AuthService.resolveIdentity(userId)`:

1. `GET auth:identity:<userId>`. Hit thì trả ngay.
2. Miss thì gọi `currentUser(userId)` (DB, `RepeatableRead`). User không tồn tại hoặc không ACTIVE thì trả 401 `AUTH_INVALID_SESSION`.
3. `SET ... EX 60`. Lỗi SET chỉ ghi log, không ném lỗi.
4. Lỗi Redis GET được coi như cache miss. Lỗi DB không phải 401 thì trả 503 `AUTHZ_IDENTITY_UNAVAILABLE`.

`currentSession` giữ hành vi cũ: gọi `resolveIdentity`, rồi đồng bộ vào session khi cache miss. Guard chỉ gọi `resolveIdentity` và **không** ghi session, để tránh thêm một lần ghi Redis ở mỗi request.

- *Lý do*: một nguồn sự thật cho identity, đúng key và TTL đang có, nên mọi chỗ xoá cache hiện tại tự động có hiệu lực với guard.
- *Phương án khác*: guard đọc `session.permissions`. Bị loại vì spec cấm dùng quyền trong session để cấp truy cập, và session không bị xoá khi role đổi.

### D4. Thứ tự kiểm tra trong guard

```
@Public?  ── có ──> cho qua
   │ không
session.userId? ── không ──> 401 AUTH_INVALID_SESSION
   │
identity = resolveIdentity(userId)   (401 / 503 nếu lỗi)
   │
@Roles?  ── có ──> role khớp (+ tenantId nếu ADMIN)? ── không ──> 403 AUTHZ_ROLE_REQUIRED
   │
@RequirePermissions / @RequireAnyPermission?
   └─ identity.tenantId === null ──> 403 AUTHZ_PERMISSION_DENIED  (chặn SUPERADMIN)
@RequirePermissions? ── thiếu mã nào ──> 403 AUTHZ_PERMISSION_DENIED
@RequireAnyPermission? ── không có mã nào ──> 403 AUTHZ_PERMISSION_DENIED
   │
cho qua
```

Mã quyền chỉ được tính là có khi `permissions[code] === true`.

**SUPERADMIN không thao tác trên module của ADMIN**, ngoại trừ hai module users (`/users`) và RBAC (`/tenants/:tenant_id/...`). Quy tắc này được bảo đảm bằng hai lớp:

1. **Endpoint mã quyền yêu cầu `identity.tenantId !== null`** trước khi xét permissions. Nếu không thoả, guard trả 403 `AUTHZ_PERMISSION_DENIED`. SUPERADMIN có `tenantId = null`, nên bị chặn ở mọi endpoint `workspace/` ngay cả khi sau này dữ liệu permissions thay đổi. Lớp này không chỉ dựa vào chuyện SUPERADMIN có permissions rỗng.
2. **`@Roles('ADMIN')` không nhận SUPERADMIN**, nên `/tenant/...` trả 403 `AUTHZ_ROLE_REQUIRED`.

Hai module ngoại lệ dùng `@Roles('SUPERADMIN')` (xem D6). Ma trận truy cập:

| Nhóm endpoint | SUPERADMIN | ADMIN | Role tuỳ chỉnh |
| --- | --- | --- | --- |
| tenants, packages, tenant-registrations, system-permissions | có | 403 | 403 |
| users (`/users`) | có | 403 | 403 |
| RBAC platform (`/tenants/:tenant_id/...`) | có | 403 | 403 |
| RBAC tenant (`/tenant/...`) | 403 | có | 403 |
| `workspace/*` | 403 | theo snapshot gói | theo `role_permissions ∩ snapshot` |

### D5. Mã lỗi

Thêm vào `src/modules/auth/errors/`. Định dạng body đi qua `HttpExceptionFilter` sẵn có.

| HTTP | code | Khi nào |
| --- | --- | --- |
| 401 | `AUTH_INVALID_SESSION` (đã có) | Thiếu session, user không tồn tại hoặc không ACTIVE. |
| 403 | `AUTHZ_ROLE_REQUIRED` | Không đúng role hệ thống. |
| 403 | `AUTHZ_PERMISSION_DENIED` | Thiếu mã quyền. Message không liệt kê quyền của user. |
| 503 | `AUTHZ_IDENTITY_UNAVAILABLE` | Không nạp được identity (DB lỗi khi cache miss). |

Chọn 503 thay vì 500 vì đây là lỗi phụ thuộc tạm thời. Client có thể thử lại.

### D6. Chuyển API hiện có

| Controller | Khai báo mới | Thay đổi service |
| --- | --- | --- |
| tenants, packages, tenant-registrations, users, system-permissions | `@Roles('SUPERADMIN')` ở class | Bỏ `authorize()` / `superadminAuth.authorize()`. Bỏ `SuperadminAuthModule` khỏi module nếu không còn dùng. |
| tenant-rbac `tenants/:tenant_id` | `@Roles('SUPERADMIN')` | Giữ `actor()` (dùng trong transaction). |
| tenant-rbac `tenant` | `@Roles('ADMIN')` | Giữ `actor()`. |
| auth | `@Public()` cho login, forgot-password, reset-password | `me`, `logout`, `update-*` đi qua guard (chỉ cần session). |

Mã HTTP 401/403 của API cũ giữ nguyên. Message 403 đổi sang message chung của guard. Test controller kiểm tra message cụ thể sẽ được cập nhật.

`SuperadminAuthService` bị xoá khi không còn nơi dùng.

### D7. Module khung trong `workspace/` với endpoint stub

Mục tiêu là có endpoint thật để kiểm thử phân quyền theo mã quyền với tài khoản thật, mà không triển khai nghiệp vụ.

**Cấu trúc**:

```
src/modules/workspace/
  workspace.module.ts            gom 7 module, import vào AppModule
  articles/         articles.module.ts, articles.controller.ts
  categories/       categories.module.ts, categories.controller.ts
  sections/         sections.module.ts, sections.controller.ts
  media/            media.module.ts, media.controller.ts
  reviews/          reviews.module.ts, reviews.controller.ts
  chatbot/          chatbot.module.ts, chatbot.controller.ts
  tenant-settings/  tenant-settings.module.ts, tenant-settings.controller.ts
```

- **Chỉ có module và controller.** Chưa có service hay repository vì chưa có nghiệp vụ, tránh tạo file rỗng. Khi một module được triển khai thật, service và repository sẽ được thêm theo quy ước 4 file.
- **Phản hồi stub**: dùng một hàm nhỏ `stubResponse(action, permissions)` đặt trong `src/modules/workspace/utils/`, trả về `{ action, requiredPermissions, stub: true }`. `SuccessResponseInterceptor` sẵn có bọc lại thành `{ success: true, message, data }`.
- **Đầu vào**: endpoint không nhận DTO body. Tham số `:id` dùng `ParseUUIDPipe` để giữ đường dẫn ổn định, nhưng không tra cứu bản ghi.
- **Swagger**: mỗi module một tag riêng dạng `Workspace (stub) - <Module>` (ví dụ `Workspace (stub) - Articles`), `@ApiCookieAuth('helpcenter.sid')`. Mỗi endpoint mô tả mã quyền yêu cầu cùng các phản hồi 401, 403 và 503.
- **Nguyên tắc**: endpoint chỉ dùng `@RequirePermissions` / `@RequireAnyPermission`, không dùng `@Roles`. SUPERADMIN không có quyền tenant nên nhận 403.

**Bảng endpoint** (prefix `/api/v1/workspace`):

| Module | Method + path | Yêu cầu |
| --- | --- | --- |
| articles | `POST /articles` | `article.create` |
| | `GET /articles` | any: `article.read.own`, `article.read.all` |
| | `GET /articles/:id` | any: `article.read.own`, `article.read.all` |
| | `PATCH /articles/:id` | any: `article.update.own`, `article.update.all` |
| | `DELETE /articles/:id` | any: `article.delete.own`, `article.delete.all` |
| | `POST /articles/:id/restore` | `article.restore` |
| | `POST /articles/:id/publish` | `article.publish` |
| | `GET /articles/:id/preview` | any: `article.preview.own`, `article.preview.all` |
| categories | `POST /categories` | `category.create` |
| | `GET /categories`, `GET /categories/:id` | `category.read` |
| | `PATCH /categories/:id` | `category.update` |
| | `DELETE /categories/:id` | `category.delete` |
| | `POST /categories/:id/restore` | `category.restore` |
| sections | `POST /sections` | `section.create` |
| | `GET /sections`, `GET /sections/:id` | `section.read` |
| | `PATCH /sections/:id` | `section.update` |
| | `DELETE /sections/:id` | `section.delete` |
| | `POST /sections/:id/restore` | `section.restore` |
| media | `POST /media` | `media.upload` |
| | `GET /media` | `media.read` |
| | `PATCH /media/:id` | `media.update` |
| | `DELETE /media/:id` | any: `media.delete.own`, `media.delete.all` |
| reviews | `GET /reviews/queue` | `review.queue.read` |
| | `POST /reviews/articles/:id/submit` | any: `review.submit.own`, `review.submit.all` |
| | `POST /reviews/:id/decision` | `review.decide` |
| chatbot | `GET /chatbot/settings` | `chatbot.settings.view` |
| | `PATCH /chatbot/settings` | `chatbot.settings.update` |
| | `POST /chatbot/knowledge` | `chatbot.knowledge.manage` |
| | `GET /chatbot/conversations` | `chatbot.conversation.read` |
| | `DELETE /chatbot/conversations/:id` | `chatbot.conversation.delete` |
| | `GET /chatbot/analytics` | `chatbot.analytics.read` |
| tenant-settings | `GET /tenant-settings` | `tenant_settings.view` |
| | `PATCH /tenant-settings` | `tenant_settings.update` |

Các nhóm mã `user.*`, `role.*`, `child_tenant.*` không có stub. API user hiện là API platform (SUPERADMIN), còn API role của tenant đang dùng vai trò ADMIN. Ánh xạ các mã này sang endpoint sẽ đổi nghiệp vụ hiện có nên nằm ngoài change này.

- *Phương án khác*: một module probe duy nhất với vài endpoint đại diện. Bị loại theo lựa chọn của người dùng. Module khung theo resource giữ sẵn đường dẫn và mã quyền cho các module thật sau này.

## Sequence diagram

Bản đầy đủ có bảng vai trò thành phần: xem `sequence-diagram.md`.

### Luồng chuẩn: cache hit, đủ quyền

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Session middleware
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant R as Redis
    participant H as Controller / Service
    participant DB as PostgreSQL

    C->>S: POST /api/v1/... + cookie helpcenter.sid
    S->>R: GET sess:<sid>
    R-->>S: { userId }
    S->>G: canActivate()
    G->>G: Đọc metadata @Public / @Roles / @RequirePermissions
    G->>A: resolveIdentity(userId)
    A->>R: GET auth:identity:<userId>
    R-->>A: { role, tenantId, permissions }
    A-->>G: identity
    G->>G: Kiểm tra role / mã quyền → đạt
    G->>H: Cho qua
    H->>DB: Nghiệp vụ hiện có (không đổi)
    DB-->>H: Dữ liệu
    H-->>C: 2xx
```

### Cache miss và lỗi nạp identity

```mermaid
sequenceDiagram
    autonumber
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant R as Redis
    participant DB as PostgreSQL

    G->>A: resolveIdentity(userId)
    A->>R: GET auth:identity:<userId>
    R-->>A: nil (hoặc lỗi Redis → coi như miss)
    A->>DB: findIdentityById (RepeatableRead)
    alt DB trả user ACTIVE
        DB-->>A: user + role_permissions + tenant_permissions
        A->>A: Tính permissions (ADMIN = snapshot, role tuỳ chỉnh = giao)
        A->>R: SET auth:identity:<userId> EX 60
        Note over A,R: SET lỗi → chỉ log, vẫn trả identity
        A-->>G: identity
    else Không có user / không ACTIVE
        DB-->>A: null / INACTIVE
        A-->>G: 401 AUTH_INVALID_SESSION
    else DB lỗi
        DB-->>A: error
        A-->>G: 503 AUTHZ_IDENTITY_UNAVAILABLE
        Note over G: Không fallback sang session.permissions
    end
```

### Gọi endpoint stub trong workspace

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant W as CategoriesController (stub)

    C->>G: POST /api/v1/workspace/categories
    G->>G: Metadata @RequirePermissions('category.create')
    G->>A: resolveIdentity(userId)
    A-->>G: identity (Redis hoặc DB)
    alt permissions['category.create'] === true
        G->>W: Cho qua
        W->>W: stubResponse('category.create', ['category.create'])
        Note over W: Không truy cập database
        W-->>C: 200 { success, data: { action, requiredPermissions, stub: true } }
    else Thiếu mã / SUPERADMIN / gói không có
        G-->>C: 403 AUTHZ_PERMISSION_DENIED
    end
```

## Risks / Trade-offs

- **[Rủi ro] Endpoint stub bị hiểu nhầm là API đã hoạt động.**
  → Tag Swagger `Workspace (stub) - <Module>` và trường `stub: true` trong phản hồi. Module thật sẽ thay stub trong change riêng.
- **[Rủi ro] Role hoặc quyền cũ còn hiệu lực tối đa 60 giây khi xoá cache lỗi.** API platform trước đây đọc DB mỗi request.
  → Mọi chỗ đổi role, trạng thái user hay quyền role đều đã `DEL auth:identity:*` sau commit. Giới hạn 60 giây khớp spec `tenant-effective-permissions`.
- **[Rủi ro] Hạ gói không xoá cache, nên quyền Pro còn tối đa 60 giây.**
  → Chấp nhận theo spec hiện có. Không sửa luồng hạ gói trong change này.
- **[Rủi ro] Global guard chặn nhầm endpoint public chưa được đánh dấu.**
  → Rà toàn bộ controller trong tasks. Integration test gọi login, forgot-password, reset-password khi chưa đăng nhập.
- **[Rủi ro] Thứ tự middleware: guard cần `request.session` đã được nạp.**
  → Session middleware chạy trước guard (middleware Express luôn chạy trước guard của NestJS). Có test xác nhận.
- **[Trade-off] Thêm một lần GET Redis mỗi request.** Rẻ hơn truy vấn DB hiện có của `SuperadminAuthService`.
- **[Trade-off] Message 403 của API platform đổi sang message chung.** Mã HTTP giữ nguyên. Frontend chỉ dựa trên status hoặc code nên không bị ảnh hưởng.

## Migration Plan

1. Thêm `resolveIdentity`, guard, decorator và mã lỗi. Đăng ký `APP_GUARD`, đánh dấu `@Public()` cho các endpoint auth công khai.
2. Thêm `@Roles` cho các controller platform và tenant-rbac, rồi gỡ `authorize()` trong service.
3. Tạo module khung trong `workspace/` và import `WorkspaceModule` vào `AppModule`.
4. Chạy toàn bộ test (`npm test`) và kiểm tra thủ công qua Swagger với từng role (SUPERADMIN, ADMIN, role tuỳ chỉnh, user không role).
5. Rollback: gỡ provider `APP_GUARD`, revert các decorator và bỏ import `WorkspaceModule`. Không có migration DB nên không cần khôi phục dữ liệu.
