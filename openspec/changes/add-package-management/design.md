# Thiết kế

## Bối cảnh

Xem `proposal.md` về mục đích. Backend dùng NestJS, Prisma và PostgreSQL; `system_permissions.code` là khóa chính, session chứa user ID và quyền SUPERADMIN được tra theo role của user. Schema hiện không có gói, quan hệ tenant–gói hoặc module quản lý người dùng.

## Mục tiêu / Ngoài mục tiêu

**Mục tiêu:** Bảo đảm dữ liệu gói, tập quyền, cập nhật có điều kiện và thao tác trạng thái nhất quán; giữ hợp đồng API phù hợp backend hiện tại.

**Ngoài mục tiêu:** Không suy diễn rằng cấu hình quyền đã được thực thi; không triển khai API đăng ký, gán hoặc đổi gói, tạo user hay thực thi giới hạn số user trong change này.

## Quyết định

1. **Bảng và quan hệ.** `packages`: `id UUID` khóa chính, `code varchar(100)` duy nhất, `name varchar(150)`, `description text` nullable, `max_users integer` dương, `status` enum ACTIVE/INACTIVE, `created_at`, `updated_at` timestamptz. `package_permissions`: `package_id UUID`, `permission_code varchar(100)`, khóa chính ghép; FK package xóa cascade, FK permission xóa restrict. Thêm `tenants.package_id UUID` nullable, FK đến `packages.id` với `ON DELETE RESTRICT`; không thay đổi tenant hiện có. Mọi tenant có tham chiếu, bất kể trạng thái, đều ngăn xóa gói. Bảng liên kết tường minh bảo đảm quyền tồn tại và không trùng.
2. **Tạo nguyên tử.** POST nhận `code`, `name`, `description`, `maxUsers`, `permissionCodes`; mặc định gói ACTIVE. Mã được chuẩn hóa trim và uppercase, chỉ gồm chữ, số và dấu gạch dưới; name không rỗng. Mảng quyền có thể rỗng và phải được gửi tường minh. Kiểm tra trùng mã, quyền hợp lệ rồi tạo trong transaction; ràng buộc database bảo vệ trường hợp đồng thời.
3. **Danh sách.** Query `page` mặc định 1, `limit` mặc định 10, tối đa 100; lọc trạng thái và `search` tìm chuỗi con trong mã hoặc tên gói không phân biệt hoa thường; thứ tự `created_at` giảm dần rồi `id` giảm dần. Dữ liệu trả theo `{ success, data, message }`, trong đó `data` gồm `items` và `pagination` (`page`, `limit`, `total`, `totalPages`, `hasPrevious`, `hasNext`). `hasPrevious` là `page > 1`; `hasNext` là `page < totalPages`. Danh sách và chi tiết trả `maxUsers`; chi tiết trả thêm `permissionCodes`. Tổng bằng 0 thì `totalPages` là 0, hai cờ đều `false` ở trang đầu.
4. **Cập nhật toàn bộ gói chưa được sử dụng.** PUT `/api/v1/packages/:id` nhận đầy đủ `code`, `name`, `maxUsers`, `permissionCodes`; `description` tùy chọn, bỏ qua hoặc null đều xóa mô tả. Không nhận `status` hay trường ngoài hợp đồng. Áp dụng cùng validation và chuẩn hóa như POST; mảng quyền mới thay thế toàn bộ liên kết cũ, kể cả khi rỗng. Trong một transaction, khóa hàng gói bằng `SELECT ... FOR UPDATE`, xác nhận trạng thái hiện tại INACTIVE và không có tenant nào tham chiếu, rồi cập nhật nội dung và thay liên kết quyền. Khóa hàng gói tuần tự hóa với PATCH status; FK của `tenants.package_id` làm thao tác gắn tenant đồng thời chờ khóa, nên không cập nhật gói đã có tenant gắn trước. Kiểm tra lại điều kiện sau khi lấy khóa; lỗi unique, FK và validation được ánh xạ thành 409 hoặc 400 tương ứng. Mọi lỗi rollback cả nội dung lẫn liên kết; trả 404 nếu ID không tồn tại, 409 nếu ACTIVE hoặc có tenant, 200 cùng chi tiết mới khi thành công. Không thay đổi `status`, `created_at`; cập nhật `updated_at`. Không cần migration mới.
5. **Trạng thái và xóa.** PATCH status chỉ nhận `status` và không sửa nội dung hay quyền. PATCH trực tiếp `/api/v1/packages/:id` không tồn tại. DELETE xóa có điều kiện `id`, `status = INACTIVE` và không có tenant tham chiếu; phân biệt 404 với 409 cho ACTIVE hoặc đang có tenant. FK `ON DELETE RESTRICT` bảo vệ khi gắn tenant đồng thời, lỗi FK được ánh xạ thành 409; toàn bộ thao tác là nguyên tử, cascade chỉ xóa liên kết quyền nếu xóa gói thành công. Không dùng đọc trạng thái rồi xóa không điều kiện vì có thể đua với yêu cầu kích hoạt.
6. **Xác thực tại module.** Theo API danh mục quyền: mỗi request kiểm tra session, user ACTIVE và role SUPERADMIN thực tế, không suy ra role từ tenant. Xử lý 400, 401, 403, 404, 409 và bọc response theo cơ chế hiện có.
7. **Ba gói chuẩn.** SUPERADMIN tự tạo FREE, PRO, ULTRA với `maxUsers` lần lượt 5, 15, 25 và tự chọn tập quyền từ danh mục. Không tự seed bộ quyền theo gói hay hardcode giới hạn theo code trong API.
8. **Giới hạn user là cấu hình.** `max_users` được lưu và trả về, chưa áp dụng kiểm tra khi tạo user. Khi triển khai chức năng đó trong tương lai, số người dùng tính ACTIVE và INACTIVE, không tính DELETED; việc tạo/mời đồng thời và đổi gói cần xử lý tương ứng.

## Bổ sung mã lỗi nghiệp vụ BE

Phần bổ sung này áp dụng cho các nhánh lỗi đang có trong `src/modules/platform/packages/packages.service.ts`. Các phần thiết kế schema và nghiệp vụ ở trên ghi nhận phạm vi triển khai trước đây; việc bổ sung mã lỗi không thay đổi hoặc triển khai lại các phần đó. Không sửa logic nghiệp vụ core: giữ nguyên điều kiện và thứ tự kiểm tra, chuẩn hóa dữ liệu, phân quyền, truy vấn repository, transaction, khóa, rollback, cache và kết quả xóa đơn/xóa hàng loạt. FE sẽ triển khai ánh xạ thông báo ở đợt sau.

### Hợp đồng response và tổ chức mã

- Tham khảo `src/modules/auth/errors/auth-errors.ts` và `src/modules/auth/docs/ERROR_CODES.md`; tạo `PackageErrorCode` và helper trong `src/modules/platform/packages/errors/package-errors.ts`. Helper trả exception NestJS phù hợp với HTTP status hiện có của từng nhánh (400, 404 hoặc 409); không dùng cố định `UnauthorizedException` như helper auth.
- Chỉ thay cách tạo exception trong các nhánh lỗi hiện có để chứa `{ code, message }`; giữ nguyên HTTP status và nội dung message. Response lỗi nghiệp vụ sau bộ xử lý lỗi chung có dạng `{ success: false, data: null, message, code }`, với `code` ở cấp cao nhất. Response thành công giữ nguyên.
- Tái sử dụng `HttpExceptionFilter` đã hỗ trợ chuyển tiếp `code`; không đổi cơ chế response chung, mã lỗi auth hoặc dịch vụ xác thực SUPERADMIN dùng chung. Lỗi 401/403 giữ nguyên cách xử lý hiện tại, không thêm mã package.
- Validation DTO tiếp tục trả lỗi trường trong `data.errors`; mã quyền trùng trong DTO không bị gán thành lỗi quyền không tồn tại. Lỗi UUID và validation khác giữ nguyên cơ chế hiện tại. `PACKAGE_INVALID_PAGINATION` chỉ áp dụng cho nhánh kiểm tra phân trang tại service, không thay validation DTO.
- Lỗi hệ thống không được nhận diện vẫn được ném tiếp và xử lý theo cơ chế hiện có; không công khai mã Prisma hoặc chi tiết nội bộ, không biến lỗi 5xx thành lỗi nghiệp vụ.

### Danh mục mã và ánh xạ các nhánh hiện có

| Code | HTTP | Nhánh lỗi hiện có |
| --- | --- | --- |
| `PACKAGE_CODE_ALREADY_EXISTS` | 409 | `P2002` khi tạo hoặc cập nhật gói. |
| `PACKAGE_PERMISSION_NOT_FOUND` | 400 | Kiểm tra mã quyền không tồn tại trước khi tạo/cập nhật, hoặc `P2003` trong các thao tác tạo/cập nhật đó. |
| `PACKAGE_INVALID_PAGINATION` | 400 | Nhánh service từ chối `page`/`limit` không phải số nguyên an toàn, `limit > 100` hoặc độ lệch phân trang vượt giới hạn số nguyên an toàn. |
| `PACKAGE_NOT_FOUND` | 404 | Không tìm thấy gói khi xem chi tiết, cập nhật, đổi trạng thái hoặc xóa đơn; bao gồm `P2025` hiện được bắt khi đổi trạng thái. |
| `PACKAGE_IN_USE` | 409 | Nhánh `in_use` khi ngừng hoạt động gói có đăng ký tenant; `P2003` hiện được bắt khi xóa đơn hoặc xóa hàng loạt. |
| `PACKAGE_UPDATE_NOT_ALLOWED` | 409 | Nhánh `conflict` khi cập nhật gói không thỏa điều kiện INACTIVE và không có đăng ký tham chiếu. |
| `PACKAGE_DELETE_NOT_ALLOWED` | 409 | Xóa đơn không xóa được gói nhưng kiểm tra sau đó xác nhận gói vẫn tồn tại. |
| `PACKAGE_CONCURRENT_MODIFICATION` | 409 | `P2034` hiện được bắt khi cập nhật nội dung hoặc đổi trạng thái. |

Không tách thêm điều kiện nghiệp vụ hoặc truy vấn mới chỉ để chọn mã chi tiết hơn. Ví dụ, nhánh cập nhật đang gộp trạng thái ACTIVE và có đăng ký tiếp tục dùng chung `PACKAGE_UPDATE_NOT_ALLOWED`; nhánh xóa đơn bị chặn tiếp tục dùng `PACKAGE_DELETE_NOT_ALLOWED`. Xóa hàng loạt vẫn bỏ qua ID thiếu, gói ACTIVE hoặc có đăng ký và trả `count`, kể cả bằng 0; chỉ bổ sung `PACKAGE_IN_USE` cho nhánh lỗi FK vốn đã tồn tại.

### Tài liệu và kiểm chứng

Tạo `src/modules/platform/packages/docs/ERROR_CODES.md` bằng tiếng Việt, ghi rõ code, HTTP status, ý nghĩa và thao tác có thể phát sinh; nêu FE sẽ ánh xạ theo `code` thay vì phụ thuộc vào `message`. Bổ sung ví dụ lỗi tương ứng trong Swagger, phân biệt lỗi nghiệp vụ với validation. Kiểm thử qua bộ xử lý lỗi chung để xác nhận vị trí `code`, HTTP status, message và response; bao phủ nhánh kiểm tra trực tiếp, ánh xạ Prisma hiện có, validation, xác thực và xóa hàng loạt để bảo đảm chỉ hợp đồng mã lỗi được bổ sung.

## Rủi ro / Đánh đổi

- [Chưa có API gán gói và thực thi giới hạn] → `max_users` chỉ là cấu hình, chưa chặn việc tạo user; triển khai trong change riêng.
- [Xóa làm mất cấu hình gói] → Chỉ xóa gói INACTIVE không được tenant tham chiếu; FK bảo vệ đồng thời.
- [Cập nhật đồng thời với kích hoạt hoặc gắn tenant] → Khóa hàng gói và kiểm tra điều kiện trong cùng transaction; rollback nếu điều kiện không còn đúng hoặc ràng buộc bị vi phạm.

## Kế hoạch migration

1. Áp dụng migration tạo enum, hai bảng, khóa và ràng buộc; kiểm tra trên database thử nghiệm và xác nhận danh mục quyền đã tồn tại.
2. Triển khai module và API; SUPERADMIN tự chọn quyền, tạo gói chuẩn và có thể sửa gói INACTIVE chưa được tenant sử dụng qua API.
3. Rollback ứng dụng và migration chỉ sau khi xác nhận dữ liệu gói có thể bỏ và không còn hệ thống khác phụ thuộc; việc drop bảng làm mất cấu hình gói.
