BEGIN;

-- Free display_order 50 so role.unassign stays inside the role group.
UPDATE "system_permissions" SET "display_order" = 55 WHERE "code" = 'category.read';

INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('role.unassign', 'Gỡ vai trò', 'Gỡ vai trò khỏi người dùng', 'role', 50);

UPDATE "system_permissions" SET "description" = 'Gán vai trò cho người dùng' WHERE "code" = 'role.assign';

-- role.assign used to cover removal too, so packages that have it keep that ability.
INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT "package_id", 'role.unassign' FROM "package_permissions"
  WHERE "permission_code" = 'role.assign';

COMMIT;
