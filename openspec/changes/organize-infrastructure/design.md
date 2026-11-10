# Thiết kế

## Bối cảnh

Xem động cơ tại `proposal.md`. Prisma kết nối PostgreSQL qua `DATABASE_URL`; Redis được auth dùng cho session và token; `PasswordResetService` đang tự tạo Nodemailer transport. Các thay đổi auth và Prisma khác vẫn tồn tại trong OpenSpec, vì vậy cần giữ các hợp đồng hiện hành.

## Mục tiêu / Ngoài mục tiêu

**Mục tiêu:** Tách trách nhiệm truy cập hạ tầng khỏi nghiệp vụ auth, giữ cấu hình và thứ tự xử lý hiện tại.

**Ngoài mục tiêu:** Đổi nhà cung cấp email, thay schema database, sửa API hoặc bổ sung abstraction và dependency không cần thiết.

## Các quyết định

1. Đặt Prisma module/service dưới `src/infrastructure/database/prisma/`, Redis dưới `src/infrastructure/redis/`, và email module/service dưới `src/infrastructure/email/`. Giữ các module NestJS và cập nhật các import cùng test. Không tạo database service riêng vì Prisma đã đảm nhiệm việc kết nối; đặt tất cả dưới một thư mục duy nhất không có nhóm con sẽ khó phân biệt trách nhiệm.
2. Giữ `prisma/schema.prisma`, migrations, Prisma config và đường dẫn client được tạo ở vị trí hiện tại: chúng thuộc công cụ quản lý schema và đang được CLI tham chiếu. Việc di chuyển không mang lại lợi ích cần thiết cho mục tiêu này.
3. Email service chỉ thực hiện gửi thư qua Nodemailer với Gmail và thông tin hiện có; auth vẫn quyết định đối tượng nhận, nội dung, token và xử lý lỗi. Giữ kiểm tra cấu hình Gmail và URL tại cùng thời điểm trước rate limit, kể cả khi tài khoản không tồn tại; tiếp tục xóa token khi gửi lỗi và trả response như hiện nay. Truyền thông tin cần thiết vào service để tránh thay đổi thời điểm kiểm tra hoặc cấu hình transport. Không đưa quy tắc reset vào email service.
4. Giữ nguyên kết nối và đóng Prisma/Redis theo vòng đời NestJS, và giữ nguyên phạm vi cung cấp module. Không tạo kết nối hoặc provider trùng lặp khi cập nhật wiring.

## Rủi ro / Đánh đổi

- [Đường dẫn import bị bỏ sót] → Cập nhật cả source, test và các tham chiếu cấu hình liên quan; chạy build và kiểm thử.
- [Tách email làm thay đổi thứ tự kiểm tra, nội dung, hoặc xử lý lỗi] → Giữ nguyên luồng reset và kiểm tra các trường hợp thiếu cấu hình, gửi thành công và thất bại bằng test hiện có hoặc test phù hợp.
- [Thay đổi đường dẫn ảnh hưởng công việc OpenSpec đang tiến hành] → Kiểm tra các thay đổi liên quan và cập nhật tham chiếu code/test cần thiết mà không ghi đè công việc khác.

## Kế hoạch triển khai

Di chuyển code và cập nhật wiring trong cùng một thay đổi, sau đó chạy kiểm tra. Không cần migration hay thay đổi biến môi trường; rollback bằng cách hoàn nguyên thay đổi ứng dụng nếu cần.
