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

1. **Lấy role từ bảng `roles` qua `users.role_id`, cho phép null.** Role hệ thống (`tenant_id` null) gồm `SUPERADMIN`, `ADMIN`, `EDITOR`; role tùy chỉnh thuộc một tenant. Quan hệ với tenant không bao giờ cấp hay suy ra role; `tenant_id` null không biến tài khoản thành `SUPERADMIN`. Việc quản lý role thuộc change `add-tenant-rbac-management`.
2. **Dùng email và mật khẩu đã băm hiện có để nhân sự đăng nhập.** Xác minh mật khẩu bằng dependency Argon2 hiện có, từ chối thông tin không hợp lệ hoặc người dùng không hoạt động, tạo lại session ID sau khi xác thực và cung cấp các thao tác đăng nhập, xem danh tính của session hiện tại và đăng xuất. Đăng ký và cấp tài khoản nằm ngoài phạm vi.
3. **Lưu danh tính session và cache danh tính trong Redis.** Trình duyệt chỉ giữ session ID có chữ ký trong cookie HTTP-only; Redis lưu `userId`, `tenantId`, role, `permissions` và metadata của session. `AuthRepository.findIdentityById` đọc trong một transaction RepeatableRead và tính `permissions`: `ADMIN` hệ thống nhận toàn bộ `tenant_permissions`; role cùng tenant nhận `role_permissions` ∩ `tenant_permissions`; các trường hợp khác rỗng. `/me` dùng cache `auth:identity:<userId>` TTL 60 giây: có cache thì trả ngay, không cập nhật session; thiếu cache thì đọc PostgreSQL, kiểm tra tài khoản hoạt động, ghi cache và đồng bộ session. Các thao tác cập nhật hồ sơ, quản lý người dùng và RBAC xóa cache của người bị ảnh hưởng.
4. **Gia hạn thời gian không hoạt động ở cả cookie và Redis.** Cấu hình `express-session` với `maxAge` cookie là 7 ngày, `rolling: true`, `resave: false` và `saveUninitialized: false`; dùng `connect-redis` với chức năng touch được bật. Bảo đảm thời hạn cookie và TTL trong Redis đều được gia hạn khi request sử dụng session hợp lệ hiện có. Đây là thời hạn không hoạt động được gia hạn liên tục; change này không đặt thời hạn tối đa tuyệt đối. Thời hạn cố định 7 ngày không đáp ứng yêu cầu rolling.
5. **Cấu hình cookie và nơi lưu session theo môi trường triển khai.** Dùng secret từ cấu hình runtime, `httpOnly`, `secure` trong production và chính sách `sameSite` phù hợp (mặc định `lax` cho triển khai cùng site). Chỉ cấu hình trusted proxy và CORS có credentials khi môi trường triển khai yêu cầu; cookie cross-site cần cơ chế chống CSRF phù hợp. Không chuyển sang session trong bộ nhớ khi Redis không khả dụng. Đóng kết nối Redis đúng cách khi ứng dụng dừng.
6. **Tách module chức năng và hạ tầng.** `src/modules/auth/` giữ module, controller, service, repository ở thư mục gốc; DTO trong `dto/`, session và đặt lại mật khẩu trong `services/`, mã lỗi trong `errors/`, kiểu session trong `types/`, tài liệu trong `docs/`, kiểm thử trong `test/`. Redis và gửi email nằm ở `src/infrastructure/redis/` và `src/infrastructure/email/`. `.env.example` liệt kê cấu hình theo nhóm, ghi rõ biến bắt buộc, tùy chọn và dự phòng.
7. **Cập nhật hồ sơ của chính tài khoản.** Thêm `users.avatar_url` cho phép null, mặc định null cho dữ liệu hiện hữu. Lấy danh tính từ session hợp lệ, kiểm tra tài khoản tương ứng còn hoạt động và chỉ cập nhật chính tài khoản đó; không tin ID do client cung cấp. Request được cập nhật tên không rỗng và URL avatar hợp lệ hoặc xóa avatar bằng null; không cho cập nhật email, role, tenant hay trạng thái qua API này. Sau khi lưu, xóa cache danh tính Redis để `/me` đọc thông tin mới, bao gồm avatar. Avatar là URL, không bao gồm tải tệp.
8. **Khôi phục mật khẩu qua liên kết Gmail.** Với tài khoản đang hoạt động, tạo token ngẫu nhiên khó đoán, lưu bản băm trong Redis với TTL 15 phút và gửi liên kết chứa token qua Gmail bằng Nodemailer tới email của tài khoản; không trả token trong response hoặc ghi vào log. Giới hạn ba yêu cầu cho mỗi email trong 15 phút. Response yêu cầu khôi phục không tiết lộ tài khoản có tồn tại hay không. Endpoint đặt lại kiểm tra token còn hạn, sử dụng một lần bằng thao tác nguyên tử, rồi băm mật khẩu mới bằng Argon2. Cấu hình địa chỉ frontend và thông tin Gmail qua môi trường, không lưu secret trong source. Giữ các session hiện có sau khi đặt lại. Không triển khai OTP.
9. **Đổi mật khẩu khi đã đăng nhập.** Lấy danh tính từ session hợp lệ, kiểm tra tài khoản tương ứng còn hoạt động và chỉ đổi mật khẩu của chính tài khoản đó, không tin ID do client cung cấp; xác minh mật khẩu hiện tại bằng Argon2 trước khi lưu mật khẩu mới đã băm. Sau khi đổi thành công, hủy session hiện tại trong Redis và xóa cookie để buộc đăng nhập lại; giữ các session khác. Mật khẩu mới dài từ 12 đến 128 ký tự cho cả đổi và đặt lại mật khẩu.
10. **Kiểm tra danh tính tại `/api/v1/auth/me`.** Chỉ trả danh tính theo user ID của session; từ chối nếu session không hợp lệ. Khi đọc PostgreSQL, từ chối nếu không xác định được tài khoản, ID không khớp hoặc tài khoản không còn hoạt động.
11. **Mã lỗi.** Lỗi nghiệp vụ auth dùng HTTP 401 kèm `code`, liệt kê trong `src/modules/auth/docs/ERROR_CODES.md`.
12. **Một hàm kiểm tra truy cập** nhận trạng thái tenant, trạng thái user, role. `currentUser` dùng hàm này nên đăng nhập và session cùng luật. Identity đọc thêm `tenants.status`. "Tài khoản đang hoạt động" ở các mục trên gồm `ACTIVE` và `RETAINED`.
13. **Mã lỗi khi bị từ chối theo trạng thái:** đăng nhập trả lỗi sai thông tin đăng nhập (chỉ kiểm tra sau khi mật khẩu đúng), session trả session không hợp lệ. Thông báo riêng theo lý do chưa làm.
14. **Không xóa cache chủ động khi đổi trạng thái tenant:** session cũ hết hiệu lực khi cache identity hết hạn (tối đa 60 giây).

## Rủi ro / Đánh đổi

- [Người dùng hiện hữu chưa có role rõ ràng sau migration] → Giữ role null cho đến khi người vận hành cấp role phù hợp; không bao giờ tự gán `SUPERADMIN` từ tenant null. Phân quyền sẽ được đặc tả ở change sau.
- [Migration được tạo làm mất hoặc thay đổi ràng buộc hay RLS hiện có] → Kiểm tra cơ sở dữ liệu thực tế, tạo baseline theo tài liệu khi cần, rà soát SQL của migration và giữ các quy tắc thuộc cơ sở dữ liệu trước khi triển khai.
- [Redis ngừng hoạt động hoặc loại bỏ dữ liệu làm session mất hiệu lực] → Từ chối xác thực khi có lỗi, cấu hình lưu trữ bền vững và chính sách loại bỏ của Redis, đồng thời ghi nhận ảnh hưởng đến đăng nhập trong tài liệu vận hành.
- [Hạ gói không xóa cache danh tính] → Đã quyết định chấp nhận: `/me` được trả quyền cũ tối đa 60 giây, sau đó đọc lại PostgreSQL. Người dùng không phải đăng nhập lại. Các thay đổi khác không xóa cache cũng chịu cùng giới hạn này.
- [Lưu lượng liên tục giữ session tồn tại vô thời hạn] → Ghi rõ ý nghĩa thời gian không hoạt động 7 ngày; thời hạn tối đa tuyệt đối cần một quyết định riêng.
- [Schema hiện tại chỉ cho phép một tenant trên mỗi tài khoản] → Giữ giới hạn này hiện tại và thiết kế rõ thay đổi về thành viên trong tương lai, không tự suy ra quyền với tenant khác.
- [Liên kết đặt lại bị lộ hoặc lạm dụng] → Dùng token ngẫu nhiên một lần, lưu bản băm có TTL, giới hạn yêu cầu và không ghi token vào log; cấu hình URL frontend đáng tin cậy.
- [User của tenant `INACTIVE`/`DELETED` mất quyền truy cập ngay khi triển khai] → Thay đổi có chủ đích; rà dữ liệu trước khi triển khai.

## Kế hoạch migration

1. Kiểm tra cơ sở dữ liệu hiện có, tạo baseline cho Prisma migrations khi cần và rà soát migration thêm role cho phép null, không có mặc định cấp quyền và không thay đổi các ràng buộc hoặc RLS hiện có.
2. Triển khai schema và cấu hình ứng dụng với Redis cùng session secret; kiểm tra kết nối vận hành trước khi bật đăng nhập cho nhân sự.
3. Cấp rõ các role đã được phê duyệt cho tài khoản hiện hữu qua quy trình vận hành được phép; xác minh quan hệ tenant của các role tenant. Không tài khoản nào trở thành `SUPERADMIN` chỉ vì tenant là null.
4. Rollback ứng dụng nếu cần và vô hiệu hóa các session bị ảnh hưởng. Giữ cột role cho đến khi có thể rollback cơ sở dữ liệu an toàn sau khi rà soát; không tự ý xóa các role đã được cấp.
