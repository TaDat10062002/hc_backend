# Đề xuất: Bảo vệ endpoint API bằng phân quyền

## Why

Hệ thống đã có đủ dữ liệu quyền: `system_permissions` → `package_permissions` → `tenant_permissions` → `role_permissions`. Quyền hiệu lực cũng đã được tính và cache trong Redis (`auth:identity:<userId>`, TTL 60 giây).

Tuy vậy, API chưa có lớp phân quyền chung:
- Mỗi service tự gọi hàm kiểm tra role (`SuperadminAuthService.authorize`, `TenantRbacService.actor`) và đọc database ở mọi request.
- Endpoint mới quên gọi hàm này sẽ bị mở.
- Các mã quyền như `article.create`, `role.read`... chưa bảo vệ endpoint nào.

Cần một lớp authorization mặc định-từ-chối ở cấp endpoint, đọc quyền từ Redis cho mỗi request, để API hiện có được bảo vệ thống nhất và module mới chỉ cần khai báo yêu cầu quyền.

## What Changes

- **Mặc định yêu cầu đăng nhập**: thêm lớp authorization toàn cục cho mọi endpoint dưới `/api/v1`. Endpoint công khai (login, forgot-password, reset-password) phải được đánh dấu rõ.
- **Nạp identity từ Redis**:
  - mỗi request lấy identity (role, tenantId, permissions) từ Redis;
  - khi cache thiếu, đọc database rồi ghi lại cache 60 giây;
  - khi đọc database lỗi, trả 503 và không dùng `session.permissions` làm nguồn cấp quyền.
- **Khai báo yêu cầu ở endpoint**:
  - theo vai trò hệ thống (SUPERADMIN cho API platform, ADMIN cho API RBAC của tenant);
  - hoặc theo mã quyền: cần tất cả mã (allOf) hoặc ít nhất một mã (anyOf).
- **Công thức quyền hiệu lực giữ nguyên**:
  - ADMIN = snapshot `tenant_permissions`;
  - role tuỳ chỉnh = `role_permissions ∩ tenant_permissions`;
  - SUPERADMIN không có quyền tenant.
- **Phạm vi của SUPERADMIN**:
  - không thao tác trên module nào của ADMIN, ngoại trừ hai module **users** (`/users`) và **RBAC** (`/tenants/:tenant_id/...`);
  - mọi endpoint trong `workspace/` và `/tenant/...` trả 403 cho SUPERADMIN;
  - các module riêng của platform (tenants, packages, tenant-registrations, system-permissions) vẫn chỉ dành cho SUPERADMIN.
- **Chuyển API hiện có sang lớp mới**:
  - các controller platform (tenants, packages, tenant-registrations, users, system-permissions, RBAC platform) khai báo SUPERADMIN thay cho lời gọi `SuperadminAuthService.authorize` trong service;
  - controller `/tenant/...` của tenant-rbac khai báo ADMIN, còn `TenantRbacService.actor()` giữ nguyên vì nó dùng dữ liệu actor trong transaction.
- **Thay đổi hành vi nhỏ**: kiểm tra SUPERADMIN chuyển từ đọc database mỗi request sang identity cache.
  - Đổi role hoặc trạng thái user đã xoá cache ngay sau commit.
  - Chỉ khi xoá cache lỗi thì role cũ còn tối đa 60 giây, đúng giới hạn đã chấp nhận trong `tenant-effective-permissions`.
- **Module khung trong `workspace/` để test phân quyền**:
  - tạo 7 module: `articles`, `categories`, `sections`, `media`, `reviews`, `chatbot`, `tenant-settings`;
  - mỗi module có endpoint stub khai báo đúng mã quyền trong catalog;
  - khi guard cho qua, endpoint trả 200 kèm tên action và mã quyền yêu cầu;
  - endpoint không đọc hoặc ghi database, không validate body.

  Mục đích là kiểm thử phân quyền theo mã quyền đầu-cuối với tài khoản thật, ngay trong Swagger. Các module sau này thay stub bằng nghiệp vụ thật nhưng giữ đường dẫn và mã quyền.

Không thay đổi:
- công thức quyền hiệu lực;
- schema, migration và catalog mã quyền;
- cookie và session;
- định dạng `/auth/me`;
- nghiệp vụ của từng module.

Ngoài phạm vi: change này **chỉ bảo vệ endpoint**, không triển khai nghiệp vụ của module nào. Endpoint trong `workspace/` chỉ là stub. Những phần sau sẽ thuộc change của từng module khi module đó được triển khai:
- nghiệp vụ thật (CRUD, lưu trữ, validate dữ liệu);
- kiểm tra cấp resource: cô lập tenant theo bản ghi, phân biệt `.own` / `.all`.

Các nhóm mã `user.*`, `role.*`, `child_tenant.*` không có endpoint stub. API user hiện là API platform, còn API role của tenant đang dùng vai trò ADMIN.

### Sequence diagram tổng quan

Chi tiết từng nhánh nằm trong `sequence-diagram.md`.

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant S as Session middleware
    participant G as Authorization guard
    participant R as Redis
    participant DB as PostgreSQL
    participant H as Controller / Service

    C->>S: Request + cookie helpcenter.sid
    S->>R: Đọc session
    R-->>S: { userId }
    S->>G: Chuyển request
    alt Endpoint public
        G->>H: Cho qua
    else Endpoint được bảo vệ
        G->>R: GET auth:identity:<userId>
        alt Cache hit
            R-->>G: { role, tenantId, permissions }
        else Cache miss
            G->>DB: Nạp identity (role_permissions ∩ tenant_permissions)
            DB-->>G: identity
            G->>R: SET auth:identity:<userId> EX 60
        end
        G->>G: Kiểm tra vai trò / mã quyền của endpoint
        alt Không đủ quyền
            G-->>C: 403
        else Đủ quyền
            G->>H: Cho qua (nghiệp vụ controller giữ nguyên)
            H-->>C: Phản hồi của controller
        end
    end
```

## Capabilities

### New Capabilities

- `api-authorization`: lớp phân quyền cho request API, gồm
  - xác thực session;
  - nạp identity từ Redis mỗi request;
  - kiểm tra vai trò hoặc mã quyền ở cấp endpoint;
  - mã lỗi 401/403/503 thống nhất;
  - bộ endpoint stub trong `workspace/` ánh xạ mã quyền tenant, phục vụ kiểm thử.

### Modified Capabilities

Không có. Chưa có spec chính trong `openspec/specs/`. Spec `tenant-effective-permissions` (change `add-tenant-rbac-management`) được dùng làm nguồn quyền, không bị sửa yêu cầu.

## Impact

- **Code mới** trong `src/modules/auth/`:
  - guard toàn cục;
  - decorator public, vai trò và mã quyền;
  - hàm nạp identity dùng chung với `/auth/me`.
- **Code mới** trong `src/modules/workspace/`:
  - 7 module khung, mỗi module gồm `*.module.ts` và `*.controller.ts` chứa endpoint stub;
  - `workspace.module.ts` gom các module này lại và được import vào `AppModule`.
- **Code sửa**:
  - `AuthService.currentSession` tái dùng hàm nạp identity;
  - controller platform và tenant-rbac thêm decorator;
  - service platform bỏ lời gọi `authorize` trùng lặp;
  - `auth.controller` đánh dấu public cho login, forgot-password, reset-password.
- **API**:
  - endpoint public giữ nguyên;
  - mã 401/403 hiện có giữ nguyên;
  - thêm 503 khi không nạp được identity;
  - thêm nhóm endpoint stub `/api/v1/workspace/...`, gắn tag Swagger theo từng module, dạng `Workspace (stub) - <Module>`.
- **Redis**: dùng lại `auth:identity:<userId>`, không thêm key mới.
- **Dependency**: không thêm thư viện. Dùng Guard, Reflector và SetMetadata sẵn có của NestJS.
- **Tài liệu**: sequence diagram trong `sequence-diagram.md` và `design.md`, Swagger mô tả 401/403/503.
