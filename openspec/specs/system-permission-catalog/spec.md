# system-permission-catalog Specification

## Purpose

Cung cấp một danh mục quyền gốc, độc lập và đầy đủ cho SUPERADMIN lựa chọn khi cấu hình gói Helpcenter, với mã quyền ổn định và nhãn phù hợp giao diện checkbox.

## Requirements

### Requirement: Danh mục quyền gốc đầy đủ
Hệ thống MUST seed cố định đúng một bản ghi cho mỗi mã quyền trong danh mục dưới đây. Mỗi bản ghi MUST có mã duy nhất, tên hiển thị tiếng Việt, nhóm hiển thị, mô tả và thứ tự hiển thị ổn định. Danh mục này độc lập với quyền đã cấp cho vai trò hoặc tenant.

#### Scenario: Khởi tạo danh mục
- **WHEN** hệ thống được triển khai với danh mục quyền gốc
- **THEN** có đủ 68 mã quyền dưới đây, không trùng mã và không có quyền quản trị nền tảng như `tenant.create` trong danh mục

| Nhóm | Mã quyền | Tên hiển thị |
|---|---|---|
| Người dùng | `user.read` | Xem người dùng |
| Người dùng | `user.create` | Tạo người dùng |
| Người dùng | `user.change_role` | Đổi vai trò người dùng |
| Người dùng | `user.change_status` | Đổi trạng thái người dùng |
| Người dùng | `user.update` | Sửa người dùng |
| Người dùng | `user.delete` | Xóa mềm người dùng |
| Người dùng | `user.restore` | Khôi phục người dùng |
| Người dùng | `user.reset_password` | Đặt lại mật khẩu người dùng |
| Vai trò | `role.read` | Xem vai trò |
| Vai trò | `role.create` | Tạo vai trò |
| Vai trò | `role.update` | Sửa vai trò |
| Vai trò | `role.delete` | Xóa vai trò |
| Vai trò | `role.assign` | Gán vai trò |
| Vai trò | `role.unassign` | Gỡ vai trò |
| Category | `category.read` | Xem category |
| Category | `category.create` | Tạo category |
| Category | `category.update` | Sửa category |
| Category | `category.delete` | Xóa mềm category |
| Category | `category.restore` | Khôi phục category |
| Category | `category.reorder` | Sắp xếp category |
| Category | `category.purge` | Xóa vĩnh viễn category |
| Section | `section.read` | Xem section |
| Section | `section.create` | Tạo section |
| Section | `section.update` | Sửa section |
| Section | `section.delete` | Xóa mềm section |
| Section | `section.restore` | Khôi phục section |
| Section | `section.move` | Chuyển section sang category khác |
| Section | `section.reorder` | Sắp xếp section |
| Section | `section.purge` | Xóa vĩnh viễn section |
| Bài viết | `article.create` | Tạo bài viết |
| Bài viết | `article.read.own` | Xem bài viết của mình |
| Bài viết | `article.read.all` | Xem mọi bài viết |
| Bài viết | `article.update.own` | Sửa bài viết của mình |
| Bài viết | `article.update.all` | Sửa mọi bài viết |
| Bài viết | `article.preview.own` | Xem trước bài viết của mình |
| Bài viết | `article.preview.all` | Xem trước mọi bài viết |
| Bài viết | `article.delete.own` | Xóa mềm bài viết của mình |
| Bài viết | `article.delete.all` | Xóa mềm mọi bài viết |
| Bài viết | `article.restore.own` | Khôi phục bài viết của mình |
| Bài viết | `article.restore.all` | Khôi phục mọi bài viết |
| Bài viết | `article.publish` | Xuất bản hoặc gỡ xuất bản bài viết |
| Bài viết | `article.move.own` | Chuyển bài viết của mình sang section khác |
| Bài viết | `article.move.all` | Chuyển mọi bài viết sang section khác |
| Bài viết | `article.reorder` | Sắp xếp bài viết |
| Bài viết | `article.revision.read.own` | Xem lịch sử bài viết của mình |
| Bài viết | `article.revision.read.all` | Xem lịch sử mọi bài viết |
| Bài viết | `article.revision.restore.own` | Khôi phục phiên bản bài viết của mình |
| Bài viết | `article.revision.restore.all` | Khôi phục phiên bản mọi bài viết |
| Bài viết | `article.purge.own` | Xóa vĩnh viễn bài viết của mình |
| Bài viết | `article.purge.all` | Xóa vĩnh viễn mọi bài viết |
| Bài viết | `article.change_owner` | Chuyển quyền sở hữu bài viết |
| Duyệt bài | `review.submit.own` | Gửi hoặc rút duyệt bài viết của mình |
| Duyệt bài | `review.submit.all` | Gửi hoặc rút duyệt mọi bài viết |
| Duyệt bài | `review.queue.read` | Xem hàng đợi duyệt bài |
| Duyệt bài | `review.decide` | Duyệt hoặc từ chối bài viết |
| Media | `media.upload` | Tải media lên |
| Media | `media.read` | Xem và sử dụng media |
| Media | `media.update` | Sửa thông tin media |
| Media | `media.delete.own` | Xóa media của mình |
| Media | `media.delete.all` | Xóa mọi media |
| Cài đặt | `tenant_settings.view` | Xem cấu hình Helpcenter |
| Cài đặt | `tenant_settings.update` | Cập nhật cài đặt Helpcenter |
| Chatbot | `chatbot.settings.view` | Xem cấu hình chatbot |
| Chatbot | `chatbot.settings.update` | Cập nhật cấu hình chatbot |
| Chatbot | `chatbot.knowledge.manage` | Quản lý nguồn kiến thức chatbot |
| Chatbot | `chatbot.conversation.read` | Xem lịch sử hội thoại |
| Chatbot | `chatbot.conversation.delete` | Xóa lịch sử hội thoại |
| Chatbot | `chatbot.analytics.read` | Xem thống kê chatbot |

### Requirement: Liệt kê quyền nội dung
Danh mục MUST nhóm các quyền nội dung theo cấu trúc chức năng `category → section → article`. Quyền xóa mềm và khôi phục category, section MUST xuất hiện như các mục chọn riêng. Việc thực thi quyền theo spec `api-authorization`.

#### Scenario: Hiển thị các quyền xóa và khôi phục
- **WHEN** SUPERADMIN lấy danh mục quyền để dựng checkbox
- **THEN** danh sách có riêng `category.delete`, `category.restore`, `section.delete` và `section.restore` với tên, mô tả ngắn và nhóm hiển thị tương ứng

#### Scenario: Xem thùng rác
- **WHEN** cần cấp quyền xem danh sách mục đã xóa mềm
- **THEN** danh mục không có mã riêng; quyền khôi phục của loại nội dung đó bao gồm việc xem thùng rác

### Requirement: API đọc toàn bộ danh mục
Hệ thống MUST cung cấp `GET /api/v1/system-permissions` và MUST chỉ cho phép SUPERADMIN gọi (tài khoản đang hoạt động, session hợp lệ). API MUST trả toàn bộ bản ghi, không phân trang hay lọc, theo thứ tự nhóm và thứ tự hiển thị ổn định, trong hợp đồng response chung `{ success, data, message }`.

#### Scenario: SUPERADMIN lấy danh sách
- **WHEN** tài khoản SUPERADMIN đang hoạt động gọi GET với session hợp lệ
- **THEN** `data` là mảng 68 phần tử; mỗi phần tử có `code`, `name`, `description`, `groupCode`, `displayOrder` và kết quả được sắp xếp ổn định

#### Scenario: Danh sách không phụ thuộc quyền đang được cấp
- **WHEN** quyền trong bảng phân quyền vai trò hiện có thay đổi
- **THEN** GET vẫn trả đầy đủ 68 bản ghi của danh mục quyền gốc

#### Scenario: Không có session hợp lệ
- **WHEN** request GET thiếu session hợp lệ hoặc tài khoản không còn hoạt động
- **THEN** API trả 401 và không trả danh mục

#### Scenario: Vai trò không phải SUPERADMIN
- **WHEN** tài khoản đang hoạt động có role khác SUPERADMIN hoặc không có role gọi GET
- **THEN** API trả 403 và không trả danh mục

### Requirement: Cache danh mục ít thay đổi
Sau khi xác minh SUPERADMIN trên từng request, API MUST dùng Redis để cache danh sách quyền trong 24 giờ. Giá trị cache MUST là JSON dễ đọc có trường `permissions` chứa mảng quyền. Cache miss MUST đọc toàn bộ danh mục từ database và lưu kết quả; cache hit MUST trả cùng danh sách mà không đọc lại bảng quyền.

#### Scenario: Cache hit
- **WHEN** SUPERADMIN gọi GET và Redis có danh mục hợp lệ
- **THEN** API trả danh mục từ Redis mà không truy vấn `system_permissions`

#### Scenario: Cache miss
- **WHEN** SUPERADMIN gọi GET và Redis chưa có danh mục
- **THEN** API đọc `system_permissions`, trả kết quả và lưu vào Redis với TTL 24 giờ

### Requirement: Chỉ đọc danh mục
Hệ thống MUST chỉ cung cấp một endpoint GET cho danh mục quyền gốc. Đọc danh mục MUST NOT thay đổi quyền đã cấp cho vai trò, tenant hoặc session. Các mã trong danh mục được dùng để phân quyền API theo spec `api-authorization`.

#### Scenario: Không có thao tác ghi qua API
- **WHEN** client gửi POST, PATCH hoặc DELETE tới `/api/v1/system-permissions`
- **THEN** không có thao tác nào tạo, sửa hoặc xóa quyền gốc
