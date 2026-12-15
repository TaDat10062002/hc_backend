BEGIN;

-- Sắp xếp section và bài viết không còn là quyền riêng; gỡ khỏi catalog và mọi nơi đã gán.
DELETE FROM "role_permissions" WHERE "code" IN ('section.reorder', 'article.reorder');
DELETE FROM "tenant_permissions" WHERE "permission_code" IN ('section.reorder', 'article.reorder');
DELETE FROM "package_permissions" WHERE "permission_code" IN ('section.reorder', 'article.reorder');
DELETE FROM "system_permissions" WHERE "code" IN ('section.reorder', 'article.reorder');

COMMIT;
