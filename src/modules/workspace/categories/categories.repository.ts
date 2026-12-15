import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';

export type Tx = Prisma.TransactionClient;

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

  transaction<T>(callback: (tx: Tx) => Promise<T>) {
    return this.prisma.$transaction(callback);
  }

  // Serialises category writes of one tenant: duplicate checks and positions stay correct.
  lockTenant(tx: Tx, tenantId: string) {
    return tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;
  }

  findById(tenantId: string, id: string, db: Tx = this.prisma) {
    return db.categories.findFirst({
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

  // Compared with lower() to match the unique index.
  async isNameTaken(tx: Tx, tenantId: string, name: string, excludeId?: string) {
    const rows = await tx.$queryRaw<unknown[]>(Prisma.sql`
      SELECT 1 FROM categories
      WHERE tenant_id = ${tenantId}::uuid AND status <> 'DELETED'
        AND lower(name) = lower(${name})
        ${excludeId ? Prisma.sql`AND id <> ${excludeId}::uuid` : Prisma.empty}
      LIMIT 1`);
    return rows.length > 0;
  }

  async isSlugTaken(tx: Tx, tenantId: string, slug: string, excludeId?: string) {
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

  async nextPosition(tx: Tx, tenantId: string) {
    const result = await tx.categories.aggregate({
      where: { tenant_id: tenantId, status: { not: 'DELETED' } },
      _max: { position: true },
    });
    return (result._max.position ?? 0) + 1;
  }

  create(tx: Tx, data: Prisma.categoriesUncheckedCreateInput) {
    return tx.categories.create({ data, select: categorySelect });
  }

  update(tx: Tx, id: string, data: Prisma.categoriesUncheckedUpdateInput) {
    return tx.categories.update({
      where: { id },
      data,
      select: categorySelect,
    });
  }

  softDelete(tenantId: string, ids: string[], actorId: string, now: Date) {
    return this.prisma.categories.updateMany({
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

  findDeleted(tx: Tx, tenantId: string, ids: string[]) {
    return tx.categories.findMany({
      where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
      select: { id: true },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
  }

  // Whether restoring these rows would leave two live rows with one name or slug.
  async findRestoreConflicts(tx: Tx, tenantId: string, ids: string[]) {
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

  // Rows go to the end of the display order, in the order of `ids`.
  restore(
    tx: Tx,
    tenantId: string,
    ids: string[],
    firstPosition: number,
    actorId: string,
    now: Date,
  ) {
    const rows = ids.map(
      (id, index) =>
        Prisma.sql`(${id}::uuid, ${firstPosition + index}::int)`,
    );
    return tx.$executeRaw(Prisma.sql`
      UPDATE categories AS c
      SET status = 'PRIVATE', position = v.position, deleted_by = NULL,
          updated_by = ${actorId}::uuid, updated_at = ${now}
      FROM (VALUES ${Prisma.join(rows)}) AS v(id, position)
      WHERE c.id = v.id AND c.tenant_id = ${tenantId}::uuid`);
  }

  purge(tenantId: string, ids: string[]) {
    return this.prisma.categories.deleteMany({
      where: { tenant_id: tenantId, id: { in: ids }, status: 'DELETED' },
    });
  }

  findPositions(tx: Tx, tenantId: string, ids: string[]) {
    return tx.categories.findMany({
      where: {
        tenant_id: tenantId,
        id: { in: ids },
        status: { not: 'DELETED' },
      },
      select: { id: true, position: true },
    });
  }

  setPositions(
    tx: Tx,
    tenantId: string,
    rows: { id: string; position: number }[],
    actorId: string,
    now: Date,
  ) {
    const values = rows.map(
      (row) => Prisma.sql`(${row.id}::uuid, ${row.position}::int)`,
    );
    return tx.$executeRaw(Prisma.sql`
      UPDATE categories AS c
      SET position = v.position, updated_by = ${actorId}::uuid, updated_at = ${now}
      FROM (VALUES ${Prisma.join(values)}) AS v(id, position)
      WHERE c.id = v.id AND c.tenant_id = ${tenantId}::uuid`);
  }
}
