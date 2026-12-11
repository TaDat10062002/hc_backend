# Proposal

## Why

Gói HC_PRO hết hạn (`ended_at` đã qua) hiện vẫn giữ nguyên quyền Pro cho đến khi admin hạ gói thủ công. Ngoài ra, giao diện đang lưu thời hạn gói ở mốc 00:00 chứ không phải thời điểm thực tế, nên chưa thể xác định chính xác lúc gói hết hạn.

## What Changes

- Khi kích hoạt gói Pro hoặc nâng lên Pro, admin vẫn chỉ chọn ngày; hệ thống gắn giờ, phút, giây tại lúc bấm xác nhận vào cả thời điểm bắt đầu và kết thúc.
- Form yêu cầu ngày kết thúc phải sau ngày bắt đầu (hiện cho phép trùng ngày).
- Hệ thống tự động hạ đăng ký HC_PRO đã hết hạn về HC_FREE bằng tác vụ nền chạy qua hàng đợi, quét mỗi 60 giây, tối đa 100 đăng ký mỗi lượt, không quét toàn bảng.
- Hạ gói lỗi được thử tối đa 3 lần; vẫn lỗi thì đánh dấu và chờ xử lý thủ công.
- Việc hạ gói tự động cho kết quả giống hạ gói thủ công. API hạ gói thủ công không đổi.
- Dữ liệu cũ đang lưu mốc 00:00 được giữ nguyên.

## Capabilities

### New Capabilities

- `registration-period`: cách xác định thời điểm bắt đầu và kết thúc của thời hạn gói Pro.
- `expired-package-downgrade`: tự động hạ gói Pro đã hết hạn về gói Free.

### Modified Capabilities

Không có (dự án chưa có spec chính trong `openspec/specs/`).

## Impact

- Frontend (`../frontend/src/features/tenant-registrations/components/`): `activate-registration-dialog.tsx`, `change-package-dialog.tsx`.
- Backend (`src/modules/platform/tenant-registrations/`): module, service, repository, thêm processor chạy nền.
- Dùng `QueueModule` (BullMQ) và Redis đã có; không thêm dependency, không đổi API.
- Database: thêm cột `downgrade_failed_at` (cho phép null) và một index trên `tenant_registrations` (cần chạy migration).
- Lần chạy đầu sau khi triển khai sẽ hạ toàn bộ gói Pro đã quá hạn; tenant vượt giới hạn user của gói Free sẽ chuyển sang `EXCEEDED`.
