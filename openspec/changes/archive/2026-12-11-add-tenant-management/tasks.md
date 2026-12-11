# Công việc

## 1. Tái sử dụng phân quyền SUPERADMIN

- [x] 1.1 Trích xuất logic `PackagesService.authorize` thành provider dùng chung và cho packages ủy quyền qua provider; kiểm tra các test phân quyền packages hiện có vẫn qua và mã HTTP 401/403 không đổi.
- [x] 1.2 Bổ sung test cho provider với session thiếu user ID, user không tồn tại/không ACTIVE, role null/khác `SUPERADMIN`, role `SUPERADMIN` và role trong session đã cũ; kiểm tra mọi trường hợp có kết quả 401, 403 hoặc cho phép tương ứng.

## 2. CRUD và danh sách tenant

- [x] 2.1 Thêm `TenantsModule`, repository, service, controller, DTO và đăng ký `AppModule`; kiểm tra ứng dụng khởi động và các route `/api/v1/tenants` được đăng ký.
- [x] 2.2 Triển khai tạo, xem chi tiết và PUT thay thông tin `name`, `slug`, `packageId` trên tenant chưa xóa; kiểm tra test cho dữ liệu hợp lệ, slug trùng kể cả tenant `DELETED`, gói không tồn tại, ID không tồn tại, body sai và PUT không đổi trạng thái.
- [x] 2.3 Triển khai danh sách với `page`, `limit`, `status`, `search`, thứ tự ổn định và metadata phân trang; kiểm tra test cho lọc kết hợp, mặc định ẩn `DELETED`, xem `DELETED`, trang rỗng và tham số không hợp lệ.
- [x] 2.4 Ghi tài liệu Swagger và README cho POST/GET/PUT cùng schema response; kiểm tra ví dụ request/response khớp DTO và các test route tương ứng.

## 3. Trạng thái, xóa mềm và khôi phục

- [x] 3.1 Triển khai PATCH đổi `ACTIVE`/`INACTIVE` bằng lệnh ghi có điều kiện; kiểm tra test rằng tenant `DELETED` trả 409, trạng thái hoặc trường ngoài hợp đồng trả 400, và `updatedAt` thay đổi khi thành công.
- [x] 3.2 Triển khai DELETE chỉ chuyển sang `DELETED` và POST restore chỉ chuyển về `INACTIVE`; kiểm tra test cho 200, 404, 409, gọi lặp, giữ hàng tenant cùng quan hệ user/gói và không xuất hiện trong danh sách mặc định khi đã xóa.
- [x] 3.3 Kiểm tra thao tác PUT/PATCH/DELETE/restore khi có request cạnh tranh bằng test repository hoặc tích hợp phù hợp; xác nhận điều kiện trạng thái được kiểm tra trong lệnh ghi và không sửa tenant `DELETED` ngoài thao tác restore.
- [x] 3.4 Bổ sung Swagger và README cho PATCH/DELETE/restore, trạng thái sau khôi phục và mã lỗi; kiểm tra tài liệu khớp test route.

## 4. Kiểm tra tích hợp

- [x] 4.1 Chạy test module tenants, test packages bị ảnh hưởng, typecheck/build và `openspec validate add-tenant-management --strict`; xác nhận tất cả qua hoặc ghi rõ lỗi môi trường cần xử lý trước khi áp dụng.

## 5. Email tenant

- [x] 5.1 Thêm email bắt buộc, duy nhất vào Prisma schema, DTO tạo/PUT, repository, response, Swagger và README; kiểm tra validation, chuẩn hóa, lỗi trùng, test module tenants, build và lint.
- [x] 5.2 Nhận mapping email cho tenant hiện có, backfill có kiểm tra duy nhất sau chuẩn hóa, thêm migration đặt email `NOT NULL` và xác nhận migration trên database phù hợp trước khi triển khai ứng dụng.
