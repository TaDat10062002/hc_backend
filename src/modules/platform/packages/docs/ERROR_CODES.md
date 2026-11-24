# Mã lỗi quản lý package

Response lỗi nghiệp vụ giữ nguyên HTTP status, `message` và các trường hiện có, đồng thời bổ sung `code` ở cấp cao nhất theo mẫu module auth:

```json
{
  "success": false,
  "data": null,
  "message": "Package code already exists.",
  "code": "PACKAGE_CODE_ALREADY_EXISTS"
}
```

| Code | HTTP | Ý nghĩa | Thao tác có thể phát sinh |
| --- | --- | --- | --- |
| `PACKAGE_CODE_ALREADY_EXISTS` | 409 | Mã gói sau chuẩn hóa đã tồn tại. | Tạo, cập nhật nội dung gói. |
| `PACKAGE_PERMISSION_NOT_FOUND` | 400 | Một hoặc nhiều mã quyền không tồn tại, kể cả khi lỗi FK phát sinh trong thao tác tạo/cập nhật. | Tạo, cập nhật nội dung gói. |
| `PACKAGE_INVALID_PAGINATION` | 400 | `page`/`limit` không phải số nguyên an toàn, `limit > 100` hoặc độ lệch phân trang vượt giới hạn số nguyên an toàn theo kiểm tra tại service. | Xem danh sách gói. |
| `PACKAGE_NOT_FOUND` | 404 | Không tìm thấy gói. | Xem chi tiết, cập nhật nội dung, đổi trạng thái, xóa một gói. |
| `PACKAGE_IN_USE` | 409 | Gói có đăng ký tenant nên không thể ngừng hoạt động, hoặc thao tác xóa gặp lỗi FK do đăng ký tham chiếu. | Ngừng hoạt động, xóa một gói, xóa hàng loạt. |
| `PACKAGE_UPDATE_NOT_ALLOWED` | 409 | Gói không thỏa điều kiện INACTIVE và không có đăng ký tham chiếu để sửa nội dung. | Cập nhật nội dung gói. |
| `PACKAGE_DELETE_NOT_ALLOWED` | 409 | Gói vẫn tồn tại nhưng không đủ điều kiện xóa đơn theo logic hiện có. | Xóa một gói. |
| `PACKAGE_CONCURRENT_MODIFICATION` | 409 | Gói bị thay đổi đồng thời; thao tác bị từ chối theo cơ chế hiện có. | Cập nhật nội dung, đổi trạng thái gói. |

Frontend sẽ bổ sung ánh xạ thông báo thân thiện theo `code` ở đợt sau, không phụ thuộc vào nội dung `message`. Phần cập nhật này chỉ thực hiện trên BE.

- Validation DTO vẫn trả lỗi trường trong `data.errors` và không có mã package. Ví dụ, mã quyền lặp trong request là lỗi validation, không phải `PACKAGE_PERMISSION_NOT_FOUND`.
- `PACKAGE_INVALID_PAGINATION` chỉ áp dụng cho nhánh service; lỗi định dạng query do DTO từ chối vẫn là lỗi validation. Lỗi UUID và lỗi truy cập 401/403 giữ nguyên cơ chế hiện có, không có mã package.
- Mã phụ thuộc vào nhánh xử lý hiện có. Xóa đơn bị chặn và gói vẫn tồn tại trả `PACKAGE_DELETE_NOT_ALLOWED`; lỗi FK khi xóa trả `PACKAGE_IN_USE`. Không thêm truy vấn để tách riêng nguyên nhân ACTIVE và có đăng ký.
- Xóa hàng loạt vẫn bỏ qua ID thiếu, gói ACTIVE hoặc có đăng ký và trả thành công cùng `count`, kể cả 0. Chỉ nhánh lỗi FK hiện có mới trả `PACKAGE_IN_USE`.
- Response thành công và lỗi hệ thống không được bổ sung mã package. Lỗi 5xx tiếp tục trả thông báo chung, không công khai mã Prisma hoặc chi tiết nội bộ.
- Các điều kiện nghiệp vụ, thứ tự kiểm tra, HTTP status, message, transaction, cache và hành vi thao tác gói giữ nguyên.
