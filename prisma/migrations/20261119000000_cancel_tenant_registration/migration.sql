ALTER TYPE "tenant_registration_status" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE "tenant_registrations" ADD COLUMN "cancelled_at" TIMESTAMPTZ(6);

ALTER TABLE "tenant_registrations" DROP CONSTRAINT "tenant_registrations_activation_dates_check";
ALTER TABLE "tenant_registrations" ADD CONSTRAINT "tenant_registrations_activation_dates_check"
CHECK (
  ("status"::text = 'PENDING' AND "started_at" IS NULL AND "ended_at" IS NULL)
  OR ("status"::text = 'ACTIVE' AND "started_at" IS NOT NULL AND "ended_at" IS NOT NULL AND "started_at" <= "ended_at")
  OR ("status"::text = 'CANCELLED' AND (("started_at" IS NULL AND "ended_at" IS NULL) OR ("started_at" IS NOT NULL AND "ended_at" IS NOT NULL AND "started_at" <= "ended_at")))
);
