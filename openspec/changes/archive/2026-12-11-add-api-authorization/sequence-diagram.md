# Sequence diagram phân quyền API

## Vai trò các thành phần

| Thành phần | Vai trò |
| --- | --- |
| Client | Frontend hoặc công cụ gọi API, gửi cookie `helpcenter.sid`. |
| Session middleware | `express-session` + `RedisStore`, nạp `request.session.userId`. |
| AuthorizationGuard | Global guard (`APP_GUARD`): đọc metadata endpoint, nạp identity, quyết định cho qua hoặc từ chối. |
| AuthService.resolveIdentity | Đọc identity từ Redis. Khi cache miss thì đọc database và ghi cache 60 giây. Dùng chung với `/auth/me`. |
| Redis | Lưu session và cache identity `auth:identity:<userId>`. |
| Controller / Service | Chỉ chạy khi guard cho qua. Nghiệp vụ giữ nguyên, không thuộc phạm vi change này. |
| Workspace controller (stub) | Endpoint trong `workspace/`, chỉ trả `{ action, requiredPermissions, stub: true }`, không truy cập database. |
| PostgreSQL | Nguồn dữ liệu users, roles, role_permissions, tenant_permissions và resource. |

## 1. Endpoint công khai

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Session middleware
    participant G as AuthorizationGuard
    participant H as AuthController

    C->>S: POST /api/v1/auth/login (không cookie)
    S->>G: canActivate()
    G->>G: Có @Public()
    G->>H: Cho qua, không nạp identity
    H-->>C: 200 + Set-Cookie helpcenter.sid
```

## 2. Thiếu session

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Session middleware
    participant G as AuthorizationGuard

    C->>S: GET /api/v1/tenants (không cookie / session hết hạn)
    S->>G: canActivate(), session.userId = undefined
    G->>G: Không có @Public()
    G-->>C: 401 AUTH_INVALID_SESSION
```

## 3. Nạp identity: cache hit, cache miss, lỗi

```mermaid
sequenceDiagram
    autonumber
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant R as Redis
    participant DB as PostgreSQL

    G->>A: resolveIdentity(userId)
    A->>R: GET auth:identity:<userId>
    alt Cache hit
        R-->>A: { role, tenantId, permissions }
        A-->>G: identity
    else Cache miss (hoặc lỗi Redis GET)
        R-->>A: nil
        A->>DB: findIdentityById(userId) trong transaction RepeatableRead
        alt User ACTIVE
            DB-->>A: user, roles, role_permissions, tenant_permissions
            A->>A: ADMIN → permissions = tenant_permissions<br/>role tuỳ chỉnh → role_permissions ∩ tenant_permissions<br/>còn lại → rỗng
            A->>R: SET auth:identity:<userId> EX 60
            Note over A,R: SET lỗi → chỉ ghi log
            A-->>G: identity
        else User không tồn tại / không ACTIVE
            DB-->>A: null hoặc status ≠ ACTIVE
            A-->>G: 401 AUTH_INVALID_SESSION
        else DB lỗi
            DB-->>A: error
            A-->>G: 503 AUTHZ_IDENTITY_UNAVAILABLE
            Note over G: Không dùng session.permissions để cấp quyền
        end
    end
```

## 4. API platform: yêu cầu SUPERADMIN

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant H as PackagesController / Service
    participant DB as PostgreSQL

    C->>G: POST /api/v1/packages
    G->>G: Metadata @Roles('SUPERADMIN')
    G->>A: resolveIdentity(userId)
    A-->>G: identity
    alt identity.role = SUPERADMIN
        G->>H: Cho qua
        H->>DB: Tạo package (nghiệp vụ giữ nguyên)
        H-->>C: 201
    else role khác (ADMIN, role tuỳ chỉnh, null)
        G-->>C: 403 AUTHZ_ROLE_REQUIRED
    end
```

## 5. API RBAC của tenant: yêu cầu ADMIN

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as AuthorizationGuard
    participant H as TenantRbacController / Service
    participant DB as PostgreSQL

    C->>G: POST /api/v1/tenant/roles
    G->>G: Metadata @Roles('ADMIN'), resolveIdentity
    alt role = ADMIN và tenantId ≠ null
        G->>H: Cho qua
        H->>DB: actor() + tạo role trong tenant của actor (giữ nguyên)
        H-->>C: 201
    else role khác hoặc không có tenant
        G-->>C: 403 AUTHZ_ROLE_REQUIRED
    end
```

## 6. Endpoint workspace stub: yêu cầu mã quyền

Bảng đầy đủ endpoint và mã quyền: xem `design.md`, mục D7.

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant W as ArticlesController (stub)

    C->>G: POST /api/v1/workspace/articles
    G->>G: Metadata @RequirePermissions('article.create')
    G->>A: resolveIdentity(userId)
    A-->>G: identity
    alt permissions['article.create'] === true
        G->>W: Cho qua
        Note over W: Không truy cập database
        W-->>C: 200 { data: { action: 'article.create', requiredPermissions: ['article.create'], stub: true } }
    else Thiếu mã (role không cấu hình, gói không có, hoặc SUPERADMIN)
        G-->>C: 403 AUTHZ_PERMISSION_DENIED
    end
```

### 6b. Cặp `.own` / `.all` trên endpoint stub

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as AuthorizationGuard
    participant W as ArticlesController (stub)

    C->>G: PATCH /api/v1/workspace/articles/:id
    G->>G: @RequireAnyPermission('article.update.own', 'article.update.all')
    alt Có ít nhất một mã
        G->>W: Cho qua
        Note over W: Stub không kiểm tra chủ sở hữu.<br/>Kiểm tra .own thuộc change của module articles.
        W-->>C: 200 { action: 'article.update', requiredPermissions: [...], stub: true }
    else Không có mã nào
        G-->>C: 403 AUTHZ_PERMISSION_DENIED
    end
```

## 7. Thu hồi quyền phản ánh vào request kế tiếp

```mermaid
sequenceDiagram
    autonumber
    participant AD as ADMIN
    participant RB as TenantRbacService
    participant DB as PostgreSQL
    participant R as Redis
    participant U as User B
    participant G as AuthorizationGuard

    AD->>RB: PATCH /api/v1/tenant/roles/:id (bỏ article.publish)
    RB->>DB: UPDATE role_permissions
    DB-->>RB: commit
    RB->>R: DEL auth:identity:<user của role>
    RB-->>AD: 200
    U->>G: POST /api/v1/workspace/articles/:id/publish
    G->>R: GET auth:identity:<B>
    R-->>G: nil
    G->>DB: findIdentityById(B)
    DB-->>G: permissions không còn article.publish
    G->>R: SET auth:identity:<B> EX 60
    G-->>U: 403 AUTHZ_PERMISSION_DENIED
    Note over R,G: Hạ gói không DEL cache → quyền cũ tối đa 60 giây (theo spec hiện có)
```
