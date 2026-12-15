BEGIN;

-- article.move becomes article.move.own and article.move.all.
-- The .own row uses a temporary display_order because the column is unique.
INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('article.move.own', 'Chuyển bài viết của mình sang section khác', 'Chọn section đích để chuyển bài viết do mình sở hữu', 'article', -255),
  ('article.move.all', 'Chuyển mọi bài viết sang section khác', 'Chọn section đích để chuyển bất kỳ bài viết nào', 'article', 256);

-- article.move covered every article, so existing holders receive both new codes.
INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT p."package_id", s."code"
  FROM "package_permissions" p
  CROSS JOIN "system_permissions" s
  WHERE p."permission_code" = 'article.move'
    AND s."code" IN ('article.move.own', 'article.move.all');

DELETE FROM "package_permissions" WHERE "permission_code" = 'article.move';
DELETE FROM "system_permissions" WHERE "code" = 'article.move';

UPDATE "system_permissions" SET "display_order" = 255 WHERE "code" = 'article.move.own';

INSERT INTO "tenant_permissions" ("tenant_id", "permission_code", "name", "description", "group_code", "display_order")
  SELECT t."tenant_id", s."code", s."name", s."description", s."group_code", s."display_order"
  FROM "tenant_permissions" t
  CROSS JOIN "system_permissions" s
  WHERE t."permission_code" = 'article.move'
    AND s."code" IN ('article.move.own', 'article.move.all');

DELETE FROM "tenant_permissions" WHERE "permission_code" = 'article.move';

INSERT INTO "role_permissions" ("role_id", "code")
  SELECT r."role_id", s."code"
  FROM "role_permissions" r
  CROSS JOIN "system_permissions" s
  WHERE r."code" = 'article.move'
    AND s."code" IN ('article.move.own', 'article.move.all');

DELETE FROM "role_permissions" WHERE "code" = 'article.move';

COMMIT;
