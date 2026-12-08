# Tasks

## 1. Nạp identity dùng chung

- [x] 1.1 Tách `AuthService.resolveIdentity(userId)` từ `currentSession`:
  - đọc `auth:identity:<userId>`; lỗi Redis GET coi như cache miss;
  - cache miss thì gọi `currentUser`;
  - ghi lại bằng `SET EX 60`; lỗi SET chỉ ghi log;
  - lỗi DB không phải 401 thì ném 503 `AUTHZ_IDENTITY_UNAVAILABLE`.

  `currentSession` gọi lại hàm này và vẫn đồng bộ session như cũ. Kiểm chứng: thêm test trong `src/modules/auth/test/` cho các nhánh cache hit, cache miss, SET lỗi, DB lỗi → 503, user INACTIVE → 401; test `/auth/me` hiện có vẫn pass.
- [x] 1.2 Thêm mã lỗi `AUTHZ_ROLE_REQUIRED`, `AUTHZ_PERMISSION_DENIED`, `AUTHZ_IDENTITY_UNAVAILABLE` và hàm tạo lỗi trong `src/modules/auth/errors/`; cập nhật `src/modules/auth/docs/ERROR_CODES.md`. Kiểm chứng: unit test xác nhận status 403/503 và body có `code` khi đi qua `HttpExceptionFilter`.

## 2. Guard và decorator

- [x] 2.1 Tạo `@Public()`, `@Roles()`, `@RequirePermissions()`, `@RequireAnyPermission()` trong `src/modules/auth/decorators/`, mỗi decorator một file. Kiểm chứng: unit test xác nhận metadata được ghi đúng key.
- [x] 2.2 Tạo `AuthorizationGuard` trong `src/modules/auth/guards/` theo thứ tự D4 trong design:
  1. `@Public()`;
  2. `session.userId`;
  3. `resolveIdentity`;
  4. `@Roles` (ADMIN cần thêm `tenantId`);
  5. với endpoint mã quyền: yêu cầu `tenantId !== null`, rồi kiểm tra allOf / anyOf với `permissions[code] === true`.

  Kiểm chứng: unit test trong `src/modules/auth/test/` phủ mọi scenario của spec: public, thiếu session, SUPERADMIN / ADMIN / role tuỳ chỉnh / role null, thiếu mã, anyOf, SUPERADMIN gọi endpoint mã quyền → 403, identity `tenantId = null` có mã quyền → 403, và 503.
- [x] 2.3 Đăng ký guard làm `APP_GUARD` trong `AuthModule`; gắn `@Public()` cho `POST auth/login`, `auth/forgot-password`, `auth/reset-password`. Kiểm chứng: integration test gọi ba endpoint này khi chưa đăng nhập vẫn chạy như cũ, còn `GET /auth/me` không cookie trả 401.

## 3. Chuyển API platform sang `@Roles('SUPERADMIN')`

- [x] 3.1 Tenants: gắn `@Roles('SUPERADMIN')` ở class controller, bỏ `authorize()` trong service. Kiểm chứng: cập nhật `tenants.controller.spec.ts`; ADMIN → 403, không session → 401, SUPERADMIN giữ kết quả cũ.
- [x] 3.2 Packages: làm tương tự. Kiểm chứng: `packages.controller.spec.ts` pass với các nhánh 401/403/2xx.
- [x] 3.3 Tenant-registrations: làm tương tự, gồm cả upgrade, downgrade, active. Kiểm chứng: `tenant-registrations.controller.spec.ts` pass.
- [x] 3.4 Users: làm tương tự, giữ nguyên các lệnh xoá cache identity hiện có. Kiểm chứng: `users.controller.spec.ts` và các spec flows / bulk pass.
- [x] 3.5 System-permissions: làm tương tự. Kiểm chứng: `system-permissions.controller.spec.ts` pass.
- [x] 3.6 Xoá `SuperadminAuthService` và `SuperadminAuthModule` khi không còn nơi import. Kiểm chứng: `grep SuperadminAuth src` không còn kết quả và `npm run build` thành công.

## 4. Tenant-rbac

- [ ] 4.1 Gắn `@Roles('SUPERADMIN')` cho controller `tenants/:tenant_id` và `@Roles('ADMIN')` cho controller `tenant`; giữ `actor()` và nghiệp vụ hiện tại. Kiểm chứng: `tenant-rbac.integration.spec.ts` pass; thêm case role tuỳ chỉnh gọi `POST /tenant/roles` → 403.

## 5. Module khung trong `workspace/`

- [x] 5.1 Tạo hàm `stubResponse(action, permissions)` trong `src/modules/workspace/utils/` và `workspace.module.ts` gom các module con, rồi import `WorkspaceModule` vào `AppModule`. Kiểm chứng: `npm run build` thành công; Swagger hiển thị mỗi module một tag `Workspace (stub) - <Module>`.
- [x] 5.2 Tạo module `articles` (module + controller) với 8 endpoint theo bảng D7, trong đó các cặp `.own` / `.all` dùng `@RequireAnyPermission`. Kiểm chứng: test controller (dùng guard thật, mock `resolveIdentity`) xác nhận:
  - có mã → 200 với `stub: true`;
  - thiếu mã → 403;
  - chỉ có `.own` → 200;
  - không session → 401.
- [x] 5.3 Tạo module `categories` và `sections` (mỗi module 6 endpoint) theo bảng D7. Kiểm chứng: test controller với từng mã `*.create|read|update|delete|restore`, có và không có mã.
- [x] 5.4 Tạo module `media` (4 endpoint) và `reviews` (3 endpoint) theo bảng D7. Kiểm chứng: test controller, gồm case `media.delete.own` → 200 và case thiếu cả hai mã delete → 403.
- [x] 5.5 Tạo module `chatbot` (6 endpoint) và `tenant-settings` (2 endpoint) theo bảng D7. Kiểm chứng: test controller, gồm case ADMIN có snapshot không chứa `chatbot.settings.view` → 403.
- [x] 5.6 Xác nhận SUPERADMIN gọi endpoint `workspace/` nhận 403, và endpoint stub không gọi Prisma. Kiểm chứng: test cho SUPERADMIN → 403; `grep -r "Prisma" src/modules/workspace` không có kết quả.

## 6. Tài liệu và kiểm tra tích hợp

- [x] 6.1 Cập nhật Swagger: controller được bảo vệ có `@ApiUnauthorizedResponse`, `@ApiForbiddenResponse` và mô tả 503; endpoint `@Public()` không yêu cầu cookie. Kiểm chứng: đối chiếu trên `/api/docs`; `auth-swagger.spec.ts` pass.
- [x] 6.2 Ghi quy ước dùng `@Public`, `@Roles`, `@RequirePermissions`, `@RequireAnyPermission` cho endpoint mới vào `README.md` của backend, kèm bảng endpoint stub `workspace/` và mã quyền, cùng link tới `openspec/changes/add-api-authorization/sequence-diagram.md`. Kiểm chứng: README có mục phân quyền API.
- [x] 6.3 Kiểm tra toàn hệ thống: `npm test` và `npm run build` pass; rà mọi `@Controller` trong `src/` để chắc mỗi endpoint hoặc có `@Public()`, hoặc có `@Roles` / `@RequirePermissions`, hoặc được chủ đích chỉ cần đăng nhập.
- [ ] 6.4 Kiểm tra thủ công qua Swagger với bốn tài khoản SUPERADMIN, ADMIN, role tuỳ chỉnh và user không role, theo các luồng trong `sequence-diagram.md`; với role tuỳ chỉnh, bật hoặc tắt từng mã quyền rồi gọi endpoint `workspace/` tương ứng để thấy kết quả 200 hoặc 403. Riêng việc thu hồi quyền: sửa role hoặc trạng thái user rồi gọi lại endpoint phải thấy hiệu lực ngay ở request kế tiếp.

## Workflow follow-up

- Archive change sau khi review và hoàn tất kiểm tra.
