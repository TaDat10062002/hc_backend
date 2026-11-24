BEGIN;

-- Existing system roles retain their IDs and all users retain their role_id.
ALTER TABLE "roles"
  ADD COLUMN "tenant_id" UUID,
  ADD COLUMN "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "roles"
  ADD CONSTRAINT "roles_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  ADD CONSTRAINT "roles_tenant_code_check"
    CHECK (
      "tenant_id" IS NULL OR (
        "code" ~ '^[A-Z][A-Z0-9_]{0,99}$'
        AND "code" NOT IN ('SUPERADMIN', 'ADMIN')
      )
    );

-- Create both replacement constraints before removing the old global index.
CREATE UNIQUE INDEX "roles_tenant_id_code_key" ON "roles"("tenant_id", "code");
CREATE UNIQUE INDEX "roles_system_code_unique" ON "roles"("code") WHERE "tenant_id" IS NULL;
CREATE INDEX "roles_tenant_created_at_id_idx"
  ON "roles"("tenant_id", "created_at" DESC, "id" DESC);
DROP INDEX "roles_code_key";

CREATE TABLE "role_permissions" (
  "role_id" UUID NOT NULL,
  "code" VARCHAR(100) NOT NULL,
  CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "code"),
  CONSTRAINT "role_permissions_role_id_fkey"
    FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE NO ACTION
);

-- Every user reference, including INACTIVE and DELETED users, must block role deletion.
CREATE INDEX "users_role_id_idx" ON "users"("role_id");

COMMIT;
