BEGIN;

-- package_permissions references the catalog with ON DELETE RESTRICT.
DELETE FROM "package_permissions"
  WHERE "permission_code" IN ('child_tenant.permissions.read', 'child_tenant.permissions.manage');

DELETE FROM "system_permissions"
  WHERE "code" IN ('child_tenant.permissions.read', 'child_tenant.permissions.manage');

INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('tenant_settings.view', 'Xem cấu hình Helpcenter', 'Xem thông tin cấu hình của Helpcenter', 'settings', 335);

COMMIT;
