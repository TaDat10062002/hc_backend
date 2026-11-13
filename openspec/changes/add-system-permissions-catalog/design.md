# Thiết kế

## Bối cảnh

Xem `proposal.md` về mục đích. Dự án dùng PostgreSQL, Prisma và NestJS. Change này chỉ cần một bảng danh mục quyền mới và một API đọc. Response thành công dùng `{ success, data, message }`; API có tiền tố `/api/v1`.

## Mục tiêu / Ngoài mục tiêu

**Mục tiêu:** Seed cố định 36 quyền vào `system_permissions`; GET trả đủ dữ liệu để UI SUPERADMIN dựng checkbox.

**Ngoài mục tiêu:** Lưu gói, gán quyền vào gói/tenant/vai trò, chỉnh sửa danh mục qua API, tạo schema category/section/article, kiểm tra hoặc thực thi bất kỳ mã quyền nào trong danh mục, và thực thi xóa mềm hoặc khôi phục nội dung.

## Quyết định

1. **Một bảng `system_permissions`.** Dùng `code` làm khóa chính kiểu `varchar(100)`, cùng `name varchar(150)`, `description text`, `group_code varchar(40)`, `display_order integer`. Tất cả trường đều bắt buộc. Bảng không có khóa ngoại. Mã quyền là giá trị ổn định frontend dùng cho checkbox; không cần UUID riêng cho danh mục cố định này.
2. **Seed cố định 36 dòng bằng migration có danh sách tường minh.** Danh sách mã, tên, nhóm và mô tả lấy đúng từ đặc tả. Mỗi quyền có `display_order` duy nhất để kết quả ổn định. Migration chỉ tạo và điền dữ liệu cho `system_permissions`.
3. **Một route đọc `GET /api/v1/system-permissions` theo luồng controller → service → repository.** Controller nhận request; service kiểm tra vai trò, đọc/ghi Redis và ánh xạ response; repository truy vấn Prisma, sắp theo `display_order` rồi `code`. Trả mảng phẳng để checkbox dùng `code` làm giá trị. Dùng interceptor response hiện có. Không thêm phân trang, query filter hoặc endpoint ghi.
4. **Giới hạn riêng route GET.** Endpoint đọc user ID từ session, truy vấn trạng thái tài khoản và mã role hiện tại; chỉ tài khoản ACTIVE có role SUPERADMIN được xem. Thiếu session hoặc tài khoản không hoạt động trả 401, role khác trả 403. Không thêm guard authorization toàn cục và không kích hoạt bất kỳ quyền nào trong 36 mã được trả về.
5. **Chỉ liệt kê quyền.** Các mã `category.delete`, `category.restore`, `section.delete`, `section.restore` là những lựa chọn checkbox như các mã khác. Tên và mô tả chỉ giúp SUPERADMIN nhận biết quyền; change này không định nghĩa cách xóa, khôi phục hoặc tác động đến dữ liệu con. `category → section → article` chỉ là cấu trúc chức năng dùng để nhóm quyền trong danh mục.
6. **Cache danh mục trong Redis.** Sau khi kiểm tra session, trạng thái và role ở mỗi request, GET đọc key `system-permissions:catalog:v2`. Cache miss đọc bảng và lưu JSON dạng `{ "permissions": [...] }` có xuống dòng, thụt lề trong Redis 24 giờ; response API vẫn là mảng quyền. Vì danh mục chỉ đổi qua migration, cập nhật phiên bản key khi cần nhận thay đổi ngay; không cache kết quả kiểm tra vai trò.

## Rủi ro / Đánh đổi

- [Danh mục có thể bị hiểu là quyền đã được áp dụng] → Tài liệu API ghi rõ các bản ghi chỉ phục vụ hiển thị checkbox; việc áp dụng quyền thuộc change khác.
- [Tên quyền xóa/khôi phục có thể bị hiểu là chức năng đã hoạt động] → Tài liệu API ghi rõ đây mới là các lựa chọn checkbox, chưa có logic nghiệp vụ tương ứng.
- [Danh sách seed thiếu hoặc trùng] → Đối chiếu đủ 36 mã trong đặc tả, tính duy nhất của `code` và thứ tự trước khi triển khai.

## Kế hoạch migration

1. Thêm model Prisma và migration tạo duy nhất `system_permissions`, khởi tạo 36 bản ghi trong cùng migration; rà soát danh sách mã, tên, nhóm, mô tả và thứ tự.
2. Thử migration trên database kiểm thử; xác nhận bảng có đúng 36 dòng với mã và thứ tự dự kiến.
3. Triển khai migration cùng ứng dụng có route GET. Nếu cần rollback, gỡ route và model tương ứng rồi loại bỏ riêng `system_permissions` sau khi xác nhận chưa có phần khác phụ thuộc.
