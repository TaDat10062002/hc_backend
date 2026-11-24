/*
  Warnings:

  - A unique constraint covering the columns `[tenant_id]` on the table `users` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "users_one_active_admin_per_tenant";

-- CreateIndex
CREATE UNIQUE INDEX "users_one_active_admin_per_tenant" ON "users"("tenant_id") WHERE ((tenant_id IS NOT NULL) AND (status = 'ACTIVE'::user_status) AND (role_id = 'c920de39-5648-44f0-93c6-1dc72f818d43'::uuid));
