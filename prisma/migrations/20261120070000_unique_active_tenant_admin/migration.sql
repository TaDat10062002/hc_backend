BEGIN;

-- Chặn ghi trong lúc kiểm tra dữ liệu và tạo index để không có khoảng đua.
LOCK TABLE "roles" IN SHARE MODE;
LOCK TABLE "users" IN SHARE MODE;

DO $$
DECLARE
  admin_role_id UUID;
  conflicting_tenants TEXT;
BEGIN
  SELECT "id" INTO admin_role_id FROM "roles" WHERE "code" = 'ADMIN';
  IF admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Không tìm thấy role ADMIN; migration không thay đổi dữ liệu';
  END IF;

  SELECT string_agg(conflicts.tenant_id::TEXT, ', ' ORDER BY conflicts.tenant_id)
  INTO conflicting_tenants
  FROM (
    SELECT "tenant_id"
    FROM "users"
    WHERE "tenant_id" IS NOT NULL
      AND "status" = 'ACTIVE'
      AND "role_id" = admin_role_id
    GROUP BY "tenant_id"
    HAVING count(*) > 1
  ) AS conflicts;

  IF conflicting_tenants IS NOT NULL THEN
    RAISE EXCEPTION 'Tenant có nhiều ADMIN ACTIVE: %. Cần xử lý dữ liệu bằng quyết định vận hành trước khi chạy lại migration', conflicting_tenants;
  END IF;

  EXECUTE format(
    'CREATE UNIQUE INDEX "users_one_active_admin_per_tenant" ON "users" ("tenant_id") WHERE "tenant_id" IS NOT NULL AND "status" = ''ACTIVE'' AND "role_id" = %L::uuid',
    admin_role_id
  );
END $$;

COMMIT;
