# Công việc

## 1. Schema và chuyển dữ liệu

- [x] 1.1 Kiểm tra trạng thái migration role, schema thực, constraint và RLS trên database đích; ghi nhận baseline và phương án bảo toàn trước khi áp dụng migration.
- [x] 1.2 Thêm model role, permission, liên kết role–permission và role của người dùng vào Prisma; kiểm tra schema hợp lệ và ràng buộc duy nhất/khóa ngoại.
- [ ] 1.3 Chuẩn bị migration tạo ba role, chuyển enum sang role ID và giữ các role null; chạy trên bản sao có dữ liệu đại diện, đối chiếu từng role, tenant, RLS và constraint trước/sau.
- [ ] 1.4 Ghi tài liệu triển khai đồng bộ, baseline và rollback; kiểm chứng hướng dẫn khôi phục và điều kiện dừng khi có mã role không thể ánh xạ về enum cũ.

## 2. Tương thích auth

- [x] 2.1 Cập nhật truy vấn danh tính để trả mã role hoặc null cùng tenant như trước; kiểm thử response của các role cũ và tài khoản không role.
- [x] 2.2 Kiểm thử đăng nhập, session và xác thực mật khẩu sau thay đổi để xác nhận hợp đồng API hiện tại vẫn hoạt động.

## 3. Khởi tạo superadmin

- [x] 3.1 Xây dựng lệnh vận hành tạo tài khoản từ cấu hình runtime với Argon2 và role SUPERADMIN rõ ràng; kiểm thử thành công, thiếu cấu hình và email trùng mà không sửa dữ liệu hiện hữu.
- [x] 3.2 Tài liệu hóa cách chỉ định database, email, tên và cung cấp mật khẩu tránh lịch sử shell, log, mã nguồn; xác minh lệnh tài liệu phù hợp môi trường chạy và không chứa secret thật.
- [ ] 3.3 Sau khi người vận hành xác định database đích và thông tin tài khoản, áp dụng migration đã rà soát, tạo record và xác minh đăng nhập cùng role được lưu; không mặc định tạo trong database chưa được xác định.

## 4. Kiểm tra tích hợp

- [ ] 4.1 Chạy build, kiểm tra liên quan và kiểm thử tích hợp PostgreSQL/Redis với schema đã chuyển đổi; ghi rõ kết quả hoặc trở ngại môi trường.
- [x] 4.2 Xác minh permission nghiệp vụ chưa được thêm và không công bố cơ chế kiểm tra quyền đã hoàn thành.
