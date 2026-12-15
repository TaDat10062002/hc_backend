-- DropIndex
DROP INDEX "sections_category_slug_unique";

-- RenameForeignKey
ALTER TABLE "sections" RENAME CONSTRAINT "sections_tenant_category_fkey" TO "sections_tenant_id_category_id_fkey";
