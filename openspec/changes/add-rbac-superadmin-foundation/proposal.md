# Đề xuất

## Lý do

Helpcenter cần một tài khoản superadmin ban đầu và cấu trúc lưu role, quyền để bổ sung chức năng phân quyền về sau. Hiện role được lưu bằng enum trên người dùng, chưa có danh mục quyền hay quan hệ role–quyền.

## Thay đổi

- Tạo cấu trúc lưu role, permission và quan hệ giữa chúng; giữ khả năng người dùng chưa có role.
- Chuyển role hiện hữu sang cấu trúc mới mà không tự nâng quyền và giữ tương thích dữ liệu danh tính đăng nhập.
- Cung cấp quy trình tạo một tài khoản `SUPERADMIN` được chỉ định rõ, dùng mật khẩu băm và cấu hình do người vận hành cung cấp; không đưa thông tin đăng nhập vào mã nguồn.
- Chưa định nghĩa quyền nghiệp vụ cụ thể, giao diện quản lý role hay áp dụng kiểm tra quyền cho các chức năng. Quy tắc toàn quyền của superadmin cần được thực thi trong change phân quyền tiếp theo.

## Năng lực

### Năng lực mới

- `role-permission-foundation`: Lưu trữ role, quyền và việc cấp role, cùng quy trình khởi tạo tài khoản superadmin.

### Năng lực thay đổi

- Không có spec chính thức hiện hữu; change `add-tenant-session-auth` đang triển khai cần được đối chiếu để bảo toàn hợp đồng danh tính.

## Ảnh hưởng

- Prisma schema, migration PostgreSQL, quy trình khởi tạo tài khoản, tài liệu vận hành và truy vấn danh tính auth.
- Database hiện hữu có thể cần baseline và rà soát ràng buộc/RLS trước migration. Không thêm dependency.
