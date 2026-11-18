ALTER TABLE "tenant_registrations"
  ADD COLUMN "started_at" TIMESTAMPTZ(6),
  ADD COLUMN "ended_at" TIMESTAMPTZ(6);

ALTER TABLE "tenant_registrations"
  ADD CONSTRAINT "tenant_registrations_activation_dates_check"
  CHECK (
    ("status" = 'PENDING' AND "started_at" IS NULL AND "ended_at" IS NULL)
    OR
    ("status" = 'ACTIVE' AND "started_at" IS NOT NULL AND "ended_at" IS NOT NULL AND "started_at" <= "ended_at")
  );

CREATE TABLE "tenant_permissions" (
  "tenant_id" UUID NOT NULL,
  "permission_code" VARCHAR(100) NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "description" TEXT NOT NULL,
  "group_code" VARCHAR(40) NOT NULL,
  "display_order" INTEGER NOT NULL,
  CONSTRAINT "tenant_permissions_pkey" PRIMARY KEY ("tenant_id", "permission_code")
);

ALTER TABLE "tenant_permissions"
  ADD CONSTRAINT "tenant_permissions_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
