BEGIN;

CREATE TYPE "category_status" AS ENUM ('PUBLIC', 'PRIVATE', 'DELETED');

CREATE TABLE "categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "name_search" VARCHAR(150) NOT NULL,
  "slug" VARCHAR(180) NOT NULL,
  "description" VARCHAR(1000),
  "icon" VARCHAR(64),
  "status" "category_status" NOT NULL DEFAULT 'PRIVATE',
  "position" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  "deleted_by" UUID,
  CONSTRAINT "categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "categories_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "categories_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "categories_updated_by_fkey"
    FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "categories_deleted_by_fkey"
    FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "categories_tenant_id_id_key" ON "categories"("tenant_id", "id");

-- Deleted categories do not reserve their name or slug.
CREATE UNIQUE INDEX "categories_tenant_name_unique"
  ON "categories"("tenant_id", lower("name")) WHERE "status" <> 'DELETED';
CREATE UNIQUE INDEX "categories_tenant_slug_unique"
  ON "categories"("tenant_id", "slug") WHERE "status" <> 'DELETED';

CREATE INDEX "categories_tenant_updated_at_idx"
  ON "categories"("tenant_id", "updated_at" DESC, "position", "id");
CREATE INDEX "categories_tenant_id_position_idx" ON "categories"("tenant_id", "position");

ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;

COMMIT;
