CREATE TYPE "package_status" AS ENUM ('ACTIVE', 'INACTIVE');

CREATE TABLE "packages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "max_users" INTEGER NOT NULL,
    "status" "package_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "packages_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "packages_max_users_positive" CHECK ("max_users" > 0)
);

CREATE UNIQUE INDEX "packages_code_key" ON "packages"("code");

CREATE TABLE "package_permissions" (
    "package_id" UUID NOT NULL,
    "permission_code" VARCHAR(100) NOT NULL,
    CONSTRAINT "package_permissions_pkey" PRIMARY KEY ("package_id", "permission_code")
);

ALTER TABLE "package_permissions" ADD CONSTRAINT "package_permissions_package_id_fkey"
    FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "package_permissions" ADD CONSTRAINT "package_permissions_permission_code_fkey"
    FOREIGN KEY ("permission_code") REFERENCES "system_permissions"("code") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "tenants" ADD COLUMN "package_id" UUID;

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_package_id_fkey"
    FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
