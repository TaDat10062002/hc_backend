# Thiết kế

## Bối cảnh

Xem `proposal.md` về mục đích và `specs/tenant-management/spec.md` về hợp đồng. Backend dùng NestJS, Prisma và PostgreSQL. Bảng `tenants` đã có `name`, `slug` duy nhất, `status` (`ACTIVE`, `INACTIVE`, `DELETED`), `package_id` nullable, mốc thời gian và quan hệ user. Database có kiểm tra tên không trống, định dạng slug và RLS. Module packages đang có `authorize(userId)` kiểm tra session có user ID, user hiện tại `ACTIVE` và role `SUPERADMIN` từ database; dữ liệu role trong session không đủ để cấp quyền. Danh sách packages có phân trang và response chung để làm mẫu.

## Mục tiêu / Không thuộc phạm vi

**Mục tiêu:**

- Giữ API tenants đồng nhất với kiểu route, validation, response, Swagger và phân trang của packages.
- Dùng chung kiểm tra SUPERADMIN hiện có để việc quản trị tenant và gói không lệch quy tắc truy cập.
- Bảo đảm chuyển trạng thái khi có request đồng thời không làm tenant đã xóa bị cập nhật hoặc kích hoạt ngoài ý muốn.

**Không thuộc phạm vi:**

- Không đổi logic đăng nhập, quyền của tenant user, hoặc hành vi các API khác khi tenant đổi trạng thái.
- Không quản lý user, tính giới hạn gói, tự gán gói, hay xóa cứng tenant.
- Không thêm thư viện, cột, bảng hoặc migration cho phương án khôi phục về `INACTIVE`.

## Quyết định

1. **Tái sử dụng authorize.** Rút logic `PackagesService.authorize` thành provider dùng chung, truy vấn user hiện tại với `status` và `roles.code`, giữ mã lỗi 401 khi thiếu session/user không tồn tại/user không ACTIVE và 403 khi không phải SUPERADMIN. `PackagesService.authorize` ủy quyền cho provider mới và `TenantsService` gọi cùng provider. Không lấy role từ session vì role có thể đã thay đổi; không inject `PackagesService` trực tiếp vào tenants vì việc phân quyền không phải trách nhiệm của module packages. Giữ thông điệp lỗi phù hợp từng module nếu cần, không đổi hợp đồng HTTP packages.
2. **Dùng schema tenant hiện có.** `name` được trim; `slug` được trim, hạ chữ và kiểm tra khớp `^[a-z0-9]+(?:-[a-z0-9]+)*$`, phù hợp check constraint. `packageId` tùy chọn và nullable, chỉ cần gói tồn tại theo FK; yêu cầu hiện tại không đặt điều kiện trạng thái gói. Slug vẫn duy nhất toàn bảng, kể cả tenant `DELETED`, để khôi phục không gây xung đột. Không thêm `deleted_at` vì enum đã thể hiện xóa mềm và `updated_at` ghi thời điểm đổi trạng thái.
3. **Route và response.** Controller dùng `POST /tenants`, `GET /tenants`, `GET /tenants/:id`, `PUT /tenants/:id`, `PATCH /tenants/:id/status`, `DELETE /tenants/:id`, `POST /tenants/:id/restore`. PUT thay toàn bộ `name`, `slug`, `packageId`; thiếu `packageId` được hiểu là null. Chỉ route status đổi `ACTIVE`/`INACTIVE`; route restore đưa `DELETED` về `INACTIVE`. Dùng interceptor response chung, `ParseUUIDPipe`, DTO validation toàn cục và Swagger như packages.
4. **Truy vấn và cập nhật.** Repository dùng cùng `where` cho `findMany` và `count`; mặc định loại `DELETED`, `status=DELETED` truy vấn riêng trạng thái đó. Sắp xếp `created_at desc`, `id desc` để trang ổn định; giới hạn trang 100 và kiểm tra phép tính offset. Cập nhật nội dung, đổi trạng thái, xóa mềm, khôi phục dùng điều kiện trạng thái ngay trong thao tác ghi (`updateMany` hoặc transaction tương đương), sau đó đọc hàng trả về. Nếu không ghi được, đọc trạng thái để phân biệt 404 với 409. Mã lỗi unique slug thành 409; FK gói không tồn tại thành 400. `updated_at` được cập nhật cho mỗi thao tác ghi thành công.
5. **Cache.** Không thêm cache tenant ở giai đoạn này. Truy vấn trực tiếp cho phép danh sách và chi tiết phản ánh ngay thao tác CRUD; cache của packages không chứa dữ liệu tenant và không cần thay đổi.
6. **Email tenant.** Email bắt buộc khi tạo và PUT, được trim, hạ chữ, kiểm tra định dạng và duy nhất toàn bảng kể cả tenant `DELETED`. Response trả email. Migration đầu tiên thêm cột nullable và unique index để không tạo giá trị giả cho tenant cũ; sau khi nhận mapping email cho từng tenant cũ, migration tiếp theo cập nhật dữ liệu và chuyển cột thành `NOT NULL`. Không triển khai ứng dụng với Prisma schema yêu cầu email trước khi backfill và migration cuối hoàn tất.

## Rủi ro / Đánh đổi

- [Tenant `DELETED` vẫn có user và gói tham chiếu] → Giữ quan hệ theo yêu cầu xóa mềm; các API khác không tự thay đổi hành vi, và việc vô hiệu hóa truy cập theo trạng thái tenant cần một change riêng nếu được yêu cầu.
- [Đua giữa cập nhật và xóa/khôi phục] → Điều kiện trạng thái nằm trong lệnh ghi, kiểm thử các thao tác đồng thời hoặc tuần tự để bảo đảm không ghi vào tenant `DELETED`.
- [RLS của database có thể chặn CRUD] → Kiểm tra quyền và policy của môi trường triển khai trước khi bật API; không tự vô hiệu hóa RLS hoặc tạo policy mới trong change này.
- [Slug của tenant xóa mềm vẫn bị chiếm] → Giữ unique constraint hiện có để tránh xung đột khi khôi phục; trả 409 rõ ràng khi tạo hoặc cập nhật trùng.
- [Tenant cũ chưa có email] → Chờ mapping email thực tế, kiểm tra trùng sau chuẩn hóa và backfill trước khi đặt `NOT NULL`; không tự tạo địa chỉ email thay tenant.

## Kế hoạch triển khai

1. Trích xuất kiểm tra SUPERADMIN hiện có và xác nhận tests packages vẫn giữ hành vi.
2. Thêm module tenants, DTO, repository, service, controller và đăng ký `AppModule`.
3. Viết kiểm thử hợp đồng, phân trang, phân quyền, xóa mềm/khôi phục, trường hợp lỗi và cập nhật đồng thời; cập nhật tài liệu API.
4. Triển khai code sau khi kiểm tra quyền truy cập bảng `tenants` trên môi trường đích. Rollback bằng phiên bản ứng dụng trước; không có migration hoặc dữ liệu bị xóa cứng cần đảo ngược.
