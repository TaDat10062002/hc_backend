# registration-period Specification

## Purpose

Xác định chính xác thời điểm bắt đầu và kết thúc thời hạn gói Pro, làm cơ sở để biết khi nào gói hết hạn.

## Requirements

### Requirement: Thời hạn gói Pro lưu thời điểm chính xác
Khi admin kích hoạt gói Pro hoặc nâng lên Pro bằng cách chọn ngày bắt đầu và ngày kết thúc, hệ thống SHALL lưu mỗi mốc là ngày đã chọn kèm giờ, phút, giây tại lúc admin bấm xác nhận, theo múi giờ trên thiết bị của admin.

#### Scenario: Kích hoạt gói Pro
- **WHEN** admin bấm kích hoạt lúc 14:35:20 với ngày bắt đầu 11/12/2026 và ngày kết thúc 11/01/2027
- **THEN** thời điểm bắt đầu là 14:35:20 ngày 11/12/2026
- **AND** thời điểm kết thúc là 14:35:20 ngày 11/01/2027

#### Scenario: Nâng từ Free lên Pro
- **WHEN** admin bấm xác nhận nâng gói lúc 09:05:00 sau khi chọn hai ngày
- **THEN** cả thời điểm bắt đầu và kết thúc đều mang giờ 09:05:00 của ngày tương ứng

### Requirement: Ngày kết thúc phải sau ngày bắt đầu
Form kích hoạt và form nâng gói SHALL từ chối khi ngày kết thúc không sau ngày bắt đầu, hiển thị thông báo lỗi và không gửi yêu cầu.

#### Scenario: Hai ngày trùng nhau
- **WHEN** admin chọn ngày bắt đầu và ngày kết thúc cùng là 11/12/2026 rồi bấm xác nhận
- **THEN** form hiển thị lỗi yêu cầu ngày kết thúc sau ngày bắt đầu
- **AND** không có yêu cầu nào được gửi đi
