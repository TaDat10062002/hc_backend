# Thiết kế

## Bối cảnh

Ứng dụng NestJS hiện tại sử dụng PostgreSQL thông qua Prisma. Model `users` được introspect có `tenant_id` cho phép null, email duy nhất trên toàn hệ thống và mật khẩu đã băm, nhưng chưa có role. Các ràng buộc kiểm tra và bảo mật cấp hàng (RLS) của cơ sở dữ liệu chưa được biểu diễn đầy đủ trong Prisma schema. Repository đã có `argon2`, `express-session`, `connect-redis` và `redis`. `AppModule` hiện tham chiếu một auth module chưa có trong source; cần giữ lại các thay đổi chưa commit hiện có. Xem phạm vi trong proposal.md.

## Mục tiêu / Ngoài mục tiêu

**Mục tiêu:**
- Giữ xác thực session trong cách tổ chức module NestJS hiện có, sử dụng các dependency đã có.
- Gom mỗi module chức năng vào thư mục riêng với DTO, controller, service và repository; tách kết nối Redis thành module hạ tầng riêng.
- Cung cấp danh tính, role được lưu rõ ràng và quan hệ tenant hiện tại của tài khoản đã xác thực.
- Hỗ trợ mô hình hiện tại, mỗi người dùng thuộc tối đa một tenant, và không suy ra role từ khóa ngoại có thể null.

**Ngoài mục tiêu:**
- Cho phép một tài khoản là thành viên của nhiều tenant, tạo giao diện quản lý role hoặc luồng cấp tài khoản nhân sự.
- Triển khai phân quyền theo role hoặc tenant, quản lý tenant, danh mục và bài viết.
- Thêm tích hợp AI hoặc kiến trúc và dependency phục vụ AI.

## Các quyết định

1. **Lưu role rõ ràng trên người dùng và cho phép role là null.** Biểu diễn rõ `SUPERADMIN`, `ADMIN` và `EDITOR` trong cơ sở dữ liệu. Quan hệ với tenant không bao giờ cấp hay suy ra role; đặc biệt, `tenant_id` null không biến tài khoản thành `SUPERADMIN`. Trường cho phép null giúp migration không tự động gán role cho người dùng hiện hữu. Người vận hành cấp rõ các role đã được phê duyệt theo quy trình có kiểm soát. Bảng role hoặc mô hình thành viên tạo thêm độ phức tạp chưa cần thiết với schema hiện tại; xem xét lại khi cần một người dùng thuộc nhiều tenant hoặc role có thể cấu hình. Việc thực thi quyền theo role thuộc change sau.
2. **Dùng email và mật khẩu đã băm hiện có để nhân sự đăng nhập.** Xác minh mật khẩu bằng dependency Argon2 hiện có, từ chối thông tin không hợp lệ hoặc người dùng không hoạt động, tạo lại session ID sau khi xác thực và cung cấp các thao tác đăng nhập, xem danh tính của session hiện tại và đăng xuất. Đăng ký và cấp tài khoản nằm ngoài phạm vi.
3. **Lưu danh tính session và cache danh tính trong Redis.** Trình duyệt chỉ giữ session ID có chữ ký trong cookie HTTP-only; Redis lưu `userId`, `tenantId`, role được cấp, `permissions` và metadata của session. `tenantId` và role có thể là null. `permissions` ánh xạ mọi mã quyền sang boolean theo quyền được cấp cho role; tài khoản không có role có giá trị `false` cho mọi quyền. Khi gọi `/me`, guard và service dùng cache danh tính theo user ID với TTL 60 giây. Khi cache thiếu hoặc hết hạn, hệ thống đọc PostgreSQL, kiểm tra tài khoản đang hoạt động và lưu danh tính vào cache. Service cập nhật các trường trong session từ danh tính nhận được. Trong thời gian cache còn hiệu lực, thay đổi trạng thái, role, tenant hoặc quyền có thể chưa được phản ánh tại `/me`. Các route kiểm tra quyền khác tiếp tục kiểm tra trạng thái và quyền từ PostgreSQL; không suy ra role từ tenant hay tin vào dữ liệu do client cung cấp.
4. **Gia hạn thời gian không hoạt động ở cả cookie và Redis.** Cấu hình `express-session` với `maxAge` cookie là 7 ngày, `rolling: true`, `resave: false` và `saveUninitialized: false`; dùng `connect-redis` với chức năng touch được bật. Bảo đảm thời hạn cookie và TTL trong Redis đều được gia hạn khi request sử dụng session hợp lệ hiện có. Đây là thời hạn không hoạt động được gia hạn liên tục; change này không đặt thời hạn tối đa tuyệt đối. Thời hạn cố định 7 ngày không đáp ứng yêu cầu rolling.
5. **Cấu hình cookie và nơi lưu session theo môi trường triển khai.** Dùng secret từ cấu hình runtime, `httpOnly`, `secure` trong production và chính sách `sameSite` phù hợp (mặc định `lax` cho triển khai cùng site). Chỉ cấu hình trusted proxy và CORS có credentials khi môi trường triển khai yêu cầu; cookie cross-site cần cơ chế chống CSRF phù hợp. Không chuyển sang session trong bộ nhớ khi Redis không khả dụng. Đóng kết nối Redis đúng cách khi ứng dụng dừng.
6. **Tách module chức năng và hạ tầng.** Đặt auth trong `src/modules/auth/`, gồm DTO đăng nhập, controller, service, repository và module. Repository chứa truy vấn Prisma, service xử lý xác thực, còn cấu hình cookie/session thuộc auth. `src/modules/redis/` cung cấp Redis client và quản lý vòng đời kết nối; auth sử dụng client được inject từ module này. Redis là module hạ tầng nên chỉ cần module và service, không tạo DTO, controller hoặc repository rỗng. `.env.example` liệt kê cấu hình theo nhóm, ghi rõ biến bắt buộc, tùy chọn và dự phòng để người vận hành điền `.env` thật.
7. **Cập nhật hồ sơ của chính tài khoản.** Thêm `users.avatar_url` cho phép null, mặc định null cho dữ liệu hiện hữu. Lấy danh tính từ session hợp lệ, kiểm tra tài khoản tương ứng còn hoạt động và chỉ cập nhật chính tài khoản đó; không tin ID do client cung cấp. Request được cập nhật tên không rỗng và URL avatar hợp lệ hoặc xóa avatar bằng null; không cho cập nhật email, role, tenant hay trạng thái qua API này. Sau khi lưu, xóa cache danh tính Redis để `/me` đọc thông tin mới, bao gồm avatar. Avatar là URL, không bao gồm tải tệp.
8. **Khôi phục mật khẩu qua liên kết Gmail.** Với tài khoản đang hoạt động, tạo token ngẫu nhiên khó đoán, lưu bản băm có thời hạn trong Redis và gửi liên kết chứa token qua Gmail tới email của tài khoản; không trả token trong response hoặc ghi vào log. Response yêu cầu khôi phục không tiết lộ tài khoản có tồn tại hay không. Endpoint đặt lại kiểm tra token còn hạn, sử dụng một lần bằng thao tác nguyên tử, rồi băm mật khẩu mới bằng Argon2. Cấu hình địa chỉ frontend và thông tin Gmail qua môi trường, không lưu secret trong source. Chốt thời hạn token, giới hạn yêu cầu và lựa chọn thư viện gửi Gmail trước khi triển khai; nếu cần dependency mới phải thống nhất với người dùng. Không triển khai OTP.
9. **Đổi mật khẩu khi đã đăng nhập.** Lấy danh tính từ session hợp lệ, kiểm tra tài khoản tương ứng còn hoạt động và chỉ đổi mật khẩu của chính tài khoản đó, không tin ID do client cung cấp; xác minh mật khẩu hiện tại bằng Argon2 trước khi lưu mật khẩu mới đã băm. Sau khi đổi thành công, hủy session hiện tại trong Redis và xóa cookie để buộc đăng nhập lại. Áp dụng cùng quy tắc xác thực mật khẩu mới cho cả đổi và đặt lại mật khẩu. Chính sách vô hiệu hóa các session khác và session sau khi đặt lại mật khẩu qua liên kết cần được quyết định trước khi triển khai.
10. **Kiểm tra danh tính tại `/api/v1/auth/me`.** Chỉ trả danh tính của tài khoản gắn với session; từ chối nếu session không hợp lệ, không xác định được tài khoản hoặc danh tính nhận được không khớp user ID trong session. Với trạng thái tài khoản, giữ chính sách cache 60 giây đã nêu ở quyết định 3; khi đọc lại PostgreSQL, từ chối tài khoản không còn hoạt động.

## Rủi ro / Đánh đổi

- [Người dùng hiện hữu chưa có role rõ ràng sau migration] → Giữ role null cho đến khi người vận hành cấp role phù hợp; không bao giờ tự gán `SUPERADMIN` từ tenant null. Phân quyền sẽ được đặc tả ở change sau.
- [Migration được tạo làm mất hoặc thay đổi ràng buộc hay RLS hiện có] → Kiểm tra cơ sở dữ liệu thực tế, tạo baseline theo tài liệu khi cần, rà soát SQL của migration và giữ các quy tắc thuộc cơ sở dữ liệu trước khi triển khai.
- [Redis ngừng hoạt động hoặc loại bỏ dữ liệu làm session mất hiệu lực] → Từ chối xác thực khi có lỗi, cấu hình lưu trữ bền vững và chính sách loại bỏ của Redis, đồng thời ghi nhận ảnh hưởng đến đăng nhập trong tài liệu vận hành.
- [Dữ liệu tài khoản hoặc quyền thay đổi trong khi session còn hiệu lực] → `/me` có thể trả dữ liệu cũ và chấp nhận trạng thái đang hoạt động đã cache cho đến khi cache hết hạn sau tối đa 60 giây. Sau đó `/me` đọc lại PostgreSQL và đồng bộ session nếu tài khoản còn hoạt động; các route kiểm tra quyền khác vẫn đọc PostgreSQL.
- [Lưu lượng liên tục giữ session tồn tại vô thời hạn] → Ghi rõ ý nghĩa thời gian không hoạt động 7 ngày; thời hạn tối đa tuyệt đối cần một quyết định riêng.
- [Schema hiện tại chỉ cho phép một tenant trên mỗi tài khoản] → Giữ giới hạn này hiện tại và thiết kế rõ thay đổi về thành viên trong tương lai, không tự suy ra quyền với tenant khác.
- [Liên kết đặt lại bị lộ hoặc lạm dụng] → Dùng token ngẫu nhiên một lần, lưu bản băm có TTL, giới hạn yêu cầu và không ghi token vào log; cấu hình URL frontend đáng tin cậy.

## Kế hoạch migration

1. Kiểm tra cơ sở dữ liệu hiện có, tạo baseline cho Prisma migrations khi cần và rà soát migration thêm role cho phép null, không có mặc định cấp quyền và không thay đổi các ràng buộc hoặc RLS hiện có.
2. Triển khai schema và cấu hình ứng dụng với Redis cùng session secret; kiểm tra kết nối vận hành trước khi bật đăng nhập cho nhân sự.
3. Cấp rõ các role đã được phê duyệt cho tài khoản hiện hữu qua quy trình vận hành được phép; xác minh quan hệ tenant của các role tenant. Không tài khoản nào trở thành `SUPERADMIN` chỉ vì tenant là null.
4. Rollback ứng dụng nếu cần và vô hiệu hóa các session bị ảnh hưởng. Giữ cột role cho đến khi có thể rollback cơ sở dữ liệu an toàn sau khi rà soát; không tự ý xóa các role đã được cấp.
