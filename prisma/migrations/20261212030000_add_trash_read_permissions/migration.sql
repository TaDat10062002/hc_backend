BEGIN;

-- Viewing the trash gets its own codes, separate from restoring.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('category.trash.read', 'Xem thùng rác category', 'Xem danh sách category đã xóa mềm', 'category', 85),
  ('section.trash.read', 'Xem thùng rác section', 'Xem danh sách section đã xóa mềm', 'section', 135),
  ('article.trash.read.own', 'Xem thùng rác bài viết của mình', 'Xem bài viết đã xóa mềm do mình sở hữu', 'article', 236),
  ('article.trash.read.all', 'Xem thùng rác mọi bài viết', 'Xem tất cả bài viết đã xóa mềm', 'article', 238);

-- Restore used to cover viewing, so existing restore holders receive the matching trash code.
CREATE TEMPORARY TABLE "trash_codes" ("restore_code", "trash_code") ON COMMIT DROP AS VALUES
  ('category.restore', 'category.trash.read'),
  ('section.restore', 'section.trash.read'),
  ('article.restore.own', 'article.trash.read.own'),
  ('article.restore.all', 'article.trash.read.all');

INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT p."package_id", c."trash_code"
  FROM "package_permissions" p
  JOIN "trash_codes" c ON c."restore_code" = p."permission_code";

INSERT INTO "tenant_permissions" ("tenant_id", "permission_code", "name", "description", "group_code", "display_order")
  SELECT t."tenant_id", s."code", s."name", s."description", s."group_code", s."display_order"
  FROM "tenant_permissions" t
  JOIN "trash_codes" c ON c."restore_code" = t."permission_code"
  JOIN "system_permissions" s ON s."code" = c."trash_code";

INSERT INTO "role_permissions" ("role_id", "code")
  SELECT r."role_id", c."trash_code"
  FROM "role_permissions" r
  JOIN "trash_codes" c ON c."restore_code" = r."code";

COMMIT;
