# Thiết kế

## Bối cảnh

Xem `proposal.md` về mục đích và `specs/tenant-registration-management/spec.md` về hợp đồng. Backend dùng NestJS, Prisma và PostgreSQL. `tenants.package_id` hiện là liên kết gói trực tiếp; module tenant cho phép SUPERADMIN đặt trường này khi tạo/cập nhật. Module gói kiểm tra `tenants.package_id` trước khi sửa hoặc xóa gói. Hai tenant hiện có trong database được người dùng xác nhận đều có `package_id = null`.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Đưa quan hệ tenant–gói về một bảng đăng ký duy nhất; bảo đảm mỗi tenant chỉ có một đăng ký qua ràng buộc cơ sở dữ liệu; trả email tenant và dữ liệu gói đầy đủ; áp dụng điều kiện `PENDING` ngay trong thao tác ghi.

**Ngoài phạm vi:** Chuyển sang `ACTIVE`, kiểm tra giới hạn người dùng, API public và thanh toán. Việc bỏ `packageId` khỏi API tenant là thay đổi cần thiết cho nguồn dữ liệu duy nhất; các chức năng tenant khác giữ nguyên.

## Quyết định

1. **Nguồn dữ liệu duy nhất và ràng buộc.** Thêm enum `tenant_registration_status` gồm `PENDING`, `ACTIVE` và model `tenant_registrations` với `id UUID`, `tenant_id UUID NOT NULL UNIQUE`, `package_id UUID NOT NULL`, `status` mặc định `PENDING`, `created_at`, `updated_at` kiểu timestamptz. Hai khóa ngoại tới tenant và gói dùng `ON DELETE RESTRICT`. Bỏ FK và cột `tenants.package_id`. Unique `tenant_id` áp dụng cho mọi trạng thái, nên request đồng thời vẫn chỉ tạo được một bản ghi. `ACTIVE` được khai báo cho giai đoạn sau, change này không có thao tác ghi trạng thái đó.
2. **API tenant và ý nghĩa PENDING.** Bỏ `packageId` khỏi DTO tạo/cập nhật, mapper response và Swagger của module tenants; global validation từ chối body cũ có trường này. Không suy ra `packageId` từ đăng ký rồi trả lại ở API tenant, vì nơi đọc quan hệ gói chính thức là API đăng ký. Xóa mềm/khôi phục tenant giữ quan hệ qua khóa ngoại. Gói trong đăng ký cần tồn tại; không thêm quy tắc trạng thái gói mới vì API tenant cũ cũng không áp quy tắc đó. `PENDING` ghi nhận gói đã chọn trong đăng ký, chưa phải bước kích hoạt dịch vụ.
3. **API và điều kiện ghi.** Tạo `tenant-registrations` controller/service/repository/DTO theo cấu trúc module hiện có. Dùng `SuperadminAuthService` trên mọi route, `ParseUUIDPipe`, global validation, response interceptor và Swagger. `PUT` chỉ nhận `packageId`; `UPDATE ... WHERE id = ? AND status = PENDING` và `DELETE ... WHERE id = ? AND status = PENDING` thực hiện điều kiện ở DB để không ghi/xóa sau khi trạng thái thay đổi đồng thời. Nếu không ảnh hưởng bản ghi nào, truy vấn ID để phân biệt `404` và `409`. Khóa ngoại không hợp lệ trả `400`; unique tenant trả `409`.
4. **Trả dữ liệu liên quan trực tiếp.** Repository `include` hoặc `select` quan hệ tenant và gói cho tạo, danh sách, chi tiết và cập nhật; map `tenant.email` thành `tenantEmail` và gói thành `package: { id, code, name, description, maxUsers }`, bên cạnh `packageId`. Email tenant và dữ liệu gói phản ánh bản ghi hiện tại, không chụp bản sao lúc đăng ký. Danh sách phân trang theo convention tenant/package; trước mắt không cần cache để tránh email cũ khi tenant thay đổi.
5. **Bảo vệ gói đang được đăng ký.** Trong luồng sửa gói `INACTIVE`, thay truy vấn `tenants.package_id` bằng truy vấn `tenant_registrations.package_id` sau khi khóa hàng gói; FK đến gói bảo đảm đăng ký đồng thời chờ khóa. Luồng xóa gói kiểm tra quan hệ đăng ký và FK `RESTRICT` làm lớp bảo vệ cuối; giữ lỗi `409` với thông điệp phù hợp. Đổi trạng thái gói tiếp tục theo hành vi hiện có.

## Rủi ro / Đánh đổi

- [API tenant cũ có `packageId` không còn tương thích] → Gỡ trường khỏi DTO, response, Swagger và cập nhật test; client phải gọi API đăng ký để chọn hoặc xem gói.
- [Bản ghi `ACTIVE` không thể xóa hoặc tạo đăng ký mới cho tenant trong phiên bản này] → Đây là hệ quả của quy tắc một đăng ký mỗi tenant và chưa có luồng kích hoạt; khi cần gia hạn/đổi gói sau kích hoạt sẽ thiết kế vòng đời riêng.
- [Sửa/xóa gói có đăng ký sẽ phát sinh xung đột cho API gói] → Kiểm tra bảng đăng ký và trả `409`; FK ngăn xóa khi có request đồng thời.

## Kế hoạch migration

Thêm enum và bảng mới, rồi bỏ FK/cột `tenants.package_id` trong cùng migration. Trước khi bỏ cột, migration kiểm tra không có giá trị khác null; nếu có thì dừng để tránh mất dữ liệu và phải quyết định phương án chuyển dữ liệu. Theo dữ liệu người dùng xác nhận hiện nay, không cần backfill. Triển khai schema, Prisma client và cập nhật API tenant/package cùng module mới. Rollback cần khôi phục cột và chuyển ngược dữ liệu đăng ký nếu đã phát sinh; không xóa bảng đăng ký khi chưa xử lý dữ liệu của nó.
