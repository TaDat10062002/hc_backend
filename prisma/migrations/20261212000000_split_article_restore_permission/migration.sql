BEGIN;

-- article.restore becomes article.restore.own and article.restore.all.
-- The .own row uses a temporary display_order because the column is unique.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('article.restore.own', 'Khôi phục bài viết của mình', 'Mục quyền khôi phục bài viết đã xóa mềm do mình sở hữu', 'article', -240),
  ('article.restore.all', 'Khôi phục mọi bài viết', 'Mục quyền khôi phục tất cả bài viết đã xóa mềm', 'article', 245);

-- article.restore covered every article, so existing holders receive both new codes.
INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT p."package_id", s."code"
  FROM "package_permissions" p
  CROSS JOIN "system_permissions" s
  WHERE p."permission_code" = 'article.restore'
    AND s."code" IN ('article.restore.own', 'article.restore.all');

DELETE FROM "package_permissions" WHERE "permission_code" = 'article.restore';
DELETE FROM "system_permissions" WHERE "code" = 'article.restore';

UPDATE "system_permissions" SET "display_order" = 240 WHERE "code" = 'article.restore.own';

INSERT INTO "tenant_permissions" ("tenant_id", "permission_code", "name", "description", "group_code", "display_order")
  SELECT t."tenant_id", s."code", s."name", s."description", s."group_code", s."display_order"
  FROM "tenant_permissions" t
  CROSS JOIN "system_permissions" s
  WHERE t."permission_code" = 'article.restore'
    AND s."code" IN ('article.restore.own', 'article.restore.all');

DELETE FROM "tenant_permissions" WHERE "permission_code" = 'article.restore';

INSERT INTO "role_permissions" ("role_id", "code")
  SELECT r."role_id", s."code"
  FROM "role_permissions" r
  CROSS JOIN "system_permissions" s
  WHERE r."code" = 'article.restore'
    AND s."code" IN ('article.restore.own', 'article.restore.all');

DELETE FROM "role_permissions" WHERE "code" = 'article.restore';

COMMIT;
