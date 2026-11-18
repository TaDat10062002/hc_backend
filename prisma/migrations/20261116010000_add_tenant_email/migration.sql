-- Existing tenants need an explicit email backfill before the column can be made NOT NULL.
ALTER TABLE "tenants" ADD COLUMN "email" TEXT;

CREATE UNIQUE INDEX "tenants_email_unique" ON "tenants"("email");

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_email_normalized"
    CHECK ("email" IS NOT NULL AND "email" = lower(btrim("email"))) NOT VALID;
