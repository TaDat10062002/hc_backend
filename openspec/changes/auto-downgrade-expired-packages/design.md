# Design

## Context

Xem proposal.md - Why.

- `TenantRegistrationsRepository.changePackage(id, 'HC_FREE')` đã làm toàn bộ việc hạ gói trong một transaction có khóa dòng; service xóa cache đăng ký, tenant và user sau đó.
- `QueueModule` (`src/infrastructure/queue/`) đã cấu hình BullMQ với mặc định 3 lần thử, backoff tăng dần, giữ lại job lỗi.
- API và cột `timestamptz` đã nhận thời điểm đầy đủ; mốc 00:00 chỉ do hai dialog ở frontend ghép vào.
- `route-protection.spec.ts` và `test/app.e2e-spec.ts` khởi động cả `AppModule`.

## Goals / Non-Goals

**Goals:**

- Dùng lại logic hạ gói hiện có, không chép lại.
- An toàn khi chạy nhiều instance hoặc chạy lại job.

**Non-Goals:**

- Tự động hạ các gói khác HC_PRO.
- Thông báo email trước hoặc sau khi hết hạn.
- Sửa dữ liệu cũ, đổi API, sửa hay xóa cột hiện có (chỉ thêm một cột và một index), thêm giao diện quản lý queue.

## Decisions

### 1. Quét định kỳ thay vì hẹn giờ cho từng đăng ký

Một job scheduler của BullMQ (id cố định, mỗi 60 giây) tạo job `scan`. Job này lấy tối đa 100 đăng ký quá hạn, sắp theo `ended_at` tăng dần, và thêm mỗi đăng ký một job `downgrade` vào cùng queue. Phần còn lại được xử lý ở các lượt sau.

Phương án khác: delayed job tại đúng `ended_at`. Không chọn vì phải thêm/xóa job ở mọi API đổi thời hạn, cần backfill dữ liệu cũ, và mất lịch nếu Redis mất dữ liệu.

### 2. Một queue, một processor trong module `tenant-registrations`

Queue được khai báo bằng `BullModule.registerQueue` trong module này; processor đặt ở `processors/`, đăng ký scheduler khi module khởi động và chỉ gọi service. Query nằm trong repository.

### 3. Kiểm tra lại điều kiện bên trong transaction

`changePackage` nhận thêm tham số tùy chọn là mốc hết hạn. Khi có tham số này, sau khi khóa dòng, nếu đăng ký không còn ACTIVE + HC_PRO + `ended_at` trước mốc thì trả về `null` thay vì ném lỗi. Khi không có tham số (API thủ công), hành vi giữ nguyên.

Phương án khác: kiểm tra ở service trước khi gọi. Không chọn vì vẫn còn khoảng hở giữa lúc kiểm tra và lúc khóa dòng.

### 4. Chống trùng bằng `jobId`, không giữ job đã xong

Job `downgrade` dùng `jobId` theo id đăng ký (không chứa dấu `:`), với `removeOnComplete: true` và `removeOnFail: true`. Nếu giữ job lỗi như mặc định của `QueueModule`, `jobId` cũ sẽ chặn lượt quét sau thêm lại. Lỗi được ghi log khi job thất bại. Việc không lấy lại đăng ký đã lỗi do quyết định 7 đảm nhận.

### 5. Frontend gắn giờ hiện tại vào ngày đã chọn

Hai dialog lấy giờ hiện tại một lần khi bấm xác nhận và gắn vào cả hai ngày. So sánh hai mốc đổi thành bắt buộc kết thúc lớn hơn bắt đầu. Payload và API không đổi dạng. Backend vẫn chấp nhận hai mốc bằng nhau như hiện tại.

### 6. Partial index để không quét toàn bảng

Thêm index `(package_id, ended_at) WHERE status = 'ACTIVE' AND downgrade_failed_at IS NULL` trên `tenant_registrations`, khai báo trong `schema.prisma` kèm migration. Job lấy id của gói HC_PRO trước, rồi lọc theo `package_id`, `status`, `downgrade_failed_at IS NULL` và `ended_at` để truy vấn đi qua index và dừng sau 100 dòng.

Phương án khác: chỉ dùng `LIMIT 100` không có index. Không chọn vì database vẫn phải đọc toàn bảng để lọc và sắp xếp.

### 7. Thử 3 lần rồi đánh dấu bằng cột `downgrade_failed_at`

Job `downgrade` thử tối đa 3 lần (mặc định của `QueueModule`). Khi lần cuối thất bại, processor gọi service ghi `downgrade_failed_at`, chỉ khi đăng ký vẫn ACTIVE và còn quá hạn. Truy vấn quét bỏ qua đăng ký đã đánh dấu. `changePackage` thành công (thủ công hoặc tự động) đặt cột về null. Cột này không trả ra API.

Xử lý thủ công: sửa nguyên nhân lỗi rồi hạ gói bằng API hiện có; hoặc đặt `downgrade_failed_at` về null để job thử lại.

Phương án khác: giữ job lỗi trong Redis và loại các id đó khỏi truy vấn. Không chọn vì trạng thái mất khi Redis mất dữ liệu và khó tra cứu.

## Risks / Trade-offs

- [Lần chạy đầu hạ hàng loạt, nhiều tenant thành `EXCEEDED`] → Trước khi triển khai, đếm số đăng ký HC_PRO đã quá hạn và xác nhận.
- [Dữ liệu cũ lưu 00:00 hết hạn ngay đầu ngày kết thúc] → Chấp nhận, đã thống nhất giữ nguyên.
- [DB commit xong nhưng xóa cache lỗi; lần thử lại sẽ bỏ qua nên cache cũ còn tối đa 1 giờ] → Chấp nhận, hiếm gặp và tự hết theo TTL.
- [Ba lần thử chỉ cách nhau vài giây, sự cố ngắn cũng khiến đăng ký bị đánh dấu] → Chấp nhận; tìm các dòng có `downgrade_failed_at` để xử lý thủ công.
- [Database lỗi nên không ghi được dấu] → Đăng ký vẫn được lấy ở lượt quét sau, không bị bỏ sót.
- [Processor khiến test khởi động `AppModule` cần Redis thật] → Override queue và processor trong các test đó.
- [Redis xóa key khi đầy bộ nhớ làm mất job] → Đặt `maxmemory-policy noeviction`; lượt quét sau cũng tự tạo lại job.

## Migration Plan

1. Triển khai frontend trước để bản ghi mới có thời điểm chính xác.
2. Chạy migration thêm cột và index (`npm run prisma:migrate:deploy`), rồi triển khai backend.
3. Rollback: triển khai lại bản backend cũ và xóa job scheduler trong Redis. Cột và index có thể giữ lại. Các gói đã hạ không tự khôi phục, admin nâng lại thủ công.
