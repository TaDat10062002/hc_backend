-- Free activation has no period. Package changes preserve the existing period.
-- Enforce package-specific input in the activation transaction; keep dates paired.
ALTER TABLE "tenant_registrations"
DROP CONSTRAINT "tenant_registrations_activation_dates_check";

ALTER TABLE "tenant_registrations"
ADD CONSTRAINT "tenant_registrations_activation_dates_check"
CHECK (
  ("status"::text = 'PENDING' AND "started_at" IS NULL AND "ended_at" IS NULL)
  OR (
    "status"::text = 'ACTIVE'
    AND (
      ("started_at" IS NULL AND "ended_at" IS NULL)
      OR ("started_at" IS NOT NULL AND "ended_at" IS NOT NULL AND "started_at" <= "ended_at")
    )
  )
);
