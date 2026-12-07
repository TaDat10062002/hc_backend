# Đề xuất

## Vì sao

Tenant cần định nghĩa role cho nhân sự theo quyền của gói đã đăng ký, thay vì chỉ dùng danh mục role chung. SUPERADMIN cần quản lý RBAC của mọi tenant, còn ADMIN chỉ được xem và quản lý RBAC của tenant mình; quyền của role phải thích ứng khi nâng hoặc hạ gói.

## Thay đổi

- Thêm module Tenant RBAC với tám thao tác: đọc quyền snapshot, danh sách role theo cursor, tạo role, xóa cứng nhiều role, chi tiết role, cập nhật role, gán và gỡ role hàng loạt. SUPERADMIN dùng prefix `/api/v1/tenants/{tenant_id}` để chọn tenant; ADMIN dùng `/api/v1/tenant`, backend lấy tenant từ `user.tenant_id` của tài khoản hiện hành theo phiên đăng nhập, không nhận tenant do ADMIN truyền lên.
- Role mới thuộc một tenant, duy nhất theo `(tenant_id, code)`; danh sách mặc định 20 bản ghi. Không sửa/xóa role hệ thống và không gán/gỡ role cho user đang mang SUPERADMIN hoặc ADMIN qua module này.
- Bổ sung `role_permissions(role_id, code)`, giữ quan hệ một role trên mỗi user bằng `users.role_id`.
- Chặn xóa nếu có bất kỳ user nào tham chiếu role, không lọc status, kể cả status bổ sung sau này. Xóa nhiều role là nguyên tử; role được xóa sẽ mất các dòng quyền liên kết.
- Tạo/sửa role chỉ nhận quyền thuộc `tenant_permissions` hiện hành. Quyền hiệu lực của role tenant là `role_permissions ∩ tenant_permissions`: hạ gói không xóa cấu hình role; nâng lại chỉ khôi phục quyền đã cấu hình, không tự thêm quyền của gói.
- Tích hợp quyền hiệu lực vào identity và `/auth/me`, giữ kiểu `permissions` là bản đồ mã quyền sang boolean; danh tính được cache tối đa 60 giây nên sau khi hạ gói quyền cũ còn có thể được trả trong thời gian đó; không yêu cầu đăng nhập lại.
- Giữ role chung SUPERADMIN/ADMIN/EDITOR, UUID và user liên kết; cập nhật truy vấn role chung để luôn giới hạn `tenant_id IS NULL`. Không đổi hợp đồng tạo user ADMIN/EDITOR hoặc mở lại PATCH thông tin user đã bị loại bỏ.

## Khả năng

### Khả năng mới

- `tenant-rbac`: Quyền truy cập theo người quản trị, danh mục quyền tenant, vòng đời role, cursor và gán/gỡ role nguyên tử.
- `tenant-effective-permissions`: Tính quyền hiệu lực từ cấu hình role và snapshot tenant, phản ánh nâng/hạ gói và thay đổi role trong identity hiện hành.

### Khả năng được sửa

Không có spec chính trong `openspec/specs` ở thời điểm lập đề xuất. Hai khả năng mới tích hợp với auth, quản lý user và đổi gói; không sửa artifact của các change đang tồn tại.

## Ảnh hưởng

- Database: mở rộng `roles`, thay unique code toàn bảng bằng unique có phạm vi, thêm bảng `role_permissions` và chỉ mục cursor; giữ FK `users.role_id` với `ON DELETE RESTRICT`.
- Backend: thêm `src/modules/platform/tenant-rbac/`, hai nhóm route dùng chung service/repository và phân quyền, DTO/Swagger, đăng ký module trong AppModule; cập nhật các truy vấn role chung trong users, kích hoạt đăng ký và script tạo SUPERADMIN. Route có tenant_id chỉ dành cho SUPERADMIN; ADMIN bị từ chối ngay cả khi truyền ID tenant của chính mình.
- Auth: tính quyền từ database hiện hành cho user có tenant; giữ session cookie, hợp đồng đăng nhập và chính sách trạng thái hiện tại. Đây là bổ sung hành vi `permissions` cho role tenant; không triển khai guard mới trên toàn bộ API nghiệp vụ cũ.
- Đổi gói: phối hợp khóa đăng ký với create/update role để không ghi quyền theo snapshot cũ; giữ nguyên hạn mức, thời hạn và transaction đổi gói. Change hạ Pro tự động hiện chưa triển khai và chỉ là điểm tích hợp tương lai.
- Chỉ backend và tài liệu; không frontend, không thêm dependency, không quản lý role hệ thống, không nhiều role/user, không tự chuyển đổi EDITOR cũ và không triển khai worker hạ gói trong change này.
