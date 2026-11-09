-- Existing users keep a NULL role until an operator explicitly assigns one.
CREATE TYPE "user_role" AS ENUM ('SUPERADMIN', 'ADMIN', 'EDITOR');

ALTER TABLE "users" ADD COLUMN "role" "user_role";
