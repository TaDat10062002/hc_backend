# Helpcenter Backend

## API documentation

Set `NODE_ENV=development` and start the backend, then open one of the two Swagger UI pages: `http://localhost:3000/api/v1/docs/superadmin` (auth and `Superadmin - *` endpoints) or `http://localhost:3000/api/v1/docs/admin` (auth, `Admin - *` and workspace endpoints). Endpoints are assigned to a page by their `@ApiTags` prefix. Swagger is not mounted in other environments. Authentication endpoints use the `helpcenter.sid` session cookie.

## Phân quyền API

Mọi endpoint dưới `/api/v1` đều đi qua `AuthorizationGuard` toàn cục và **mặc định yêu cầu đăng nhập**. Guard lấy identity (role, tenantId, permissions) từ Redis `auth:identity:<userId>` (TTL 60 giây), cache thiếu thì đọc database. Luồng chi tiết: [sequence-diagram.md](openspec/changes/archive/2026-12-11-add-api-authorization/sequence-diagram.md).

Khai báo yêu cầu ở endpoint mới bằng decorator trong `src/modules/auth/decorators/` (mức method ghi đè mức class):

| Decorator | Ý nghĩa |
| --- | --- |
| (không khai báo) | Chỉ cần đăng nhập. |
| `@Public()` | Không cần đăng nhập. |
| `@Roles('SUPERADMIN')` / `@Roles('ADMIN')` | Cần đúng role hệ thống; ADMIN còn phải thuộc một tenant. |
| `@RequirePermissions(...codes)` | Cần tất cả mã quyền. |
| `@RequireAnyPermission(...codes)` | Cần ít nhất một mã (dùng cho cặp `.own` / `.all`). |

Endpoint theo mã quyền luôn từ chối tài khoản không thuộc tenant (kể cả SUPERADMIN). Guard không kiểm tra cấp bản ghi (tenant của resource, chủ sở hữu); service của module phải tự làm. Gắn `@ApiAuthorizationResponses()` để Swagger mô tả 401/403/503. Mã lỗi: [auth/docs/ERROR_CODES.md](src/modules/auth/docs/ERROR_CODES.md).

### Endpoint stub `workspace/`

Chỉ để kiểm thử phân quyền: trả `{ action, requiredPermissions, stub: true }`, không đọc hay ghi database. Đường dẫn có tiền tố `/api/v1/workspace`.

| Method + path | Mã quyền (`a` \| `b`: cần một trong hai) |
| --- | --- |
| `POST /articles` | `article.create` |
| `GET /articles`, `GET /articles/:id` | `article.read.own` \| `article.read.all` |
| `PATCH /articles/:id` | `article.update.own` \| `article.update.all` |
| `DELETE /articles/:id` | `article.delete.own` \| `article.delete.all` |
| `POST /articles/:id/restore` | `article.restore.own` \| `article.restore.all` |
| `POST /articles/:id/publish` | `article.publish` |
| `GET /articles/:id/preview` | `article.preview.own` \| `article.preview.all` |
| `POST /categories` | `category.create` |
| `GET /categories`, `GET /categories/:id` | `category.read` |
| `PATCH /categories/:id` | `category.update` |
| `DELETE /categories/:id` | `category.delete` |
| `POST /categories/:id/restore` | `category.restore` |
| `POST /sections` | `section.create` |
| `GET /sections`, `GET /sections/:id` | `section.read` |
| `PATCH /sections/:id` | `section.update` |
| `DELETE /sections/:id` | `section.delete` |
| `POST /sections/:id/restore` | `section.restore` |
| `POST /media` | `media.upload` |
| `GET /media` | `media.read` |
| `PATCH /media/:id` | `media.update` |
| `DELETE /media/:id` | `media.delete.own` \| `media.delete.all` |
| `GET /reviews/queue` | `review.queue.read` |
| `POST /reviews/articles/:id/submit` | `review.submit.own` \| `review.submit.all` |
| `POST /reviews/:id/decision` | `review.decide` |
| `GET /chatbot/settings` | `chatbot.settings.view` |
| `PATCH /chatbot/settings` | `chatbot.settings.update` |
| `POST /chatbot/knowledge` | `chatbot.knowledge.manage` |
| `GET /chatbot/conversations` | `chatbot.conversation.read` |
| `DELETE /chatbot/conversations/:id` | `chatbot.conversation.delete` |
| `GET /chatbot/analytics` | `chatbot.analytics.read` |
| `GET /tenant-settings` | `tenant_settings.view` |
| `PATCH /tenant-settings` | `tenant_settings.update` |

## Project setup

```bash
$ npm install
```

## Database setup (PostgreSQL / Prisma)

Copy `.env.example` to `.env` and replace the placeholder with your PostgreSQL connection details. In PowerShell:

```powershell
Copy-Item .env.example .env
```

On macOS or Linux:

```bash
cp .env.example .env
```

Validate the Prisma schema with:

```bash
npm run prisma:validate
```

### Introspect an existing database

Set `DATABASE_URL` in `.env` to the existing PostgreSQL database, then pull its structure into `prisma/schema.prisma` and generate the Prisma Client:

```bash
npm run prisma:pull
npm run prisma:generate
```

`prisma:pull` reads the database structure and updates the local Prisma schema; it does not apply schema changes to the database.

The `prisma:pull` and `prisma:migrate:dev` npm scripts load `.env` using Node's built-in `--env-file` option. `prisma:migrate:deploy` reads `DATABASE_URL` from the deployment process environment.

If Prisma Migrate will manage this database afterward, baseline the existing schema first and review the generated baseline migration before marking it as applied. Do not run an initial development migration against a database that already has tables. See the [Prisma baselining guide](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining) for the baseline procedure.

### Existing users and staff roles

The `add_user_role` migration only creates the `user_role` enum and adds a nullable `users.role` column. It does not grant roles to existing users or alter existing check constraints or row-level security. Before applying it to an existing database, inspect its schema and policies, create and review a baseline according to the Prisma guide above, and review the migration against that database. Do not apply an initial migration that recreates existing tables.

An authorized operator must explicitly assign each approved role (`SUPERADMIN`, `ADMIN`, or `EDITOR`) through an approved database administration process. Check the intended account and tenant before assigning a role; do not infer `SUPERADMIN` from a null `tenant_id`.

### Vai trò và superadmin bootstrap

Role được lưu cho tài khoản và dùng để xác định SUPERADMIN. Quyền truy cập API xem mục [Phân quyền API](#phân-quyền-api).

Do not run `migrate deploy` directly against an unbaselined existing database. Back it up, generate a baseline reflecting its existing schema, compare and review the baseline SQL including constraints and RLS, and baseline it according to the Prisma migration documentation linked above. The existing `add_user_role` migration must run before the RBAC migration when the role column is absent. Rehearse the entire sequence on a representative isolated copy, verify old role and null mappings, tenants, constraints and policies, and coordinate the database migration with application deployment. Do not proceed if the baseline or checks cannot be verified.

After the migration and updated application are deployed, enter `SUPERADMIN_EMAIL`, `SUPERADMIN_NAME` and `SUPERADMIN_PASSWORD` in the local ignored `.env` file. Restrict access to this file and remove the password from it after use. From the backend directory run:

```powershell
npm run superadmin:create
```

The command uses `DATABASE_URL`, creates an active account with an Argon2 password hash and explicit SUPERADMIN role, and refuses to change an existing account with the same email. It does not apply migrations. Do not put passwords in command-line arguments or shell history. Verify login and the stored role after creation.

Rollback requires stopping role writes and restoring a compatible application and database together. Before reconstructing the old enum column, verify that every role code in use is one of `SUPERADMIN`, `ADMIN` or `EDITOR`; stop if any cannot be represented. Preserve nulls and validate all mappings, constraints, RLS and policies on an isolated copy. If safe reconstruction cannot be verified, use a tested database backup and a coordinated recovery plan. Do not automatically remove newly created users.

### Create and apply migrations

For a new or disposable development database, define models in `prisma/schema.prisma` and create/apply a migration with:

```bash
npm run prisma:migrate:dev -- --name init
```

Commit the reviewed migration files in `prisma/migrations/`. Deployment environments apply committed migrations with:

```bash
npm run prisma:migrate:deploy
```

`prisma:migrate:dev` creates and applies migrations in development. `prisma:migrate:deploy` only applies pending committed migrations; it does not create new ones. These commands require a valid `DATABASE_URL` for the target environment.

### Query the database from NestJS

NestJS `ConfigModule` loads `.env` during bootstrap. The application connects Prisma during startup and disconnects on graceful shutdown. A valid, reachable PostgreSQL `DATABASE_URL` is required to start the application. Production environments should provide `DATABASE_URL` through their runtime environment.

The Supabase SDK dependency is installed, but no Supabase module is currently registered. `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are optional placeholders for future SDK integration and can stay empty. PostgreSQL access, including a database hosted by Supabase, uses `DATABASE_URL` through Prisma.

`PrismaModule` provides `PrismaService`. Feature modules import it and keep their Prisma queries in their own repositories. Authentication uses the backend's session flow.

```typescript
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.users.findMany();
  }
}
```

The generated Prisma Client is stored under `src/generated/prisma`; run `npm run prisma:generate` after changing the Prisma schema or pulling database changes.

### Staff sessions

Configure `REDIS_URL` and a long random `SESSION_SECRET` in the runtime environment. The example file contains placeholders only. Redis must be reachable when the application starts; configure Redis persistence and eviction according to your operational requirements. Redis failures do not fall back to in-memory sessions.

Staff can send `POST /api/v1/auth/login` with `{ "email": "...", "password": "..." }`, retrieve the current identity with `GET /api/v1/auth/me`, and invalidate the session with `POST /api/v1/auth/logout`. Login regenerates the session identifier. The identity response includes the current explicit `role` and `tenantId`, which can be null.

Mọi response JSON dùng `{ "success": boolean, "data": ..., "message": string }`. Khi không cần trả dữ liệu, `data` là `null`; lỗi xác thực có `success: false` và `data: null`. Lỗi validation đặt danh sách `errors` trong `data`. `login`, `forgot-password`, `reset-password`, `update-password` và `logout` không trả thông tin tài khoản trong `data`. `update-profile` chỉ trả `name` và `avatar_url`. Chỉ `GET /api/v1/auth/me` trả danh tính gồm `id`, `email`, `name`, `avatar_url`, `tenantId`, `role` và `permissions`.

### Danh mục quyền hệ thống cho giao diện tạo gói

`GET /api/v1/system-permissions` chỉ cho tài khoản SUPERADMIN đang hoạt động với session hợp lệ gọi. API trả toàn bộ 68 quyền từ bảng `system_permissions`, theo thứ tự hiển thị, không có bộ lọc hoặc phân trang. Không có API tạo, sửa hoặc xóa danh mục. Thiếu session hoặc tài khoản không hoạt động trả 401; role khác SUPERADMIN trả 403.

Sau khi xác minh tài khoản ở mỗi request, API đọc danh mục từ Redis. Cache miss sẽ đọc PostgreSQL rồi lưu kết quả dưới key `system-permissions:catalog:v6` trong 24 giờ. Giá trị Redis là JSON có dạng `{ "permissions": [...] }`, được xuống dòng và thụt lề để dễ kiểm tra; response API vẫn trả mảng quyền trong `data`. Khi sửa danh mục bằng migration, đổi phiên bản cache key hoặc chờ TTL hết để nhận dữ liệu mới.

Mỗi phần tử của `data` có dạng `{ "code": "category.delete", "name": "Xóa mềm category", "description": "Mục quyền xóa mềm category", "groupCode": "category", "displayOrder": 80 }`. UI dùng `code` làm giá trị checkbox và `groupCode` để gom nhóm: `user`, `role`, `category`, `section`, `article`, `review`, `media`, `settings`, `chatbot`. Nhóm nội dung phản ánh cấu trúc dự kiến `category → section → article`.

### Quản lý tenant

Mọi API `/api/v1/tenants` yêu cầu cookie session của tài khoản hiện đang `ACTIVE` và có role `SUPERADMIN` trong database. Thiếu session hoặc tài khoản không hoạt động trả 401; role khác trả 403. Response thành công có dạng `{ "success": true, "message": "...", "data": ... }`.

`POST /api/v1/tenants` nhận `name`, `email`, `slug`, `packageId` tùy chọn và trả 201 cùng tenant mới ở trạng thái `ACTIVE`. Ví dụ body: `{ "name": "Acme", "email": "contact@acme.com", "slug": "acme", "packageId": null }`. Tên được trim và không được rỗng; email bắt buộc, được trim, chuyển chữ thường và phải đúng định dạng; slug được trim, chuyển về chữ thường và chỉ gồm chữ thường, số, dấu gạch nối. `packageId` phải là UUID của gói tồn tại hoặc null. Email hoặc slug trùng trả 409 kể cả khi tenant cũ đã `DELETED`; gói không tồn tại hoặc body sai trả 400.

`GET /api/v1/tenants` nhận `page` (mặc định 1), `limit` (mặc định 10, tối đa 100), `status` (`ACTIVE`, `INACTIVE`, `DELETED`) và `search` (tìm trong tên hoặc slug, không phân biệt hoa thường). Mặc định không trả tenant `DELETED`; gửi `status=DELETED` để xem tenant đã xóa. Kết quả sắp theo `createdAt` rồi `id` giảm dần. `data` gồm `items` và `pagination` như sau:

```json
{
  "items": [{ "id": "22222222-2222-4222-8222-222222222222", "name": "Acme", "email": "contact@acme.com", "slug": "acme", "status": "ACTIVE", "packageId": null, "createdAt": "2026-11-16T00:00:00.000Z", "updatedAt": "2026-11-16T00:00:00.000Z" }],
  "pagination": { "page": 1, "limit": 10, "total": 1, "totalPages": 1, "hasPrevious": false, "hasNext": false }
}
```

`GET /api/v1/tenants/:id` trả tenant ở mọi trạng thái, kể cả `DELETED`; ID không tồn tại trả 404. `PUT /api/v1/tenants/:id` thay toàn bộ `name`, `email`, `slug`, `packageId` cho tenant chưa xóa, giữ nguyên `status`. Body ví dụ: `{ "name": "Acme", "email": "contact@acme.com", "slug": "acme", "packageId": null }`; bỏ `packageId` cũng gỡ liên kết gói. Body sai hoặc gói không tồn tại trả 400; tenant đã xóa, email hoặc slug trùng trả 409; ID không tồn tại trả 404.

`PATCH /api/v1/tenants/:id/status` nhận duy nhất `{ "status": "ACTIVE" }` hoặc `INACTIVE`; tenant `DELETED` trả 409. `DELETE /api/v1/tenants/:id` xóa mềm bằng cách chuyển sang `DELETED` và giữ tenant cùng quan hệ user/gói. `POST /api/v1/tenants/:id/restore` chỉ nhận tenant `DELETED`, khôi phục về `INACTIVE` và giữ các quan hệ; không tự kích hoạt. Các thao tác thành công trả 200 cùng tenant và `updatedAt` mới. Gọi lặp khi trạng thái không phù hợp trả 409; ID không tồn tại trả 404. Body PATCH sai trả 400.

Migration `add_tenant_email` trước tiên thêm cột email nullable và unique index để giữ tenant cũ. Cần gán email thật, duy nhất sau khi chuẩn hóa cho từng tenant hiện có, rồi chạy migration đặt cột `NOT NULL` trước khi triển khai bản ứng dụng yêu cầu email. Không dùng email tạm hoặc giả để backfill.

### Quản lý gói

Các API `/api/v1/packages` yêu cầu session của tài khoản ACTIVE có role SUPERADMIN được gán rõ ràng. Thiếu session, tài khoản không tồn tại hoặc không ACTIVE trả 401; role khác trả 403. SUPERADMIN lấy mã quyền từ `GET /api/v1/system-permissions`, rồi tự chọn `permissionCodes` khi tạo từng gói. Không có bộ quyền được seed sẵn theo gói.

Tạo gói bằng `POST /api/v1/packages` với body ví dụ:

```json
{
  "code": "PRO",
  "name": "Pro",
  "description": "Gói cho nhóm đang phát triển",
  "maxUsers": 15,
  "permissionCodes": ["article.create", "article.read.all"]
}
```

`code` được trim và chuyển thành chữ hoa; chỉ chấp nhận chữ, số và dấu gạch dưới. `name` không được rỗng, `maxUsers` là số nguyên dương, `permissionCodes` phải là mảng được gửi tường minh, có thể rỗng, không trùng và chỉ chứa mã quyền có trong danh mục. API trả 201 với gói mới và `permissionCodes`; mã gói trùng trả 409, quyền không tồn tại hoặc dữ liệu không hợp lệ trả 400. Tạo gói và liên kết quyền diễn ra trong một transaction.

Các mức dự kiến là FREE: 5, PRO: 15, ULTRA: 25 người dùng mỗi tenant. SUPERADMIN nhập `maxUsers` và chọn quyền cho từng gói.

`GET /api/v1/packages` nhận `page` (mặc định 1), `limit` (mặc định 10, tối đa 100), `status` (`ACTIVE` hoặc `INACTIVE`) và `search` (tìm chuỗi con trong mã hoặc tên gói, không phân biệt hoa thường). Có thể kết hợp bộ lọc. `data` gồm `items` và `pagination` với `page`, `limit`, `total`, `totalPages`, `hasPrevious` (`page > 1`) và `hasNext` (`page < totalPages`); thứ tự là `createdAt` giảm dần rồi `id` giảm dần. Khi không có kết quả ở trang đầu, `totalPages` là 0 và cả hai cờ là `false`. `GET /api/v1/packages/:id` trả thêm `permissionCodes`, ID không tồn tại trả 404.

`PUT /api/v1/packages/:id` thay toàn bộ nội dung và bộ quyền khi gói hiện đang INACTIVE và không có tenant nào tham chiếu, bất kể trạng thái tenant. Body phải gửi `code`, `name`, `maxUsers` và `permissionCodes`; `description` có thể bỏ qua hoặc gửi `null` để xóa mô tả. Ví dụ cập nhật:

```json
{
  "code": "PRO",
  "name": "Pro",
  "description": "Gói cho nhóm đang phát triển",
  "maxUsers": 15,
  "permissionCodes": ["article.create", "article.read.all"]
}
```

Mã được trim và chuyển thành chữ hoa như lúc tạo. `permissionCodes` mới thay toàn bộ bộ quyền cũ; gửi `[]` để xóa hết liên kết quyền nhưng vẫn giữ danh mục quyền gốc. PUT trả 200 cùng chi tiết mới và giữ `status: "INACTIVE"`; ID không tồn tại trả 404, dữ liệu hoặc quyền không hợp lệ trả 400, gói ACTIVE, có tenant tham chiếu hoặc mã trùng trả 409. Cập nhật nội dung và quyền trong một transaction có khóa để xử lý request đồng thời.

`PATCH /api/v1/packages/:id/status` chỉ nhận `{ "status": "INACTIVE" }` hoặc `ACTIVE` và không sửa nội dung gói. `DELETE /api/v1/packages/:id` chỉ xóa cứng gói INACTIVE không có tenant nào tham chiếu, bất kể trạng thái tenant; trường hợp còn ACTIVE hoặc có tenant trả 409. Xóa gói xóa liên kết quyền nhưng giữ nguyên danh mục quyền gốc.

### Tự động hạ gói Pro hết hạn

Khi backend chạy, queue BullMQ `expired-package-downgrade` quét mỗi 60 giây, lấy tối đa 100 đăng ký `ACTIVE` + `HC_PRO` có `ended_at` đã qua (hết hạn lâu nhất trước) và hạ từng đăng ký về `HC_FREE`, cho kết quả giống `POST /api/v1/tenant-registrations/:id/downgrade`. Code nằm trong `src/modules/platform/tenant-registrations/processors/`.

Mỗi đăng ký được thử tối đa 3 lần. Nếu vẫn lỗi, cột `downgrade_failed_at` được ghi và các lượt quét sau bỏ qua đăng ký đó. Tìm các đăng ký cần xử lý thủ công:

```sql
SELECT id, tenant_id, ended_at, downgrade_failed_at
FROM tenant_registrations
WHERE downgrade_failed_at IS NOT NULL;
```

Sau khi sửa nguyên nhân (xem log lỗi), hạ gói bằng API trên (dấu lỗi tự được xóa), hoặc đặt `downgrade_failed_at = NULL` để tác vụ thử lại.

Redis dùng cho hàng đợi nên đặt `maxmemory-policy noeviction` để job không bị xóa khi đầy bộ nhớ.

### Hồ sơ và mật khẩu

Sau khi áp dụng migration `add_user_avatar_url`, tài khoản có session hợp lệ dùng `PATCH /api/v1/auth/update-profile` để đổi tên và ảnh đại diện trong một request. Dùng `multipart/form-data` với `name`, `avatar` (file) và/hoặc `remove_avatar=true` để xóa ảnh (JSON chỉ có `name`/`remove_avatar` cũng được). Không còn nhận `avatar_url`, và không thể sửa email qua API này. `GET /api/v1/auth/me` trả hồ sơ mới sau khi cập nhật.

File `avatar` chỉ nhận JPG/JPEG/PNG (kiểm tra cả nội dung file), tối đa 1MB (1.048.576 byte). Lỗi: `400 AUTH_AVATAR_INVALID_TYPE`, `400 AUTH_AVATAR_TOO_LARGE`, `503 STORAGE_UNAVAILABLE`. Ảnh lưu ở Supabase Storage, bucket `AVATARS_BUCKET` (mặc định `avatars`), đường dẫn `tenants/{tenantId}/users/{userId}/{uuid}.{png|jpg}` (tài khoản không thuộc tenant: `platform/users/{userId}/{uuid}.{png|jpg}`). Cột `avatar_url` chỉ lưu đường dẫn này; các API trả `avatar_url` ghép thành `{BACKEND_PUBLIC_URL}/api/v1/avatars/{path}` (để trống `BACKEND_PUBLIC_URL` thì trả URL tương đối). `GET /api/v1/avatars/{path}` là route công khai, BE lấy ảnh từ Storage và trả kèm cache dài hạn. Ảnh cũ bị xóa sau khi đổi. Cấu hình `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `AVATARS_BUCKET`, `BACKEND_PUBLIC_URL` rồi chạy `npm run storage:create-avatar-bucket` một lần để tạo bucket.

Gửi `PATCH /api/v1/auth/update-password` với `currentPassword` và `newPassword` để đổi mật khẩu. Mật khẩu mới dài từ 12 đến 128 ký tự. Sau khi đổi thành công, session hiện tại bị hủy và người dùng phải đăng nhập lại; các session khác được giữ nguyên.

Để khôi phục mật khẩu, cấu hình `GMAIL_USER`, `GMAIL_APP_PASSWORD` (mật khẩu ứng dụng Gmail) và `SUPERADMIN_PASSWORD_RESET_URL` là URL đầy đủ của trang frontend `/reset-password` (ví dụ local: `http://localhost:3000/reset-password`; môi trường triển khai: `https://ten-mien-frontend/reset-password`). Dùng HTTPS ngoài localhost. Gửi `POST /api/v1/auth/forgot-password` với `email`; phản hồi luôn giống nhau với email có hoặc không có tài khoản. Email chứa URL frontend có query `token`; frontend gửi token và `newPassword` tới `POST /api/v1/auth/reset-password`. Token chỉ dùng một lần, hết hạn sau 15 phút; tối đa ba yêu cầu mỗi email trong 15 phút. Session hiện có vẫn được giữ sau khi đặt lại. Không ghi token hoặc URL chứa token vào log, và cấu hình frontend tránh để lộ token qua referrer hoặc dịch vụ theo dõi. Nếu gửi Gmail thất bại, token bị hủy và phản hồi vẫn không tiết lộ trạng thái tài khoản.

The `helpcenter.sid` cookie is HTTP-only. Its seven-day lifetime and the Redis TTL are renewed on each request with an existing valid session, so seven days means inactivity rather than an absolute maximum. In production (`NODE_ENV=production`), the cookie is Secure and requires HTTPS. Use `SESSION_TRUST_PROXY=true` only when a trusted reverse proxy terminates HTTPS and is the single proxy directly in front of the application.

`SESSION_COOKIE_SAME_SITE` defaults to `lax` and can be `strict`, `lax`, or `none`. Set `FRONTEND_ORIGIN` to the exact allowed origin for credentialed CORS when required. Cross-site cookies (`none`) require production HTTPS and `FRONTEND_ORIGIN`; state-changing requests must include that exact `Origin` header. The frontend must send credentials on requests. Do not use a wildcard origin with credentialed requests.

For optional Redis integration checks, run `TEST_REDIS_URL=redis://127.0.0.1:6379 npm test -- src/modules/auth/test/auth.integration.spec.ts` with a dedicated, empty Redis instance. In PowerShell set `$env:TEST_REDIS_URL` first; do not point these checks at a shared Redis instance.

### Cấu hình môi trường và cấu trúc module

`.env.example` liệt kê toàn bộ biến môi trường hiện được sử dụng, kèm nhóm cấu hình và các trường dự phòng Supabase. Điền `DATABASE_URL`, `REDIS_URL` và `SESSION_SECRET` trong `.env`; điều chỉnh `NODE_ENV`, `PORT`, cấu hình cookie, proxy và frontend theo môi trường triển khai. File `.env` thật không được ghi đè khi cập nhật cấu hình mẫu.

Module chức năng được gom dưới `src/modules/<tên-module>/`. Auth gồm `dto/login.dto.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.repository.ts`, `auth.module.ts` và phần cấu hình session. Controller tiếp nhận HTTP, service xử lý xác thực, repository chứa các truy vấn Prisma. `src/infrastructure/redis/` cung cấp `RedisModule` và `RedisService`, chịu trách nhiệm kết nối Redis và đóng kết nối khi ứng dụng dừng; auth sử dụng Redis client này để lưu session.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```
