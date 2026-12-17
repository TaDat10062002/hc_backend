BEGIN;

INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
  ('dashboard.read', 'Xem dashboard', 'Xem trang tổng quan số liệu của Helpcenter', 'dashboard', -30);

INSERT INTO "package_permissions" ("package_id", "permission_code")
  SELECT p."id", 'dashboard.read'
  FROM "packages" p
  WHERE p."code" IN ('HC_FREE', 'HC_PRO');

-- Tenants already activated on these packages hold a snapshot, so add the new code to it.
INSERT INTO "tenant_permissions" ("tenant_id", "permission_code", "name", "description", "group_code", "display_order")
  SELECT t."id", s."code", s."name", s."description", s."group_code", s."display_order"
  FROM "tenants" t
  JOIN "system_permissions" s ON s."code" = 'dashboard.read'
  WHERE (
      t."id" IN ('6002874f-5a85-4aae-ad6f-908f39d76d62', '18ba90a5-ce2f-4d2a-9b13-5c0bd109531d')
      OR EXISTS (
        SELECT 1
        FROM "tenant_registrations" r
        JOIN "packages" p ON p."id" = r."package_id"
        WHERE r."tenant_id" = t."id"
          AND r."status" = 'ACTIVE'
          AND p."code" IN ('HC_FREE', 'HC_PRO')
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM "tenant_permissions" tp
      WHERE tp."tenant_id" = t."id" AND tp."permission_code" = s."code"
    );

COMMIT;
