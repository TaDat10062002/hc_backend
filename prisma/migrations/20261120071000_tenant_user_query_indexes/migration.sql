CREATE INDEX "users_tenant_id_status_idx" ON "users" ("tenant_id", "status");
CREATE INDEX "users_created_at_id_idx" ON "users" ("created_at" DESC, "id" DESC);
CREATE INDEX "tenants_active_created_at_id_idx" ON "tenants" ("created_at" DESC, "id" DESC)
  WHERE "status" = 'ACTIVE';
