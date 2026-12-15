# Spec Delta

## MODIFIED Requirements

### Requirement: Endpoint workspace stub để kiểm thử phân quyền
Hệ thống MUST cung cấp endpoint stub dưới `/api/v1/workspace/` cho các nhóm articles, sections, media, reviews, chatbot và tenant-settings. Mỗi endpoint MUST khai báo mã quyền tenant tương ứng trong catalog.

Khi guard cho qua, endpoint MUST trả 200 với tên action và danh sách mã quyền yêu cầu. Endpoint MUST NOT đọc hoặc ghi dữ liệu nghiệp vụ.

#### Scenario: Role có quyền gọi endpoint stub
- **WHEN** user có `{ "section.create": true }` gọi `POST /api/v1/workspace/sections`
- **THEN** API trả 200 với `data` chứa action `section.create`, mã quyền yêu cầu, và không tạo bản ghi nào trong database

#### Scenario: Role thiếu quyền gọi endpoint stub
- **WHEN** user không có `section.create` gọi `POST /api/v1/workspace/sections`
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
