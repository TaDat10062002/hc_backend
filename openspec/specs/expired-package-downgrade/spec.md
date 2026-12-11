# expired-package-downgrade Specification

## Purpose

Tự động đưa tenant có gói Pro đã hết hạn về gói Free mà không cần admin thao tác thủ công.

## Requirements

### Requirement: Tự động hạ gói Pro đã hết hạn
Hệ thống SHALL tự động hạ về HC_FREE mọi đăng ký đang ACTIVE, dùng gói HC_PRO và có thời điểm kết thúc trước thời điểm hiện tại. Trong điều kiện vận hành bình thường và khi số đăng ký đang chờ không quá 100, việc hạ gói MUST diễn ra trong khoảng 1 phút sau khi hết hạn.

#### Scenario: Gói Pro vừa hết hạn
- **WHEN** một đăng ký ACTIVE gói HC_PRO có thời điểm kết thúc vừa trôi qua
- **THEN** đăng ký được chuyển sang gói HC_FREE trong khoảng 1 phút

#### Scenario: Gói đã quá hạn từ trước khi triển khai
- **WHEN** hệ thống khởi động và có đăng ký HC_PRO đã quá hạn nhiều ngày
- **THEN** đăng ký đó được hạ về HC_FREE

#### Scenario: Không thuộc diện hạ gói
- **WHEN** đăng ký còn hạn, đang PENDING, hoặc không dùng gói HC_PRO
- **THEN** hệ thống không thay đổi đăng ký đó

### Requirement: Xử lý theo lô
Cứ mỗi 60 giây, hệ thống SHALL lấy tối đa 100 đăng ký quá hạn để hạ gói, ưu tiên đăng ký hết hạn lâu nhất. Các đăng ký còn lại MUST được xử lý ở những lượt sau.

#### Scenario: Nhiều hơn một lô
- **WHEN** có 250 đăng ký quá hạn và việc hạ gói đều thành công
- **THEN** chúng được hạ hết sau 3 lượt, lần lượt 100, 100 và 50 đăng ký
- **AND** đăng ký hết hạn lâu hơn được hạ trước

### Requirement: Kết quả giống hạ gói thủ công
Hạ gói tự động SHALL cho cùng kết quả với thao tác hạ gói thủ công: quyền của tenant theo gói Free, thời điểm bắt đầu là lúc hạ gói, không có thời điểm kết thúc. Trong điều kiện vận hành bình thường, dữ liệu đọc qua API SHALL phản ánh thay đổi ngay.

#### Scenario: Tenant trong giới hạn user
- **WHEN** hệ thống tự động hạ gói cho tenant có số user không vượt giới hạn gói Free
- **THEN** tenant giữ trạng thái hiện tại và có đúng bộ quyền của gói Free

#### Scenario: Tenant vượt giới hạn user
- **WHEN** hệ thống tự động hạ gói cho tenant đang ACTIVE có số user vượt giới hạn gói Free
- **THEN** tenant chuyển sang EXCEEDED

### Requirement: Không hạ nhầm gói đã thay đổi
Tại thời điểm thực hiện hạ gói, hệ thống MUST kiểm tra lại điều kiện hết hạn và bỏ qua đăng ký không còn thỏa điều kiện.

#### Scenario: Admin gia hạn trước khi tác vụ chạy
- **WHEN** đăng ký đã được đưa vào hàng đợi, nhưng admin hạ rồi nâng lại với thời hạn mới trước khi tác vụ chạy
- **THEN** đăng ký vẫn giữ gói HC_PRO với thời hạn mới

#### Scenario: Đã được hạ thủ công
- **WHEN** admin đã hạ gói thủ công trước khi tác vụ chạy
- **THEN** tác vụ bỏ qua và không báo lỗi

### Requirement: Dừng sau 3 lần thất bại
Hệ thống SHALL thử hạ gói một đăng ký tối đa 3 lần. Nếu cả 3 lần đều thất bại, hệ thống MUST ghi log lỗi, đánh dấu đăng ký và không tự động xử lý lại cho đến khi được xử lý thủ công. Lỗi của một đăng ký MUST NOT ngăn việc hạ gói các đăng ký khác.

#### Scenario: Thành công khi thử lại
- **WHEN** hạ gói thất bại ở lần đầu và thành công ở lần thử sau
- **THEN** đăng ký được hạ về HC_FREE và không bị đánh dấu

#### Scenario: Thất bại cả 3 lần
- **WHEN** hạ gói một đăng ký thất bại cả 3 lần
- **THEN** đăng ký được đánh dấu lỗi và giữ nguyên gói HC_PRO
- **AND** các lượt quét sau bỏ qua đăng ký đó

#### Scenario: Nhiều đăng ký lỗi
- **WHEN** 100 đăng ký quá hạn lâu nhất đều đã bị đánh dấu lỗi
- **THEN** các đăng ký quá hạn khác vẫn được hạ ở lượt quét tiếp theo

#### Scenario: Xử lý thủ công
- **WHEN** admin hạ gói thủ công thành công một đăng ký đã bị đánh dấu lỗi
- **THEN** dấu lỗi được xóa, và lần nâng lên Pro sau này vẫn được tự động hạ khi hết hạn
