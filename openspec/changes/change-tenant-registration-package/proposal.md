# Đề xuất

## Vì sao

Tenant cần chuyển giữa gói miễn phí và gói chuyên nghiệp sau khi đăng ký. Việc đổi gói phải kiểm tra trạng thái và đồng bộ quyền để dữ liệu đăng ký và quyền sử dụng nhất quán.

## Thay đổi

- Cho phép nâng từ `HC_FREE` sang `HC_PRO` khi đăng ký `ACTIVE` và gói hiện tại là `HC_FREE`.
- Cho phép hạ từ `HC_PRO` sang `HC_FREE` khi đăng ký `ACTIVE` và gói hiện tại là `HC_PRO`; đăng ký `PENDING` tiếp tục dùng chức năng chỉnh sửa hiện có.
- Khi hạ gói, đếm user `ACTIVE` và `INACTIVE` của tenant (không tính `DELETED`). Nếu lớn hơn `max_users` của `HC_FREE`, vẫn hạ gói và đổi trạng thái tenant `ACTIVE` thành `EXCEEDED`; không xóa hay sửa user. Nâng lại Pro đưa `EXCEEDED` về `ACTIVE` khi số user không vượt giới hạn gói Pro.
- Thay quyền trong `tenant_permissions` bằng tập quyền của gói đích khi chuyển gói thành công; mọi thay đổi cùng thành công hoặc cùng thất bại.
- Giữ nguyên luồng kích hoạt và CRUD đăng ký hiện có. Không bổ sung thanh toán hoặc tính phí.
- Nâng Free → Pro bắt buộc body `{ started_at, ended_at }` hợp lệ và ghi thời hạn mới; modal FE yêu cầu chọn đủ hai ngày. Hạ Pro → Free giữ UI và API không body; BE đặt ngày bắt đầu hiện tại, ngày kết thúc null. Thời hạn, gói và quyền cập nhật nguyên tử.

## Năng lực

### Năng lực mới

- `tenant-registration-package-change`: Chuyển gói đăng ký giữa `HC_FREE` và `HC_PRO`, đồng bộ quyền tenant.

### Năng lực được sửa đổi

Không có đặc tả chính hiện hành. Change này phụ thuộc vào dữ liệu và luồng kích hoạt của `activate-tenant-registration`.

## Tác động

- Backend quản lý đăng ký tenant: API, xác thực, giao dịch và kiểm thử; dùng bảng đăng ký, gói và quyền hiện có.
- Database và module tenants: thêm giá trị `EXCEEDED` vào enum `tenant_status`, hỗ trợ trạng thái này khi lọc, trả dữ liệu và làm mới cache tenant.
