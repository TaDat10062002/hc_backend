# Công việc

## 1. Schema và dữ liệu

- [x] 1.1 Thêm enum trạng thái, model `packages`, `package_permissions`, `tenants.package_id` nullable và migration có khóa, kiểm tra `max_users > 0`, xóa cascade liên kết, restrict quyền và restrict tenant; chạy Prisma validate.
- [x] 1.2 Áp dụng migration trên database thử nghiệm; xác minh tenant hiện hữu có package null, ràng buộc mã duy nhất, giới hạn dương, khóa ghép, FK tenant ngăn xóa và cascade không xóa quyền gốc.

## 2. API quản lý gói

- [x] 2.1 Thêm module, repository, DTO và kiểm tra session, tài khoản ACTIVE, role SUPERADMIN cho từng route; kiểm thử 401, 403 và tài khoản hợp lệ.
- [x] 2.2 Tạo POST có validation, chuẩn hóa mã, kiểm tra danh mục quyền và transaction; kiểm thử tạo thành công, trùng mã, quyền trùng/không tồn tại và rollback.
- [x] 2.3 Thêm GET danh sách và chi tiết; kiểm thử phân trang, kết hợp lọc trạng thái và tìm mã, thứ tự, response, ID không tồn tại và query không hợp lệ.
- [x] 2.4 Thêm PATCH status chỉ nhận status; kiểm thử ACTIVE/INACTIVE, ID không tồn tại, từ chối các trường khác và không có PATCH trực tiếp vào nội dung hoặc quyền.
- [x] 2.5 Thêm DELETE có điều kiện INACTIVE, không tenant tham chiếu và cascade; kiểm thử 404, 409 cho ACTIVE hoặc có tenant, xóa thành công, bảo toàn quyền và tình huống đổi trạng thái/gắn tenant đồng thời.
- [x] 2.6 Bổ sung Swagger và tài liệu SUPERADMIN tự chọn quyền, tạo FREE/PRO/ULTRA với giới hạn 5/15/25; kiểm tra ví dụ API đúng DTO và nêu rõ maxUsers chỉ là cấu hình.
- [x] 2.7 Thêm PUT cập nhật toàn bộ code, name, description, maxUsers và permissionCodes cho gói INACTIVE không có tenant tham chiếu; giữ status INACTIVE, thay thế quyền nguyên tử trong transaction có khóa hàng gói. Kiểm thử 200, 400, 401, 403, 404, 409, chuẩn hóa mã, xóa mô tả/quyền, rollback và request đồng thời đổi trạng thái hoặc gắn tenant.
- [x] 2.8 Bổ sung Swagger và README cho PUT; kiểm tra body và ví dụ response đúng hợp đồng, nêu rõ điều kiện cập nhật và route PATCH status riêng.

## 3. Kiểm tra tích hợp

- [x] 3.1 Chạy các kiểm thử liên quan và build backend; xác nhận API dùng response chung và không thay đổi API danh mục quyền.
- [x] 3.2 Chạy kiểm thử cập nhật gói, kiểm thử liên quan, lint, build và OpenSpec validate sau thay đổi; xác nhận response chung và API danh mục quyền không đổi.

## 4. Bổ sung mã lỗi nghiệp vụ BE, giữ nguyên logic core

Phạm vi phần bổ sung chỉ gồm mã lỗi, cách tạo exception tại các nhánh đang có, tài liệu và kiểm thử BE. Không sửa điều kiện/thứ tự kiểm tra, chuẩn hóa dữ liệu, phân quyền, truy vấn repository, transaction, khóa, rollback, cache, kết quả xóa đơn/xóa hàng loạt hoặc FE; không thêm dependency hay migration.

- [x] 4.1 Định nghĩa `PackageErrorCode` và helper tại `src/modules/platform/packages/errors/package-errors.ts` theo mẫu auth; dùng đủ 8 mã trong thiết kế và exception NestJS đúng HTTP status 400/404/409 hiện có.
- [x] 4.2 Bổ sung `code` vào các nhánh lỗi hiện có trong `packages.service.ts`, giữ nguyên HTTP status và từng message; ánh xạ các lỗi kiểm tra trực tiếp và Prisma hiện đang được bắt theo bảng trong thiết kế. Không thêm nhánh bắt lỗi, truy vấn, tách điều kiện nghiệp vụ hoặc cơ chế thử lại.
- [x] 4.3 Viết `src/modules/platform/packages/docs/ERROR_CODES.md` bằng tiếng Việt và bổ sung Swagger cho lỗi nghiệp vụ: code, HTTP status, ý nghĩa, thao tác liên quan và ví dụ `code` ở cấp cao nhất. Phân biệt validation `data.errors`; nêu FE sẽ ánh xạ thông báo theo `code` ở đợt sau.
- [x] 4.4 Bổ sung kiểm thử cho cả 8 mã qua bộ xử lý lỗi chung: xác nhận HTTP status, message và cấu trúc response; bao phủ kiểm tra trực tiếp và các ánh xạ Prisma hiện có (`P2002`, `P2003`, `P2025`, `P2034`), gồm lỗi FK khi xóa đơn/xóa hàng loạt.
- [x] 4.5 Kiểm chứng giữ nguyên validation DTO/UUID, lỗi 401/403, response thành công và xử lý lỗi hệ thống; xóa hàng loạt vẫn bỏ qua gói không đủ điều kiện và trả `count`, kể cả 0. Giữ các kiểm thử nghiệp vụ và kiểm tra diff để xác nhận không đổi logic core, repository, transaction, cache hoặc FE.
- [x] 4.6 Chạy các kiểm thử liên quan, lint, build BE và OpenSpec validate; chỉ đánh dấu hoàn thành các task bổ sung sau khi triển khai và kiểm chứng tương ứng.
