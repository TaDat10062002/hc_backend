import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { SectionErrorCode, sectionError } from './errors/section-errors.js';

type Tx = Prisma.TransactionClient;

const actor = { select: { id: true, name: true } } as const;

export const sectionSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  status: true,
  created_at: true,
  updated_at: true,
  category: { select: { id: true, name: true, status: true } },
  creator: actor,
  updater: actor,
  deleter: actor,
} as const;

export type SectionRow = Prisma.sectionsGetPayload<{
  select: typeof sectionSelect;
}>;

const uuids = (ids: string[]) =>
  Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));

const notFound = () =>
  sectionError(SectionErrorCode.NOT_FOUND, 'Section not found.', 404);

const notAllowed = () =>
  sectionError(
    SectionErrorCode.STATUS_NOT_ALLOWED,
    'Section status does not allow this operation.',
    409,
  );

@Injectable()
export class SectionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Writes of one tenant run one at a time, so duplicate checks stay correct
  // and cannot interleave with a category being deleted.
  private write<T>(tenantId: string, work: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
      return work(tx);
    });
  }

  findById(tenantId: string, id: string) {
    return this.prisma.sections.findFirst({
      where: { id, tenant_id: tenantId },
      select: sectionSelect,
    });
  }

  list(
    tenantId: string,
    page: number,
    limit: number,
    status: 'PUBLIC' | 'PRIVATE' | 'DELETED' | undefined,
    search: string | undefined,
    categoryId: string | undefined,
  ) {
    const where: Prisma.sectionsWhereInput = {
      tenant_id: tenantId,
      status: status ?? { not: 'DELETED' },
      ...(categoryId ? { category_id: categoryId } : {}),
      // Prisma leaves LIKE wildcards as they are, so escape them here.
      ...(search
        ? { name_search: { contains: search.replace(/[\\%_]/g, '\\$&') } }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.sections.findMany({
        where,
        select: sectionSelect,
        orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.sections.count({ where }),
    ]);
  }

  create(
    tenantId: string,
    data: Omit<Prisma.sectionsUncheckedCreateInput, 'tenant_id'>,
  ) {
    return this.write(tenantId, async (tx) => {
      await this.assertCategoryActive(tx, tenantId, data.category_id);
      await this.assertUnique(tx, tenantId, data.category_id, data);
      return tx.sections.create({
        data: { ...data, tenant_id: tenantId },
        select: sectionSelect,
      });
    });
  }

  update(
    tenantId: string,
    id: string,
    data: Prisma.sectionsUncheckedUpdateInput & {
      name?: string;
      slug?: string;
    },
  ) {
    return this.write(tenantId, async (tx) => {
      const current = await tx.sections.findFirst({
        where: { id, tenant_id: tenantId },
        select: { status: true, category_id: true },
      });
      if (!current) throw notFound();
      if (current.status === 'DELETED') throw notAllowed();
      await this.assertUnique(tx, tenantId, current.category_id, data, id);
      return tx.sections.update({
        where: { id },
        data,
        select: sectionSelect,
      });
    });
  }

  // Name and slug are checked against the destination category before moving.
  move(
    tenantId: string,
    id: string,
    categoryId: string,
    actorId: string,
    now: Date,
  ) {
    return this.write(tenantId, async (tx) => {
      const current = await tx.sections.findFirst({
        where: { id, tenant_id: tenantId },
        select: { status: true, category_id: true, name: true, slug: true },
      });
      if (!current) throw notFound();
      if (current.status === 'DELETED') throw notAllowed();
      if (current.category_id === categoryId)
        throw sectionError(
          SectionErrorCode.SAME_CATEGORY,
          'Section is already in this category.',
          400,
        );
      await this.assertCategoryActive(tx, tenantId, categoryId);
      await this.assertUnique(tx, tenantId, categoryId, current);
      return tx.sections.update({
        where: { id },
        data: { category_id: categoryId, updated_by: actorId, updated_at: now },
        select: sectionSelect,
      });
    });
  }

  softDelete(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.prisma.sections.updateMany({
      where: {
        tenant_id: tenantId,
        id: { in: ids },
        status: { not: 'DELETED' },
      },
      data: {
        status: 'DELETED',
        updated_at: now,
        updated_by: actorId,
        deleted_by: actorId,
      },
    });
  }

  // Restores as PRIVATE. A deleted parent category or one duplicate restores nothing.
  restore(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.write(tenantId, async (tx) => {
      const rows = await tx.sections.findMany({
        where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
        select: {
          id: true,
          category_id: true,
          category: { select: { status: true } },
        },
      });
      if (!rows.length) return { count: 0 };
      if (rows.some((row) => row.category.status === 'DELETED'))
        throw sectionError(
          SectionErrorCode.CATEGORY_DELETED,
          'Category is deleted.',
          409,
        );
      const restored = rows.map((row) => row.id);
      const conflicts = await this.findRestoreConflicts(
        tx,
        tenantId,
        [...new Set(rows.map((row) => row.category_id))],
        restored,
      );
      if (conflicts.name)
        throw sectionError(
          SectionErrorCode.NAME_ALREADY_EXISTS,
          'Section name already exists.',
          409,
        );
      if (conflicts.slug)
        throw sectionError(
          SectionErrorCode.SLUG_ALREADY_EXISTS,
          'Section slug already exists.',
          409,
        );
      return tx.sections.updateMany({
        where: { tenant_id: tenantId, id: { in: restored } },
        data: {
          status: 'PRIVATE',
          deleted_by: null,
          updated_by: actorId,
          updated_at: now,
        },
      });
    });
  }

  purgeMany(tenantId: string, ids: string[]) {
    return this.prisma.sections.deleteMany({
      where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
    });
  }

  // One section: only a deleted one can be removed for good.
  async purge(tenantId: string, id: string) {
    const result = await this.purgeMany(tenantId, [id]);
    if (result.count === 0) throw notFound();
    return result;
  }

  private async assertCategoryActive(
    tx: Tx,
    tenantId: string,
    categoryId: string,
  ) {
    const category = await tx.categories.findFirst({
      where: { id: categoryId, tenant_id: tenantId },
      select: { status: true },
    });
    if (!category)
      throw sectionError(
        SectionErrorCode.CATEGORY_NOT_FOUND,
        'Category not found.',
        404,
      );
    if (category.status === 'DELETED')
      throw sectionError(
        SectionErrorCode.CATEGORY_DELETED,
        'Category is deleted.',
        409,
      );
  }

  private async assertUnique(
    tx: Tx,
    tenantId: string,
    categoryId: string,
    data: { name?: unknown; slug?: unknown },
    excludeId?: string,
  ) {
    if (
      typeof data.name === 'string' &&
      (await this.isNameTaken(tx, tenantId, categoryId, data.name, excludeId))
    )
      throw sectionError(
        SectionErrorCode.NAME_ALREADY_EXISTS,
        'Section name already exists.',
        409,
      );
    if (
      typeof data.slug === 'string' &&
      (await this.isSlugTaken(tx, tenantId, categoryId, data.slug, excludeId))
    )
      throw sectionError(
        SectionErrorCode.SLUG_ALREADY_EXISTS,
        'Section slug already exists.',
        409,
      );
  }

  // Compared with lower() to match the unique index.
  private async isNameTaken(
    tx: Tx,
    tenantId: string,
    categoryId: string,
    name: string,
    excludeId?: string,
  ) {
    const rows = await tx.$queryRaw<unknown[]>(Prisma.sql`
      SELECT 1 FROM sections
      WHERE tenant_id = ${tenantId}::uuid AND category_id = ${categoryId}::uuid
        AND status <> 'DELETED' AND lower(name) = lower(${name})
        ${excludeId ? Prisma.sql`AND id <> ${excludeId}::uuid` : Prisma.empty}
      LIMIT 1`);
    return rows.length > 0;
  }

  private async isSlugTaken(
    tx: Tx,
    tenantId: string,
    categoryId: string,
    slug: string,
    excludeId?: string,
  ) {
    const row = await tx.sections.findFirst({
      where: {
        tenant_id: tenantId,
        category_id: categoryId,
        slug,
        status: { not: 'DELETED' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    return row !== null;
  }

  // Whether restoring these rows would leave two live rows of one category with one name or slug.
  private async findRestoreConflicts(
    tx: Tx,
    tenantId: string,
    categoryIds: string[],
    ids: string[],
  ) {
    const [result] = await tx.$queryRaw<{ name: boolean; slug: boolean }[]>(
      Prisma.sql`
      WITH live AS (
        SELECT category_id, name, slug FROM sections
        WHERE tenant_id = ${tenantId}::uuid
          AND category_id IN (${uuids(categoryIds)})
          AND (status <> 'DELETED' OR id IN (${uuids(ids)}))
      )
      SELECT
        EXISTS (SELECT 1 FROM live GROUP BY category_id, lower(name) HAVING count(*) > 1) AS name,
        EXISTS (SELECT 1 FROM live GROUP BY category_id, slug HAVING count(*) > 1) AS slug`,
    );
    return result;
  }
}
