INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('user.update', 'Sửa người dùng', 'Cập nhật thông tin người dùng', 'user', 41),
  ('user.delete', 'Xóa mềm người dùng', 'Xóa mềm tài khoản người dùng', 'user', 42),
  ('user.restore', 'Khôi phục người dùng', 'Khôi phục tài khoản người dùng đã xóa mềm', 'user', 43),
  ('user.reset_password', 'Đặt lại mật khẩu người dùng', 'Đặt mật khẩu mới cho người dùng', 'user', 44),
  ('role.read', 'Xem vai trò', 'Xem danh sách vai trò và quyền của vai trò', 'role', 45),
  ('role.create', 'Tạo vai trò', 'Tạo vai trò mới', 'role', 46),
  ('role.update', 'Sửa vai trò', 'Cập nhật vai trò và quyền của vai trò', 'role', 47),
  ('role.delete', 'Xóa vai trò', 'Xóa vai trò không còn sử dụng', 'role', 48),
  ('role.assign', 'Gán vai trò', 'Gán hoặc gỡ vai trò của người dùng', 'role', 49),
  ('media.update', 'Sửa thông tin media', 'Cập nhật tên và mô tả thay thế của tệp media', 'media', 315);
