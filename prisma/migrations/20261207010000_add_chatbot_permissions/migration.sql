BEGIN;

-- No email invitation flow: user.invite becomes user.create.
-- The new row uses a temporary display_order because the column is unique.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('user.create', 'Tạo người dùng', 'Tạo tài khoản người dùng Helpcenter', 'user', -20);

UPDATE "package_permissions" SET "permission_code" = 'user.create'
  WHERE "permission_code" = 'user.invite';

DELETE FROM "system_permissions" WHERE "code" = 'user.invite';

UPDATE "system_permissions" SET "display_order" = 20 WHERE "code" = 'user.create';

-- Placeholder permissions: the chatbot features are not implemented yet.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('chatbot.settings.view', 'Xem cấu hình chatbot', 'Xem thiết lập của chatbot AI', 'chatbot', 370),
  ('chatbot.settings.update', 'Cập nhật cấu hình chatbot', 'Bật, tắt và thay đổi thiết lập chatbot AI', 'chatbot', 380),
  ('chatbot.knowledge.manage', 'Quản lý nguồn kiến thức chatbot', 'Chọn nội dung chatbot AI được dùng để trả lời', 'chatbot', 390),
  ('chatbot.conversation.read', 'Xem lịch sử hội thoại', 'Xem các cuộc hội thoại với chatbot AI', 'chatbot', 400),
  ('chatbot.conversation.delete', 'Xóa lịch sử hội thoại', 'Xóa các cuộc hội thoại với chatbot AI', 'chatbot', 410),
  ('chatbot.analytics.read', 'Xem thống kê chatbot', 'Xem số liệu sử dụng và hiệu quả trả lời của chatbot AI', 'chatbot', 420);

COMMIT;
