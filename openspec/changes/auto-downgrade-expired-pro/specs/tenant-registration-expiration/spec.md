# Đặc tả hết hạn đăng ký

## Purpose

Tự động chuyển đăng ký Pro hết hạn về Free và đồng bộ quyền tenant nhất quán, giữ nguyên tài khoản hiện có và có khả năng phục hồi khi xử lý nền bị gián đoạn.

## ADDED Requirements

### Requirement: Phát hiện đăng ký Pro hết hạn
Hệ thống MUST định kỳ tìm mọi đăng ký có trạng thái `ACTIVE`, gói `HC_PRO`, `ended_at` khác null và nhỏ hơn thời điểm kiểm tra. So sánh MUST dùng thời điểm đầy đủ, không chỉ phần ngày. Chu kỳ mặc định MUST là 60 giây khi hệ thống hoạt động bình thường; việc hoàn tất còn phụ thuộc tải và khả dụng dịch vụ.

#### Scenario: Đăng ký đủ điều kiện
- **WHEN** một đăng ký ACTIVE thuộc HC_PRO có ended_at trước thời điểm quét
- **THEN** đăng ký được đưa vào xử lý hạ gói tự động

#### Scenario: Không đủ điều kiện
- **WHEN** đăng ký PENDING, thuộc Free, có ended_at null hoặc ended_at lớn hơn hay bằng thời điểm kiểm tra
- **THEN** đăng ký không bị hạ bởi lần kiểm tra đó

#### Scenario: Thời điểm có múi giờ khác nhau
- **WHEN** hai giá trị thời gian có offset khác nhau nhưng biểu diễn cùng một thời điểm
- **THEN** kết quả kiểm tra hết hạn là như nhau

### Requirement: Hạ tự động không phụ thuộc hạn mức user
Khi Pro hết hạn, hệ thống MUST chuyển sang HC_FREE dù số user vượt max_users của Free. Hệ thống MUST giữ nguyên toàn bộ user, role và trạng thái; MUST NOT thêm hành vi chặn tạo user hoặc tự xóa/vô hiệu hóa user trong thay đổi này.

#### Scenario: User vượt hạn mức
- **WHEN** Pro hết hạn, tenant có 5 user ACTIVE hoặc INACTIVE và Free có max_users bằng 3
- **THEN** đăng ký vẫn chuyển Free, quyền tenant được thay bằng quyền Free và cả 5 user giữ nguyên

### Requirement: Kết quả dữ liệu sau hạ tự động
Hệ thống MUST giữ trạng thái đăng ký ACTIVE, đổi package_id sang HC_FREE, đặt started_at và updated_at bằng cùng thời điểm xử lý, ended_at bằng null. Hệ thống MUST NOT tạo ADMIN hoặc kích hoạt đăng ký lần nữa.

#### Scenario: Hạ thành công
- **WHEN** đăng ký Pro hết hạn được hạ tự động thành công
- **THEN** đăng ký có gói Free, trạng thái ACTIVE, ngày bắt đầu bằng thời điểm xử lý và không có ngày kết thúc
- **AND** tài khoản ADMIN hiện có không bị thay đổi hay tạo thêm

### Requirement: Thay toàn bộ quyền tenant
Hệ thống MUST thay toàn bộ tenant_permissions của tenant bằng bản sao quyền của HC_FREE, gồm permission_code, name, description, group_code và display_order. Quyền cũ không thuộc Free MUST bị loại bỏ; tập quyền Free rỗng MUST tạo kết quả quyền tenant rỗng.

#### Scenario: Free có quyền
- **WHEN** Pro hết hạn và HC_FREE có danh sách quyền được cấu hình
- **THEN** quyền tenant khớp danh sách đó và không còn các quyền Pro ngoài danh sách Free

#### Scenario: Free không có quyền
- **WHEN** Pro hết hạn và HC_FREE không có quyền nào
- **THEN** chuyển Free thành công và tenant_permissions của tenant rỗng

### Requirement: Chuyển gói và quyền nguyên tử
Hệ thống MUST cập nhật gói, thời hạn và quyền như một thao tác nguyên tử. Thiếu gói HC_FREE hoặc bất kỳ lỗi ghi dữ liệu nào MUST giữ nguyên dữ liệu trước thao tác và tạo kết quả lỗi có thể theo dõi.

#### Scenario: Ghi quyền thất bại
- **WHEN** việc ghi quyền Free lỗi sau khi đã bắt đầu thay quyền
- **THEN** gói, ngày và quyền cũ đều được giữ nguyên

#### Scenario: Gói Free chưa tồn tại
- **WHEN** không tìm thấy HC_FREE lúc xử lý
- **THEN** không tự tạo gói, không thay dữ liệu tenant và ghi nhận lỗi cấu hình

### Requirement: Kiểm tra lại trạng thái trước khi ghi
Hệ thống MUST quyết định trên dữ liệu hiện hành được tuần tự hóa với các thao tác chuyển gói của cùng đăng ký. Job cũ MUST NOT hạ đăng ký đã đổi thời hạn, đổi kỳ đăng ký hoặc không còn đủ điều kiện; đăng ký của kỳ mới vẫn được lần quét sau xét độc lập.

#### Scenario: Đã cập nhật thời hạn khi job chờ
- **WHEN** thời hạn của đăng ký đã thay đổi trước khi job cũ bắt đầu cập nhật
- **THEN** job cũ bỏ qua việc hạ gói và không ghi quyền từ dữ liệu cũ

#### Scenario: Hai lần hạ đồng thời
- **WHEN** hai tác vụ cùng xử lý một kỳ Pro hết hạn
- **THEN** chỉ một tác vụ đổi gói; tác vụ còn lại quan sát trạng thái mới và không thay quyền lần nữa

### Requirement: Chạy lại không gây tác động lặp
Hệ thống MUST cho phép chạy lại công việc sau lỗi hoặc gián đoạn mà không tạo tài khoản, không đặt lại ngày bắt đầu và không ghi đè quyền của kỳ đăng ký mới. Một đăng ký lỗi MUST NOT ngăn đăng ký khác được xử lý.

#### Scenario: Worker dừng sau commit
- **WHEN** database đã đổi Free nhưng worker dừng trước khi xác nhận hoàn tất công việc
- **THEN** lần chạy lại không đổi gói, quyền hoặc ngày bắt đầu lần nữa và vẫn thực hiện bước dọn cache cần thiết

### Requirement: Phục hồi công việc chưa hoàn tất
Hệ thống MUST hỗ trợ thử lại lỗi tạm thời với số lần và khoảng chờ hữu hạn, ghi nhận công việc hết lượt thử và cho phép vận hành chạy lại. Sau gián đoạn, hệ thống MUST quét dữ liệu hiện hành để tìm Pro vẫn hết hạn, không chỉ dựa vào các công việc trước gián đoạn.

#### Scenario: Database tạm không khả dụng
- **WHEN** xử lý một đăng ký thất bại do database tạm gián đoạn
- **THEN** công việc được thử lại theo chính sách và chỉ hoàn tất sau khi xử lý thành công hoặc bỏ qua hợp lệ

#### Scenario: Khôi phục sau thời gian dừng
- **WHEN** hệ thống xử lý nền hoạt động trở lại
- **THEN** các đăng ký vẫn Pro và hết hạn được phát hiện lại dù không còn job cũ

### Requirement: Xóa cache identity sau xử lý
Hệ thống MUST xóa các cache identity hiện có của user thuộc tenant sau khi xử lý đăng ký hợp lệ. Nếu bước này lỗi sau commit, việc thử lại MUST tiếp tục dọn cache mà không lặp cập nhật database. Xóa cache MUST NOT tự đăng xuất user hoặc được coi là đã triển khai thực thi quyền trong API.

#### Scenario: Cache được xóa
- **WHEN** database chuyển Free thành công và bước dọn cache thành công
- **THEN** cache identity cũ của các user thuộc tenant không còn và lần đọc identity kế tiếp đi theo luồng tải lại hiện hành

#### Scenario: Cache lỗi sau commit
- **WHEN** database đã commit nhưng xóa cache thất bại
- **THEN** không đảo ngược gói, công việc được đánh dấu lỗi để thử lại bước dọn cache

### Requirement: Tương thích hạ thủ công và API hiện có
Hệ thống MUST giữ nguyên xác thực SUPERADMIN, hợp đồng API kích hoạt/nâng/hạ và điều kiện hạn mức của hạ thủ công. Ngoại lệ vượt hạn mức MUST chỉ áp dụng cho hạ tự động do hết hạn và MUST NOT được bật qua tham số client.

#### Scenario: Hạ thủ công vượt hạn mức
- **WHEN** SUPERADMIN gọi API hạ thủ công và số user ACTIVE cộng INACTIVE vượt max_users Free
- **THEN** API vẫn trả 409 và giữ nguyên dữ liệu

#### Scenario: Xử lý nền không có session người dùng
- **WHEN** hệ thống thực hiện hạ tự động do hết hạn
- **THEN** không cần giả lập tài khoản hoặc session SUPERADMIN và không tạo endpoint công khai để bỏ qua hạn mức

### Requirement: Quan sát kết quả xử lý
Hệ thống MUST ghi nhận kết quả quét và từng công việc gồm định danh công việc, đăng ký, tenant khi có, kết quả, lý do bỏ qua/lỗi và số lần thử. Log MUST NOT chứa mật khẩu, cookie, nội dung session hoặc chuỗi kết nối.

#### Scenario: Hết lượt thử
- **WHEN** một công việc dùng hết số lần thử mà chưa thành công
- **THEN** vận hành xác định được công việc lỗi và nguyên nhân để xử lý rồi chạy lại
