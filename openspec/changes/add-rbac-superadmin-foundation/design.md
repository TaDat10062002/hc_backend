# Thiết kế

## Bối cảnh

`users.role` hiện là enum nullable, `users.tenant_id` nullable, email duy nhất toàn hệ thống; auth đọc role trực tiếp và xác minh mật khẩu bằng Argon2. Database được introspect có RLS và check constraint không được Prisma biểu diễn đầy đủ. Change `add-tenant-session-auth` còn một kiểm tra tích hợp chưa hoàn thành và từng ghi nhận migration role chưa được áp dụng vào database cấu hình. Xem động cơ trong proposal.md.

## Mục tiêu / Ngoài mục tiêu

**Mục tiêu:** Chuyển dữ liệu role không mất thông tin, bảo toàn response auth và cung cấp một thao tác vận hành khởi tạo tài khoản an toàn.

**Ngoài mục tiêu:** Xây dựng module superadmin, API quản trị, kiểm tra permission, tập quyền nghiệp vụ hoặc mô hình đa tenant cho một tài khoản.

## Quyết định

1. Dùng `roles` (`id`, `code` duy nhất, `name`, `description` nullable), `permissions` tương tự và `role_permissions` với khóa chính kép cùng khóa ngoại. `users.role_id` nullable tham chiếu role. Khởi tạo ba role theo enum hiện tại nhưng không khởi tạo permission nghiệp vụ. Giữ một role trên mỗi người dùng theo mô hình hiện tại; nhiều role trên một người dùng là thay đổi riêng. So với enum, bảng role cho phép quản lý danh mục và liên kết permission.
2. Chuyển enum bằng mã role: tạo đủ ba role, thêm `role_id`, ánh xạ từng giá trị đang có, kiểm tra số lượng và null, sau đó loại bỏ cột enum trong migration đã rà soát. Không dựa vào tenant. Repository auth đọc quan hệ role và ánh xạ về trường `role` dạng chuỗi hoặc null để giữ hợp đồng; không giữ hai nguồn dữ liệu role lâu dài vì dễ lệch.
3. Khởi tạo qua lệnh vận hành tường minh sau migration, nhận database đích, email, tên và mật khẩu từ cấu hình runtime; không đặt mật khẩu trong migration, mã nguồn, log hoặc tham số dòng lệnh. Băm bằng dependency Argon2 hiện có; tạo tài khoản ACTIVE, tenant null, liên kết role SUPERADMIN rõ ràng. Chạy lại với email trùng phải dừng không sửa người dùng; không tự nâng quyền một tài khoản có sẵn. Cơ chế cung cấp bí mật phải tránh lộ qua lịch sử shell và được mô tả trong tài liệu.
4. Toàn quyền là mục tiêu của superadmin khi có tầng kiểm tra quyền, không phải thuộc tính tự có từ schema. Không thêm bypass hay guard trong change này; change phân quyền sau phải định nghĩa và kiểm thử chính sách đó.

## Rủi ro / Đánh đổi

- [Schema thực tế hoặc RLS khác Prisma] → Kiểm tra catalog, baseline và migration trên bản sao; bảo toàn policy và constraint, dừng khi khác biệt chưa được xử lý.
- [Ứng dụng cũ đọc enum sau migration] → Phối hợp triển khai ứng dụng và migration trong cửa sổ phù hợp; xác minh tương thích trước khi đưa vào môi trường dùng chung.
- [Email đã tồn tại hoặc nhiều môi trường] → Yêu cầu người vận hành xác định đích và danh tính; từ chối trùng, không ghi đè. Không dùng tài khoản hay mật khẩu mặc định.
- [Nhầm role được lưu với phân quyền đã thực thi] → Ghi rõ phạm vi trong tài liệu và kiểm tra rằng không công bố superadmin đã có toàn quyền tại runtime.

## Kế hoạch migration

1. Xác nhận môi trường và trạng thái migration role cũ; kiểm tra schema, constraint, RLS, sao lưu và baseline theo quy trình dự án. Nếu role cũ chưa tồn tại, xử lý thứ tự migration theo baseline được rà soát, không giả định đã áp dụng.
2. Thử migration trên bản sao đại diện, đối chiếu mã role, người dùng null và tenant; kiểm tra auth, đăng nhập và các ràng buộc.
3. Áp dụng migration và phiên bản ứng dụng tương thích; chạy lệnh khởi tạo với tài khoản và database do người vận hành chỉ định, xác minh đăng nhập và role được lưu.
4. Khi rollback, ngừng ghi role, khôi phục cột enum từ mã role sau khi kiểm tra tất cả mã có thể biểu diễn, rồi khôi phục ứng dụng cũ; nếu không thể ánh xạ đầy đủ thì dừng và dùng phương án khôi phục sao lưu đã kiểm chứng. Không tự xóa tài khoản được tạo.
