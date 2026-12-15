# Spec Delta

## MODIFIED Requirements

### Requirement: Xóa mềm theo lô
Hệ thống MUST chuyển các category được chọn (1–100 ID không lặp) sang `DELETED` và trả số bản ghi đã đổi. ID không tồn tại, thuộc tenant khác hoặc đã xóa MUST được bỏ qua. Trong cùng thao tác, mọi section chưa xóa của các category đó MUST chuyển sang `DELETED` với `deletedBy` và `updatedBy` là người thao tác; section đã `DELETED` từ trước MUST giữ nguyên. `count` chỉ tính category.

#### Scenario: Lô có ID không hợp lệ cho thao tác
- **WHEN** lô gồm hai category đang dùng và một category đã `DELETED`
- **THEN** API trả `count` là 2

#### Scenario: Quá 100 ID
- **WHEN** lô có 101 ID
- **THEN** API trả 400 và không category nào đổi

#### Scenario: Category có section
- **WHEN** user C xóa mềm category có hai section `PUBLIC`, `PRIVATE` và một section đã `DELETED` từ trước
- **THEN** hai section đang dùng thành `DELETED` với `deletedBy` là C, section cũ giữ nguyên `deletedBy` và `updatedAt`

#### Scenario: Khôi phục category không khôi phục section
- **WHEN** category đó được khôi phục
- **THEN** các section của nó vẫn ở thùng rác cho đến khi được khôi phục riêng

### Requirement: Xóa vĩnh viễn theo lô
Hệ thống MUST xóa hẳn các category `DELETED` được chọn (1–100), bỏ qua ID khác, và trả số bản ghi đã xóa. Mọi section của các category đó MUST bị xóa vĩnh viễn trong cùng thao tác; nếu một bước lỗi thì không có gì bị xóa. `count` chỉ tính category.

#### Scenario: Lô có category đang dùng
- **WHEN** lô gồm một category `DELETED` và một category `PUBLIC`
- **THEN** chỉ category `DELETED` bị xóa và `count` là 1

#### Scenario: Category còn section trong thùng rác
- **WHEN** user xóa vĩnh viễn category `DELETED` có ba section `DELETED`
- **THEN** category và cả ba section biến mất hẳn và `count` là 1
