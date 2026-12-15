# category-management Specification

## Purpose

Cho phép người dùng của một tenant quản lý category của Helpcenter: tạo, sửa, tìm kiếm, sắp xếp, đưa vào thùng rác, khôi phục và xóa vĩnh viễn.

## Requirements

### Requirement: Cô lập tenant và phân quyền
Mọi thao tác MUST chỉ tác động category của tenant trong identity hiện tại và MUST yêu cầu đúng mã quyền `category.*` tương ứng, không xét tên role.

#### Scenario: Truy cập category của tenant khác
- **WHEN** user gọi xem hoặc sửa bằng ID của category thuộc tenant khác
- **THEN** API trả 404 và dữ liệu không đổi

#### Scenario: ADMIN thiếu quyền thùng rác
- **WHEN** ADMIN không có `category.trash.read` gọi danh sách thùng rác
- **THEN** API trả 403

### Requirement: Ghi nhận người thao tác
Mỗi category MUST lưu người tạo (`created_by`), người cập nhật cuối (`updated_by`) và người xóa mềm (`deleted_by`), lấy từ identity hiện tại, không nhận từ client. Phản hồi MUST trả `createdBy`, `updatedBy`, `deletedBy` gồm `id` và `name`; `deletedBy` là `null` khi category chưa xóa.

#### Scenario: Tạo mới
- **WHEN** user A tạo category
- **THEN** `createdBy` và `updatedBy` là A, `deletedBy` là `null`

#### Scenario: Cập nhật hoặc sắp xếp
- **WHEN** user B sửa hoặc sắp xếp category do A tạo
- **THEN** `updatedBy` là B và `createdBy` vẫn là A

#### Scenario: Xóa mềm
- **WHEN** user C xóa mềm category
- **THEN** `deletedBy` và `updatedBy` là C và thùng rác hiển thị người xóa

#### Scenario: Khôi phục
- **WHEN** user D khôi phục category đó
- **THEN** `deletedBy` là `null` và `updatedBy` là D

#### Scenario: Client tự gửi người thao tác
- **WHEN** body tạo hoặc sửa có `created_by`
- **THEN** API trả 400

### Requirement: Tạo category
Hệ thống MUST tạo category từ `name`, `slug` (bắt buộc) và `description`, `icon` (tùy chọn). Category mới MUST có status `PRIVATE`; client không được chọn status khi tạo. `name` dài 1–150 ký tự sau khi trim và gộp khoảng trắng.

#### Scenario: Tạo thành công
- **WHEN** user gửi `name` "Thông tin tổng quan", `slug` "thong-tin-tong-quan", `icon` "book-open"
- **THEN** API trả 201 với category `PRIVATE` và category đó đứng đầu danh sách mặc định

#### Scenario: Gửi kèm status
- **WHEN** body tạo có trường `status`
- **THEN** API trả 400

### Requirement: Chuẩn hóa slug
Hệ thống MUST làm sạch slug do client gửi: trim, bỏ dấu tiếng Việt, chuyển chữ thường, đổi chuỗi ký tự ngoài `a-z0-9` thành một `-`, cắt `-` ở hai đầu. Slug dài tối đa 180 ký tự. Backend MUST NOT tự sinh `slug` từ `name`; khi đổi tên, client gửi `slug` mới.

#### Scenario: Slug có dấu và ký tự lạ
- **WHEN** client gửi slug "  Thông tin  tổng quan!! "
- **THEN** slug được lưu là `thong-tin-tong-quan`

#### Scenario: Đổi tên kèm slug mới
- **WHEN** client sửa `name` thành "Hướng dẫn" và `slug` thành "huong-dan"
- **THEN** category nhận slug `huong-dan` và slug cũ không còn được giữ

#### Scenario: Slug rỗng sau khi làm sạch
- **WHEN** client gửi slug "!!!"
- **THEN** API trả 400

### Requirement: Icon là tên icon Lucide
`icon` MUST là chuỗi kebab-case tối đa 64 ký tự hoặc `null`.

#### Scenario: Icon sai định dạng
- **WHEN** client gửi `icon` "<svg>"
- **THEN** API trả 400

### Requirement: Không trùng tên và slug trong tenant
Khi tạo, sửa và khôi phục, hệ thống MUST từ chối với 409 nếu `name` (không phân biệt hoa thường, có phân biệt dấu) hoặc `slug` trùng một category chưa xóa của cùng tenant. Category `DELETED` và category của tenant khác không được tính. Xóa mềm và xóa vĩnh viễn không kiểm tra trùng.

#### Scenario: Trùng tên khác hoa thường
- **WHEN** tenant đã có "Hướng dẫn" và user tạo "HƯỚNG DẪN"
- **THEN** API trả 409

#### Scenario: Tên chỉ trùng với bản trong thùng rác
- **WHEN** user tạo category trùng tên và slug với một category `DELETED`
- **THEN** category được tạo

#### Scenario: Hai tenant cùng tên
- **WHEN** hai tenant cùng tạo category "Hướng dẫn"
- **THEN** cả hai đều thành công

### Requirement: Sửa category
Hệ thống MUST cho sửa từng phần `name`, `slug`, `description`, `icon` và `status`. `status` chỉ nhận `PUBLIC` hoặc `PRIVATE`. Category `DELETED` MUST NOT sửa được.

#### Scenario: Công khai category
- **WHEN** user sửa `status` thành `PUBLIC`
- **THEN** category có status `PUBLIC` và đứng đầu danh sách mặc định

#### Scenario: Đặt status DELETED qua sửa
- **WHEN** user sửa `status` thành `DELETED`
- **THEN** API trả 400

#### Scenario: Sửa category trong thùng rác
- **WHEN** user sửa một category `DELETED`
- **THEN** API trả 409

### Requirement: Xem chi tiết category
Hệ thống MUST trả chi tiết một category chưa xóa của tenant.

#### Scenario: Xem category trong thùng rác bằng ID
- **WHEN** user xem chi tiết một category `DELETED`
- **THEN** API trả 404

### Requirement: Danh sách category có phân trang
Danh sách MUST phân trang bằng `page` (mặc định 1) và `items_per_page` (mặc định 10, từ 1 đến 100), trả `items` và `pagination` gồm `page`, `limit`, `total`, `totalPages`, `hasPrevious`, `hasNext`. Danh sách MUST chỉ gồm `PUBLIC` và `PRIVATE`, xếp theo lần cập nhật mới nhất, cùng thời điểm thì theo thứ tự hiển thị.

#### Scenario: Lọc theo status
- **WHEN** user gọi với `status=PUBLIC`
- **THEN** chỉ category `PUBLIC` được trả về

#### Scenario: Yêu cầu status DELETED
- **WHEN** user gọi danh sách thường với `status=DELETED`
- **THEN** API trả 400

#### Scenario: Phân trang sai
- **WHEN** `items_per_page=101`
- **THEN** API trả 400

### Requirement: Tìm kiếm theo tên
Tham số `search` MUST tìm chuỗi con trong `name`, không phân biệt hoa thường và dấu, kết hợp được với lọc status và phân trang.

#### Scenario: Gõ không dấu
- **WHEN** user gọi `search=huong dan`
- **THEN** category "Hướng dẫn sử dụng" có trong kết quả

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

### Requirement: Thùng rác
Hệ thống MUST cung cấp danh sách riêng các category `DELETED`, có phân trang và search như danh sách thường, xếp theo thời điểm xóa mới nhất.

#### Scenario: Xem thùng rác
- **WHEN** user có `category.trash.read` gọi thùng rác
- **THEN** chỉ category `DELETED` của tenant được trả về

### Requirement: Khôi phục theo lô
Hệ thống MUST khôi phục các category `DELETED` được chọn (1–100) về `PRIVATE`, bỏ qua ID khác, và trả số bản ghi đã khôi phục. Nếu bất kỳ bản ghi nào bị trùng tên hoặc slug thì MUST NOT khôi phục bản ghi nào trong lô.

#### Scenario: Khôi phục category từng công khai
- **WHEN** category `PUBLIC` bị xóa mềm rồi được khôi phục
- **THEN** category có status `PRIVATE`

#### Scenario: Trùng với category đang dùng
- **WHEN** một category trong lô trùng tên với category đang dùng
- **THEN** API trả 409 và cả lô vẫn trong thùng rác

#### Scenario: Hai bản trong lô trùng nhau
- **WHEN** lô có hai category `DELETED` cùng tên
- **THEN** API trả 409 và cả hai vẫn trong thùng rác

### Requirement: Xóa vĩnh viễn theo lô
Hệ thống MUST xóa hẳn các category `DELETED` được chọn (1–100), bỏ qua ID khác, và trả số bản ghi đã xóa. Mọi section của các category đó MUST bị xóa vĩnh viễn trong cùng thao tác; nếu một bước lỗi thì không có gì bị xóa. `count` chỉ tính category.

#### Scenario: Lô có category đang dùng
- **WHEN** lô gồm một category `DELETED` và một category `PUBLIC`
- **THEN** chỉ category `DELETED` bị xóa và `count` là 1

#### Scenario: Category còn section trong thùng rác
- **WHEN** user xóa vĩnh viễn category `DELETED` có ba section `DELETED`
- **THEN** category và cả ba section biến mất hẳn và `count` là 1

### Requirement: Sắp xếp thứ tự hiển thị
Hệ thống MUST nhận `orderedIds` (1–100 ID không lặp) và gán lại các vị trí mà những category đó đang giữ theo đúng thứ tự gửi lên. Category tạo mới hoặc khôi phục MUST nằm cuối thứ tự hiển thị. Sắp xếp là một lần cập nhật: các category được gửi lên MUST đứng đầu danh sách quản trị.

#### Scenario: Đổi thứ tự
- **WHEN** thứ tự hiện tại là A, B, C và client gửi `[C, A, B]`
- **THEN** `position` của C, A, B tăng dần theo thứ tự đó và đầu danh sách quản trị là C, A, B

#### Scenario: Có ID không hợp lệ
- **WHEN** `orderedIds` chứa ID đã xóa hoặc thuộc tenant khác
- **THEN** API trả 404 và không vị trí nào đổi
