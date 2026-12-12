BEGIN;

-- Viewing the trash is covered by the matching restore permission, so it has no code of its own.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('category.reorder', 'Sắp xếp category', 'Thay đổi thứ tự hiển thị category trên Helpcenter', 'category', 92),
  ('category.purge', 'Xóa vĩnh viễn category', 'Xóa vĩnh viễn và dọn thùng rác category', 'category', 94),
  ('section.reorder', 'Sắp xếp section', 'Thay đổi thứ tự hiển thị section trên Helpcenter', 'section', 146),
  ('section.purge', 'Xóa vĩnh viễn section', 'Xóa vĩnh viễn và dọn thùng rác section', 'section', 147),
  ('article.reorder', 'Sắp xếp bài viết', 'Thay đổi thứ tự hiển thị bài viết trên Helpcenter', 'article', 195),
  ('article.revision.read.own', 'Xem lịch sử bài viết của mình', 'Xem các phiên bản cũ của bài viết do mình sở hữu', 'article', 196),
  ('article.revision.read.all', 'Xem lịch sử mọi bài viết', 'Xem các phiên bản cũ của tất cả bài viết', 'article', 197),
  ('article.revision.restore.own', 'Khôi phục phiên bản bài viết của mình', 'Quay lại phiên bản cũ của bài viết do mình sở hữu', 'article', 198),
  ('article.revision.restore.all', 'Khôi phục phiên bản mọi bài viết', 'Quay lại phiên bản cũ của tất cả bài viết', 'article', 199),
  ('article.purge.own', 'Xóa vĩnh viễn bài viết của mình', 'Xóa vĩnh viễn bài viết trong thùng rác do mình sở hữu', 'article', 232),
  ('article.purge.all', 'Xóa vĩnh viễn mọi bài viết', 'Xóa vĩnh viễn và dọn thùng rác của tất cả bài viết', 'article', 234),
  ('article.change_owner', 'Chuyển quyền sở hữu bài viết', 'Đổi chủ sở hữu của bài viết', 'article', 257);

INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT p."id", s."code"
  FROM "packages" p
  CROSS JOIN "system_permissions" s
  WHERE p."code" IN ('HC_FREE', 'HC_PRO')
    AND (s."code" IN ('category.reorder', 'category.purge', 'section.reorder', 'section.purge', 'article.reorder', 'article.change_owner')
      OR s."code" LIKE 'article.revision.%'
      OR s."code" LIKE 'article.purge.%');

-- Tenants already activated on these packages hold a snapshot, so add the new codes to it.
INSERT INTO "tenant_permissions" ("tenant_id", "permission_code", "name", "description", "group_code", "display_order")
  SELECT r."tenant_id", s."code", s."name", s."description", s."group_code", s."display_order"
  FROM "tenant_registrations" r
  JOIN "packages" p ON p."id" = r."package_id"
  CROSS JOIN "system_permissions" s
  WHERE r."status" = 'ACTIVE'
    AND p."code" IN ('HC_FREE', 'HC_PRO')
    AND (s."code" IN ('category.reorder', 'category.purge', 'section.reorder', 'section.purge', 'article.reorder', 'article.change_owner')
      OR s."code" LIKE 'article.revision.%'
      OR s."code" LIKE 'article.purge.%');

COMMIT;
