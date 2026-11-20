# Đề xuất

## Vì sao

Đăng ký `HC_PRO` hiện lưu thời hạn nhưng chưa tự chuyển về `HC_FREE` khi hết hạn. Cần xử lý nền bằng BullMQ và Redis để gói cùng bản sao quyền tenant được cập nhật nhất quán, có thể thử lại và phục hồi sau gián đoạn.

## Thay đổi

- Bổ sung lịch BullMQ quét mỗi phút các đăng ký `ACTIVE`, gói `HC_PRO`, có `ended_at < now`; đọc theo lô và tạo job hạ gói cho từng đăng ký.
- Worker đọc lại dữ liệu sau khi khóa hàng; chuyển Free và thay toàn bộ `tenant_permissions` trong một transaction PostgreSQL.
- **Quyết định đã xác nhận:** hết hạn vẫn hạ Free dù số user vượt `max_users`; giữ nguyên toàn bộ tài khoản, trạng thái và role. Chưa bổ sung chặn thêm user hay xử lý user vượt hạn mức.
- Hạ tự động dùng luồng nội bộ riêng; API hạ thủ công tiếp tục kiểm tra hạn mức và xác thực SUPERADMIN như hiện tại.
- Thêm retry, chống tác động lặp, log kết quả và cách chạy lại job lỗi; quét lại database giúp tìm các đăng ký chưa xử lý sau gián đoạn.
- Sau bước database, xóa cache identity của user thuộc tenant; lỗi xóa cache phải có thể thử lại mà không đổi gói lần nữa.
- Tài liệu thiết kế mô tả riêng từng luồng: khởi động, kích hoạt/nâng gói, quét, enqueue, hạ gói, cache, chạy trùng, thay đổi thời hạn, lỗi và phục hồi.

## Năng lực

### Năng lực mới

- `tenant-registration-expiration`: Điều phối và thực hiện việc hạ đăng ký Pro hết hạn, đồng bộ quyền tenant và phục hồi job.

### Năng lực được sửa đổi

Không có đặc tả chính trong `openspec/specs/`. Change liên quan `change-tenant-registration-package` đang mô tả hạ thủ công; điều kiện hạn mức của API đó không thay đổi.

## Tác động

- Backend NestJS: module hàng đợi, scheduler, worker, repository đăng ký, xóa cache identity và lệnh chạy worker riêng.
- Dependency mới được đề xuất: `bullmq`; dùng trực tiếp thư viện trong NestJS, không thêm đồng thời một thư viện scheduler khác. Redis hiện có vẫn phục vụ session/cache; BullMQ dùng kết nối riêng do thư viện quản lý.
- PostgreSQL tiếp tục là nguồn dữ liệu chính; không thêm trạng thái đăng ký, bảng lịch sử hay bảng outbox trong phạm vi này.
- Không đổi hợp đồng API/FE, không tạo API gia hạn, không thanh toán, email hoặc dashboard queue.
- Phạm vi quyền ở đây là đồng bộ `tenant_permissions` và xóa cache. `AuthRepository` hiện trả `permissions: {}`; việc xây dựng chính sách role và thực thi quyền trên API là công việc riêng, không được coi là đã giải quyết bởi change này.
