# Công việc

## 1. Quản lý đăng ký: Lưu dữ liệu đăng ký

- [x] 1.1 Thêm enum, model Prisma và migration cho `tenant_registrations`, khóa ngoại tenant/gói, mặc định `PENDING` và unique `tenant_id`; bỏ FK/cột `tenants.package_id` sau kiểm tra dữ liệu khác null; xác minh Prisma validate và migration có đủ ràng buộc, dừng khi cột cũ có dữ liệu.
- [x] 1.2 Sinh lại Prisma client và thêm kiểm thử repository cho tạo trùng cùng tenant, gồm hai request đồng thời; xác minh một bản ghi được tạo và request còn lại nhận lỗi unique có thể ánh xạ sang `409`.

## 2. Quản lý đăng ký: Chuyển API tenant sang nguồn dữ liệu mới

- [x] 2.1 Gỡ `packageId` khỏi DTO tạo/cập nhật, repository, mapper response và Swagger của module tenants; xác minh test tạo/PUT/GET/list không còn trường này, body cũ có `packageId` trả `400`, và các trường tenant khác giữ hành vi hiện có.
- [x] 2.2 Cập nhật kiểm thử xóa mềm/khôi phục tenant để xác minh đăng ký liên quan còn nguyên; kiểm tra Swagger tenant không còn mô tả `packageId`.

## 3. Quản lý đăng ký: API quản lý đăng ký

- [x] 3.1 Thêm module, DTO, controller, service và repository cho tạo đăng ký với `tenantId`, `packageId`; dùng kiểm tra SUPERADMIN hiện có và ánh xạ lỗi `400`/`409`; xác minh test API cho `201`, `400`, `401`, `403`, `409` và bản ghi mới là `PENDING`.
- [x] 3.2 Thêm danh sách phân trang, lọc `tenantId`/`status` và xem chi tiết với email tenant cùng thông tin gói; xác minh test `200`, `400`, `404`, thứ tự, pagination, `tenantEmail` thay đổi theo tenant và đủ `id`, `code`, `name`, `description`, `maxUsers` của gói.
- [x] 3.3 Thêm API đổi `packageId` chỉ khi `PENDING` với điều kiện ghi tại DB; xác minh test trả thông tin gói mới, giữ tenant/trạng thái, trả `400`/`404`/`409` đúng trường hợp và không ghi sau khi trạng thái đổi đồng thời.
- [x] 3.4 Thêm API xóa cứng chỉ khi `PENDING` với điều kiện xóa tại DB; xác minh test `200`/`404`/`409`, tenant và gói còn nguyên, và có thể tạo đăng ký mới sau khi xóa.
- [x] 3.5 Bổ sung Swagger cho toàn bộ API đăng ký và response mẫu; xác minh tài liệu thể hiện `tenantEmail`, dữ liệu gói, các lỗi, và không có route chuyển `ACTIVE` hoặc đăng ký public.

## 4. Quản lý đăng ký: Bảo vệ gói có đăng ký

- [x] 4.1 Thay kiểm tra `tenants.package_id` bằng quan hệ đăng ký trong luồng sửa gói `INACTIVE`; xác minh test gói có đăng ký `PENDING`/`ACTIVE` trả `409`, gói không có đăng ký vẫn sửa được và request đồng thời không phá điều kiện.
- [x] 4.2 Cập nhật điều kiện xóa và thông điệp lỗi của API gói theo quan hệ đăng ký; xác minh test `409` giữ nguyên gói/đăng ký, còn gói `INACTIVE` không có đăng ký vẫn xóa được và Swagger phản ánh điều kiện mới.

## 5. Kích hoạt đăng ký: Lược đồ và migration

- [x] 5.1 Kiểm tra dữ liệu đăng ký `ACTIVE` hiện có trước migration; xác nhận không có hàng thiếu thời hạn hoặc ghi nhận dữ liệu cần xử lý trước khi áp dụng ràng buộc.
- [x] 5.2 Cập nhật Prisma schema và migration: hai cột thời gian nullable, `CHECK` cho PENDING/ACTIVE và thứ tự ngày, bảng `tenant_permissions` với khóa chính `(tenant_id, permission_code)` và FK tenant; kiểm tra bằng Prisma validate và chạy migration trên database thử nghiệm.
- [x] 5.3 Generate Prisma client; kiểm tra model mới và các truy vấn Prisma biên dịch được bằng lệnh build backend.

## 6. Kích hoạt đăng ký: Kích hoạt tại backend

- [x] 6.1 Thêm DTO và endpoint `POST /tenant-registrations/:id/active`, xác thực SUPERADMIN, validate UUID/ISO 8601 có múi giờ và thứ tự ngày; kiểm tra test API cho `400`, `401`, `403` và Swagger.
- [x] 6.2 Thêm giao dịch repository: khóa đăng ký, chỉ xử lý `PENDING`, lấy tenant/role `ADMIN`/quyền gói, tạo user với mật khẩu `123456789` băm Argon2, sao chép quyền và cập nhật đăng ký; kiểm tra test cho thành công, gói rỗng quyền, rollback, kích hoạt lặp và đồng thời.
- [x] 6.3 Ánh xạ lỗi `404`/`409`, trả `registration`, `admin`, `permissions` cùng `initialPassword` chỉ ở response thành công; kiểm tra test response không lộ `password_hash`, response lỗi không lộ mật khẩu và header `Cache-Control: no-store`.
- [x] 6.4 Bổ sung `startedAt`, `endedAt` nullable vào mapper và Swagger của API đọc đăng ký; kiểm tra test danh sách/chi tiết cho trạng thái `PENDING` và `ACTIVE`, không trả `initialPassword` qua API đọc.

## 7. Kích hoạt đăng ký: Trang quản lý đăng ký

- [x] 7.1 Cập nhật type và service của feature `tenant-registrations` cho thời hạn và response kích hoạt; kiểm tra TypeScript build frontend và request gửi đúng ID, `startedAt`, `endedAt`.
- [x] 7.2 Thêm nút Kích hoạt cho đăng ký `PENDING` và dialog chỉ chọn hai ngày, mặc định giờ phút `00:00` theo múi giờ thiết bị; kiểm tra form chặn thứ tự sai, hiển thị lỗi API, giữ dữ liệu nhập khi lỗi và không đổi thao tác CRUD hiện hữu.
- [x] 7.3 Sau thành công, làm mới danh sách và hiển thị dialog kết quả với đăng ký, quyền, tài khoản ADMIN và mật khẩu ban đầu; kiểm tra UI hiển thị đủ dữ liệu, xóa mật khẩu khỏi state khi đóng và không lưu vào storage/URL.

## 8. Chuyển gói: Điều kiện tiên quyết

- [x] 8.1 Hoàn tất và áp dụng migration của spec `tenant-registration-activation` trên database thử nghiệm; kiểm tra bảng quyền tenant và thời hạn đăng ký tồn tại.
- [x] 8.2 Kiểm tra dữ liệu gói có mã `HC_FREE` và `HC_PRO`; xác nhận API báo `404` khi gói đích thiếu thay vì tự tạo.

## 9. Chuyển gói: Backend chuyển gói

- [x] 9.1 Thêm hai endpoint nâng/hạ, validate UUID, xác thực SUPERADMIN và Swagger; kiểm tra các trường hợp `400`, `401`, `403`, `404`, `409` và response thành công.
- [x] 9.2 Thực hiện giao dịch khóa đăng ký, kiểm tra `ACTIVE` và mã gói nguồn, đổi gói và thay quyền trong `tenant_permissions` bằng tập gói đích; kiểm tra nâng, hạ, gói rỗng quyền, rollback và request đồng thời.
- [x] 9.4 Thay việc từ chối `409` khi hạ gói bằng đổi tenant `ACTIVE` thành `EXCEEDED` nếu số user `ACTIVE` và `INACTIVE` lớn hơn `HC_FREE.max_users`, trong cùng transaction có khóa tenant; bỏ mã lỗi và Swagger không còn dùng. Kiểm thử số lượng dưới, bằng, vượt giới hạn, tenant `INACTIVE`/`DELETED` và rollback.
- [x] 9.3 Kiểm tra hồi quy: thao tác chuyển giữ trạng thái và ADMIN; nâng gói lưu thời hạn đã chọn, hạ gói đặt ngày bắt đầu hiện tại và kết thúc null; kích hoạt và sửa đăng ký `PENDING` giữ nguyên hành vi; chạy test và build backend.

## 10. Chuyển gói: Trạng thái `EXCEEDED`

- [x] 10.1 Thêm migration và Prisma schema cho `tenant_status.EXCEEDED`, sinh lại client; kiểm tra migration trên database thử nghiệm.
- [x] 10.2 Cho phép lọc và trả `EXCEEDED` ở API tenant (DTO, Swagger), làm mới cache tenant sau khi chuyển gói; kiểm tra API không trả trạng thái cũ.
- [x] 10.3 Khi nâng gói, đưa `EXCEEDED` về `ACTIVE` nếu số user không vượt `HC_PRO.max_users`; kiểm thử cả hai trường hợp.
- [x] 10.4 Kiểm tra hồi quy: tenant `EXCEEDED` không thêm hay khôi phục được user, vẫn xóa được user và SUPERADMIN đổi được trạng thái (trừ `EXCEEDED` sang `ACTIVE`); kiểm tra cạnh tranh với thao tác user; chạy test và build backend.

## 11. Chuyển gói: Frontend

- [x] 11.1 Hiển thị và lọc trạng thái tenant `EXCEEDED`, bỏ mã lỗi giới hạn user khi hạ gói không còn dùng, không đổi logic API và state; chạy build frontend.

## 12. Tự động hạ gói hết hạn: Frontend: lưu thời điểm chính xác

- [x] 12.1 Trong `activate-registration-dialog.tsx`, gắn giờ hiện tại vào ngày bắt đầu và kết thúc, từ chối khi kết thúc không sau bắt đầu, sửa dòng chú thích 00:00; kiểm tra payload trên tab Network có đúng giờ bấm xác nhận
- [x] 12.2 Làm tương tự trong `change-package-dialog.tsx`; kiểm tra payload khi nâng gói và lỗi khi chọn hai ngày trùng nhau
- [x] 12.3 Chạy `npm run build` trong `frontend` và xác nhận thành công

## 13. Tự động hạ gói hết hạn: Backend: logic hạ gói hết hạn

- [x] 13.1 Thêm cột `downgrade_failed_at` và partial index `(package_id, ended_at) WHERE status = 'ACTIVE' AND downgrade_failed_at IS NULL` vào `schema.prisma` kèm migration; chạy `npm run prisma:validate` và xác nhận migration áp dụng thành công
- [x] 13.2 Thêm vào repository truy vấn tối đa 100 id đăng ký ACTIVE + HC_PRO chưa bị đánh dấu lỗi và có `ended_at` trước một mốc, sắp theo `ended_at` tăng dần; unit test kiểm tra điều kiện, thứ tự và giới hạn; `EXPLAIN` với `enable_seqscan = off` cho thấy truy vấn dùng index mới
- [x] 13.3 Cho `changePackage` nhận mốc hết hạn tùy chọn và trả `null` khi không còn thỏa điều kiện sau khi khóa dòng; unit test cho trường hợp hạ được, đã gia hạn, đã hạ thủ công, và test hạ gói thủ công cũ vẫn pass
- [x] 13.4 Thêm vào service hàm hạ gói hết hạn, chỉ xóa cache khi có thay đổi; unit test cho cả hai nhánh
- [x] 13.5 Thêm hàm đánh dấu `downgrade_failed_at` (chỉ khi đăng ký vẫn ACTIVE và còn quá hạn) và cho `changePackage` đặt cột này về null khi thành công; unit test cho cả hai

## 14. Tự động hạ gói hết hạn: Backend: hàng đợi và job nền

- [x] 14.1 Trước khi viết processor, đếm số đăng ký HC_PRO đã quá hạn trong database và được người dùng đồng ý cho hạ (app đang chạy watch sẽ thực thi job ngay khi code được lưu)
- [x] 14.2 Khai báo queue trong `tenant-registrations.module.ts` và thêm processor trong `processors/`: đăng ký scheduler mỗi 60 giây, xử lý `scan` và `downgrade` theo design.md, ghi log job lỗi và đánh dấu đăng ký khi lần thử thứ 3 thất bại; unit test cho việc chỉ đánh dấu ở lần cuối, hai loại job và tùy chọn `jobId`, `removeOnComplete`, `removeOnFail`
- [x] 14.3 Override queue và processor trong `route-protection.spec.ts` và `test/app.e2e-spec.ts`; xác nhận các test này không kết nối tới queue thật
- [x] 14.4 Ghi vào README backend cách tác vụ tự động hạ gói hoạt động, cách xử lý đăng ký có `downgrade_failed_at`, và yêu cầu Redis `maxmemory-policy noeviction`; kiểm tra nội dung khớp với code

## 15. Tự động hạ gói hết hạn: Kiểm tra tích hợp

- [x] 15.1 Chạy `npm run build`, `npm run lint`, `npm test` trong `backend` và xác nhận thành công
  Ghi chú: build và test qua; lint chạy không có `--type-aware` vì Windows Application Control chặn `tsgolint.exe`, nên phần lint theo kiểu chưa được kiểm tra.
- [x] 15.2 Với Redis thật, tạo một đăng ký thử có `ended_at` cách hiện tại vài phút; xác nhận nó được hạ về HC_FREE trong khoảng 1 phút sau khi hết hạn
