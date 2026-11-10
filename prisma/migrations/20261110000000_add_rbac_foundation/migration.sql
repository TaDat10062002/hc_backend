BEGIN;

CREATE TABLE "roles" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

CREATE TABLE "permissions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

CREATE TABLE "role_permissions" (
  "role_id" UUID NOT NULL,
  "permission_id" UUID NOT NULL,
  CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_id"),
  CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

INSERT INTO "roles" ("code", "name") VALUES
  ('SUPERADMIN', 'Superadmin'), ('ADMIN', 'Admin'), ('EDITOR', 'Editor');

ALTER TABLE "users" ADD COLUMN "role_id" UUID;
UPDATE "users" SET "role_id" = "roles"."id"
FROM "roles" WHERE "users"."role"::text = "roles"."code";

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "users" WHERE ("role" IS NULL) <> ("role_id" IS NULL)) THEN
    RAISE EXCEPTION 'Role migration could not preserve all existing users';
  END IF;
END $$;

ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey"
  FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "users" DROP COLUMN "role";
DROP TYPE "user_role";
COMMIT;
