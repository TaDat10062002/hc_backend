BEGIN;

CREATE TYPE "section_status" AS ENUM ('PUBLIC', 'PRIVATE', 'DELETED');

CREATE TABLE "sections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "tenant_id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "name_search" VARCHAR(150) NOT NULL,
  "slug" VARCHAR(180) NOT NULL,
  "description" VARCHAR(1000),
  "status" "section_status" NOT NULL DEFAULT 'PRIVATE',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by" UUID NOT NULL,
  "updated_by" UUID NOT NULL,
  "deleted_by" UUID,
  CONSTRAINT "sections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sections_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  -- Composite key: a section can only point to a category of the same tenant.
  CONSTRAINT "sections_tenant_category_fkey"
    FOREIGN KEY ("tenant_id", "category_id") REFERENCES "categories"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "sections_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "sections_updated_by_fkey"
    FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "sections_deleted_by_fkey"
    FOREIGN KEY ("deleted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE UNIQUE INDEX "sections_tenant_id_id_key" ON "sections"("tenant_id", "id");

-- Name and slug are unique inside one category; deleted sections do not reserve them.
CREATE UNIQUE INDEX "sections_category_name_unique"
  ON "sections"("category_id", lower("name")) WHERE "status" <> 'DELETED';
CREATE UNIQUE INDEX "sections_category_slug_unique"
  ON "sections"("category_id", "slug") WHERE "status" <> 'DELETED';

CREATE INDEX "sections_tenant_updated_at_idx"
  ON "sections"("tenant_id", "updated_at" DESC, "id");
CREATE INDEX "sections_tenant_category_idx"
  ON "sections"("tenant_id", "category_id");

ALTER TABLE "sections" ENABLE ROW LEVEL SECURITY;

COMMIT;
