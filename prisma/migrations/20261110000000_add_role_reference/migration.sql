CREATE TABLE "roles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

INSERT INTO "roles" ("code", "name") VALUES
  ('SUPERADMIN', 'Superadmin'),
  ('ADMIN', 'Admin'),
  ('EDITOR', 'Editor');

ALTER TABLE "users" ADD COLUMN "role_id" UUID;

UPDATE "users" SET "role_id" = "roles"."id"
FROM "roles" WHERE "users"."role"::text = "roles"."code";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "users" WHERE ("role" IS NULL) <> ("role_id" IS NULL)
  ) THEN
    RAISE EXCEPTION 'Role migration could not preserve all existing users';
  END IF;
END $$;

ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

CREATE UNIQUE INDEX "users_id_tenant_id_key" ON "users"("id", "tenant_id");

ALTER TABLE "users" DROP COLUMN "role";
DROP TYPE "user_role";
