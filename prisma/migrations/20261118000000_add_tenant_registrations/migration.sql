CREATE TYPE "tenant_registration_status" AS ENUM ('PENDING', 'ACTIVE');

CREATE TABLE "tenant_registrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "package_id" UUID NOT NULL,
    "status" "tenant_registration_status" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tenant_registrations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tenant_registrations_tenant_id_key" ON "tenant_registrations"("tenant_id");

ALTER TABLE "tenant_registrations" ADD CONSTRAINT "tenant_registrations_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "tenant_registrations" ADD CONSTRAINT "tenant_registrations_package_id_fkey"
    FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "tenants" WHERE "package_id" IS NOT NULL) THEN
        RAISE EXCEPTION 'Cannot drop tenants.package_id: non-null values exist';
    END IF;
END $$;

ALTER TABLE "tenants" DROP CONSTRAINT "tenants_package_id_fkey";
ALTER TABLE "tenants" DROP COLUMN "package_id";
