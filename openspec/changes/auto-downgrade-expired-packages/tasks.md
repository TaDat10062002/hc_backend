# Tasks

## 1. Frontend: lưu thời điểm chính xác

- [ ] 1.1 Trong `activate-registration-dialog.tsx`, gắn giờ hiện tại vào ngày bắt đầu và kết thúc, từ chối khi kết thúc không sau bắt đầu, sửa dòng chú thích 00:00; kiểm tra payload trên tab Network có đúng giờ bấm xác nhận
- [ ] 1.2 Làm tương tự trong `change-package-dialog.tsx`; kiểm tra payload khi nâng gói và lỗi khi chọn hai ngày trùng nhau
- [x] 1.3 Chạy `npm run build` trong `frontend` và xác nhận thành công

## 2. Backend: logic hạ gói hết hạn

- [x] 2.1 Thêm cột `downgrade_failed_at` và partial index `(package_id, ended_at) WHERE status = 'ACTIVE' AND downgrade_failed_at IS NULL` vào `schema.prisma` kèm migration; chạy `npm run prisma:validate` và xác nhận migration áp dụng thành công
- [x] 2.2 Thêm vào repository truy vấn tối đa 100 id đăng ký ACTIVE + HC_PRO chưa bị đánh dấu lỗi và có `ended_at` trước một mốc, sắp theo `ended_at` tăng dần; unit test kiểm tra điều kiện, thứ tự và giới hạn; `EXPLAIN` với `enable_seqscan = off` cho thấy truy vấn dùng index mới
- [x] 2.3 Cho `changePackage` nhận mốc hết hạn tùy chọn và trả `null` khi không còn thỏa điều kiện sau khi khóa dòng; unit test cho trường hợp hạ được, đã gia hạn, đã hạ thủ công, và test hạ gói thủ công cũ vẫn pass
- [x] 2.4 Thêm vào service hàm hạ gói hết hạn, chỉ xóa cache khi có thay đổi; unit test cho cả hai nhánh
- [x] 2.5 Thêm hàm đánh dấu `downgrade_failed_at` (chỉ khi đăng ký vẫn ACTIVE và còn quá hạn) và cho `changePackage` đặt cột này về null khi thành công; unit test cho cả hai

## 3. Backend: hàng đợi và job nền

- [x] 3.1 Trước khi viết processor, đếm số đăng ký HC_PRO đã quá hạn trong database và được người dùng đồng ý cho hạ (app đang chạy watch sẽ thực thi job ngay khi code được lưu)
- [x] 3.2 Khai báo queue trong `tenant-registrations.module.ts` và thêm processor trong `processors/`: đăng ký scheduler mỗi 60 giây, xử lý `scan` và `downgrade` theo design.md, ghi log job lỗi và đánh dấu đăng ký khi lần thử thứ 3 thất bại; unit test cho việc chỉ đánh dấu ở lần cuối, hai loại job và tùy chọn `jobId`, `removeOnComplete`, `removeOnFail`
- [x] 3.3 Override queue và processor trong `route-protection.spec.ts` và `test/app.e2e-spec.ts`; xác nhận các test này không kết nối tới queue thật
- [x] 3.4 Ghi vào README backend cách tác vụ tự động hạ gói hoạt động, cách xử lý đăng ký có `downgrade_failed_at`, và yêu cầu Redis `maxmemory-policy noeviction`; kiểm tra nội dung khớp với code

## 4. Kiểm tra tích hợp

- [ ] 4.1 Chạy `npm run build`, `npm run lint`, `npm test` trong `backend` và xác nhận thành công
- [x] 4.2 Với Redis thật, tạo một đăng ký thử có `ended_at` cách hiện tại vài phút; xác nhận nó được hạ về HC_FREE trong khoảng 1 phút sau khi hết hạn
