# Đề xuất

## Vì sao

Tenant cần chuyển giữa gói miễn phí và gói chuyên nghiệp sau khi đăng ký. Việc đổi gói phải kiểm tra trạng thái và đồng bộ quyền để dữ liệu đăng ký và quyền sử dụng nhất quán.

## Thay đổi

- Cho phép nâng từ `HC_FREE` sang `HC_PRO` khi đăng ký `ACTIVE` và gói hiện tại là `HC_FREE`.
- Cho phép hạ từ `HC_PRO` sang `HC_FREE` khi đăng ký `ACTIVE` và gói hiện tại là `HC_PRO`; đăng ký `PENDING` tiếp tục dùng chức năng chỉnh sửa hiện có.
- Chỉ cho phép hạ gói khi số user `ACTIVE` và `INACTIVE` của tenant không vượt `max_users` của gói `HC_FREE`; nếu vượt, báo lỗi yêu cầu xóa bớt user. Không tính user `DELETED`.
- Thay quyền trong `tenant_permissions` bằng tập quyền của gói đích khi chuyển gói thành công; mọi thay đổi cùng thành công hoặc cùng thất bại.
- Bổ sung API hủy đăng ký: đặt `status` thành `CANCELLED` và ghi `cancelled_at`, giữ nguyên gói, quyền, user và thời hạn.
- Giữ nguyên luồng kích hoạt và CRUD đăng ký hiện có. Không bổ sung thanh toán, tính phí hoặc thay đổi thời hạn.

## Năng lực

### Năng lực mới

- `tenant-registration-package-change`: Chuyển gói đăng ký giữa `HC_FREE` và `HC_PRO`, đồng bộ quyền tenant và hủy đăng ký.

### Năng lực được sửa đổi

Không có đặc tả chính hiện hành. Change này phụ thuộc vào dữ liệu và luồng kích hoạt của `activate-tenant-registration`.

## Tác động

- Backend quản lý đăng ký tenant: API, xác thực, giao dịch và kiểm thử; dùng bảng đăng ký, gói và quyền hiện có.
- Trang quản lý đăng ký: thao tác chuyển gói và phản hồi lỗi.
- Thêm migration cho `cancelled_at` nullable và trạng thái `CANCELLED` nếu schema chưa hỗ trợ; cần hoàn tất migration của change kích hoạt trước khi triển khai.
