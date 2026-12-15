import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { CategoryErrorCode, categoryError } from './errors/category-errors.js';

type Tx = Prisma.TransactionClient;

const actor = { select: { id: true, name: true } } as const;

export const categorySelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  icon: true,
  status: true,
  position: true,
  created_at: true,
  updated_at: true,
  creator: actor,
  updater: actor,
  deleter: actor,
} as const;

export type CategoryRow = Prisma.categoriesGetPayload<{
  select: typeof categorySelect;
}>;

const uuids = (ids: string[]) =>
  Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`));

@Injectable()
export class CategoriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  // Writes of one tenant run one at a time, so duplicate checks and positions stay correct.
  private write<T>(tenantId: string, work: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
      return work(tx);
    });
  }

  findById(tenantId: string, id: string) {
    return this.prisma.categories.findFirst({
      where: { id, tenant_id: tenantId },
      select: categorySelect,
    });
  }

  list(
    tenantId: string,
    page: number,
    limit: number,
    status: 'PUBLIC' | 'PRIVATE' | 'DELETED' | undefined,
    search: string | undefined,
  ) {
    const where: Prisma.categoriesWhereInput = {
      tenant_id: tenantId,
      status: status ?? { not: 'DELETED' },
      // Prisma leaves LIKE wildcards as they are, so escape them here.
      ...(search
        ? { name_search: { contains: search.replace(/[\\%_]/g, '\\$&') } }
        : {}),
    };
    return this.prisma.$transaction([
      this.prisma.categories.findMany({
        where,
        select: categorySelect,
        orderBy: [{ updated_at: 'desc' }, { position: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.categories.count({ where }),
    ]);
  }

  create(
    tenantId: string,
    data: Omit<Prisma.categoriesUncheckedCreateInput, 'tenant_id' | 'position'>,
  ) {
    return this.write(tenantId, async (tx) => {
      await this.assertUnique(tx, tenantId, data);
      return tx.categories.create({
        data: {
          ...data,
          tenant_id: tenantId,
          position: await this.nextPosition(tx, tenantId),
        },
        select: categorySelect,
      });
    });
  }

  update(
    tenantId: string,
    id: string,
    data: Prisma.categoriesUncheckedUpdateInput & {
      name?: string;
      slug?: string;
    },
  ) {
    return this.write(tenantId, async (tx) => {
      const current = await tx.categories.findFirst({
        where: { id, tenant_id: tenantId },
        select: { status: true },
      });
      if (!current)
        throw categoryError(
          CategoryErrorCode.NOT_FOUND,
          'Category not found.',
          404,
        );
      if (current.status === 'DELETED')
        throw categoryError(
          CategoryErrorCode.STATUS_NOT_ALLOWED,
          'Category status does not allow this operation.',
          409,
        );
      await this.assertUnique(tx, tenantId, data, id);
      return tx.categories.update({
        where: { id },
        data,
        select: categorySelect,
      });
    });
  }

  // Also moves the live sections of these categories to the trash, so a deleted category never holds a live section.
  softDelete(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.write(tenantId, async (tx) => {
      const live = await tx.categories.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: ids },
          status: { not: 'DELETED' },
        },
        select: { id: true },
      });
      const liveIds = live.map((row) => row.id);
      if (!liveIds.length) return { count: 0 };
      const result = await tx.categories.updateMany({
        where: { tenant_id: tenantId, id: { in: liveIds } },
        data: {
          status: 'DELETED',
          updated_at: now,
          updated_by: actorId,
          deleted_by: actorId,
        },
      });
      // Sections that are already deleted keep their own deleted_by and updated_at.
      await tx.sections.updateMany({
        where: {
          tenant_id: tenantId,
          category_id: { in: liveIds },
          status: { not: 'DELETED' },
        },
        data: {
          status: 'DELETED',
          updated_at: now,
          updated_by: actorId,
          deleted_by: actorId,
        },
      });
      return result;
    });
  }

  // Restores as PRIVATE at the end of the display order; one duplicate restores nothing.
  restore(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.write(tenantId, async (tx) => {
      const rows = await tx.categories.findMany({
        where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
        select: { id: true },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
      });
      if (!rows.length) return { count: 0 };
      const restored = rows.map((row) => row.id);
      const conflicts = await this.findRestoreConflicts(tx, tenantId, restored);
      if (conflicts.name)
        throw categoryError(
          CategoryErrorCode.NAME_ALREADY_EXISTS,
          'Category name already exists.',
          409,
        );
      if (conflicts.slug)
        throw categoryError(
          CategoryErrorCode.SLUG_ALREADY_EXISTS,
          'Category slug already exists.',
          409,
        );
      const firstPosition = await this.nextPosition(tx, tenantId);
      const values = restored.map(
        (id, index) => Prisma.sql`(${id}::uuid, ${firstPosition + index}::int)`,
      );
      const count = await tx.$executeRaw(Prisma.sql`
        UPDATE categories AS c
        SET status = 'PRIVATE', position = v.position, deleted_by = NULL,
            updated_by = ${actorId}::uuid, updated_at = ${now}
        FROM (VALUES ${Prisma.join(values)}) AS v(id, position)
        WHERE c.id = v.id AND c.tenant_id = ${tenantId}::uuid`);
      return { count };
    });
  }

  // Also removes every section of these categories; they are all deleted already.
  purge(tenantId: string, ids: string[]) {
    return this.write(tenantId, async (tx) => {
      const deleted = await tx.categories.findMany({
        where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
        select: { id: true },
      });
      const deletedIds = deleted.map((row) => row.id);
      if (!deletedIds.length) return { count: 0 };
      await tx.sections.deleteMany({
        where: { tenant_id: tenantId, category_id: { in: deletedIds } },
      });
      return tx.categories.deleteMany({
        where: { tenant_id: tenantId, id: { in: deletedIds } },
      });
    });
  }

  // The given categories swap the positions they already hold to match the order of `ids`.
  reorder(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.write(tenantId, async (tx) => {
      const rows = await tx.categories.findMany({
        where: {
          tenant_id: tenantId,
          id: { in: ids },
          status: { not: 'DELETED' },
        },
        select: { position: true },
      });
      if (rows.length !== ids.length)
        throw categoryError(
          CategoryErrorCode.NOT_FOUND,
          'Category not found.',
          404,
        );
      const slots = rows.map((row) => row.position).sort((a, b) => a - b);
      const values = ids.map(
        (id, index) => Prisma.sql`(${id}::uuid, ${slots[index]}::int)`,
      );
      const count = await tx.$executeRaw(Prisma.sql`
        UPDATE categories AS c
        SET position = v.position, updated_by = ${actorId}::uuid, updated_at = ${now}
        FROM (VALUES ${Prisma.join(values)}) AS v(id, position)
        WHERE c.id = v.id AND c.tenant_id = ${tenantId}::uuid`);
      return { count };
    });
  }

  private async assertUnique(
    tx: Tx,
    tenantId: string,
    data: { name?: unknown; slug?: unknown },
    excludeId?: string,
  ) {
    if (
      typeof data.name === 'string' &&
      (await this.isNameTaken(tx, tenantId, data.name, excludeId))
    )
      throw categoryError(
        CategoryErrorCode.NAME_ALREADY_EXISTS,
        'Category name already exists.',
        409,
      );
    if (
      typeof data.slug === 'string' &&
      (await this.isSlugTaken(tx, tenantId, data.slug, excludeId))
    )
      throw categoryError(
        CategoryErrorCode.SLUG_ALREADY_EXISTS,
        'Category slug already exists.',
        409,
      );
  }

  // Compared with lower() to match the unique index.
  private async isNameTaken(
    tx: Tx,
    tenantId: string,
    name: string,
    excludeId?: string,
  ) {
    const rows = await tx.$queryRaw<unknown[]>(Prisma.sql`
      SELECT 1 FROM categories
      WHERE tenant_id = ${tenantId}::uuid AND status <> 'DELETED'
        AND lower(name) = lower(${name})
        ${excludeId ? Prisma.sql`AND id <> ${excludeId}::uuid` : Prisma.empty}
      LIMIT 1`);
    return rows.length > 0;
  }

  private async isSlugTaken(
    tx: Tx,
    tenantId: string,
    slug: string,
    excludeId?: string,
  ) {
    const row = await tx.categories.findFirst({
      where: {
        tenant_id: tenantId,
        slug,
        status: { not: 'DELETED' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    return row !== null;
  }

  private async nextPosition(tx: Tx, tenantId: string) {
    const result = await tx.categories.aggregate({
      where: { tenant_id: tenantId, status: { not: 'DELETED' } },
      _max: { position: true },
    });
    return (result._max.position ?? 0) + 1;
  }

  // Whether restoring these rows would leave two live rows with one name or slug.
  private async findRestoreConflicts(tx: Tx, tenantId: string, ids: string[]) {
    const [result] = await tx.$queryRaw<{ name: boolean; slug: boolean }[]>(
      Prisma.sql`
      WITH live AS (
        SELECT name, slug FROM categories
        WHERE tenant_id = ${tenantId}::uuid
          AND (status <> 'DELETED' OR id IN (${uuids(ids)}))
      )
      SELECT
        EXISTS (SELECT 1 FROM live GROUP BY lower(name) HAVING count(*) > 1) AS name,
        EXISTS (SELECT 1 FROM live GROUP BY slug HAVING count(*) > 1) AS slug`,
    );
    return result;
  }
}
