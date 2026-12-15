import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  CategoriesRepository,
  type CategoryRow,
  type Tx,
} from './categories.repository.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type {
  ListCategoriesQueryDto,
  ListTrashedCategoriesQueryDto,
} from './dto/list-categories-query.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoryErrorCode, categoryError } from './errors/category-errors.js';
import { toSearchText } from './utils/text.js';

// The tenant every operation is limited to, and the user it is recorded as.
export interface CategoryScope {
  tenantId: string;
  actorId: string;
}

const notFound = () =>
  categoryError(CategoryErrorCode.NOT_FOUND, 'Category not found.', 404);
const nameTaken = () =>
  categoryError(
    CategoryErrorCode.NAME_ALREADY_EXISTS,
    'Category name already exists.',
    409,
  );
const slugTaken = () =>
  categoryError(
    CategoryErrorCode.SLUG_ALREADY_EXISTS,
    'Category slug already exists.',
    409,
  );

@Injectable()
export class CategoriesService {
  constructor(private readonly repository: CategoriesRepository) {}

  private detail(row: CategoryRow) {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      icon: row.icon,
      status: row.status,
      position: row.position,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.creator,
      updatedBy: row.updater,
      deletedBy: row.deleter,
    };
  }

  // The tenant lock prevents races; the unique indexes are the last line of defence.
  private async write<T>(tenantId: string, work: (tx: Tx) => Promise<T>) {
    try {
      return await this.repository.transaction(async (tx) => {
        await this.repository.lockTenant(tx, tenantId);
        return work(tx);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw categoryError(
          CategoryErrorCode.NAME_OR_SLUG_ALREADY_EXISTS,
          'Category name or slug already exists.',
          409,
        );
      throw error;
    }
  }

  private async checkUnique(
    tx: Tx,
    tenantId: string,
    data: { name?: string; slug?: string },
    excludeId?: string,
  ) {
    if (
      data.name !== undefined &&
      (await this.repository.isNameTaken(tx, tenantId, data.name, excludeId))
    )
      throw nameTaken();
    if (
      data.slug !== undefined &&
      (await this.repository.isSlugTaken(tx, tenantId, data.slug, excludeId))
    )
      throw slugTaken();
  }

  create({ tenantId, actorId }: CategoryScope, dto: CreateCategoryDto) {
    return this.write(tenantId, async (tx) => {
      await this.checkUnique(tx, tenantId, dto);
      const now = new Date();
      const row = await this.repository.create(tx, {
        tenant_id: tenantId,
        name: dto.name,
        name_search: toSearchText(dto.name),
        slug: dto.slug,
        description: dto.description ?? null,
        icon: dto.icon ?? null,
        status: 'PRIVATE',
        position: await this.repository.nextPosition(tx, tenantId),
        created_at: now,
        updated_at: now,
        created_by: actorId,
        updated_by: actorId,
      });
      return this.detail(row);
    });
  }

  update(
    { tenantId, actorId }: CategoryScope,
    id: string,
    dto: UpdateCategoryDto,
  ) {
    return this.write(tenantId, async (tx) => {
      const current = await this.repository.findById(tenantId, id, tx);
      if (!current) throw notFound();
      if (current.status === 'DELETED')
        throw categoryError(
          CategoryErrorCode.STATUS_NOT_ALLOWED,
          'Category status does not allow this operation.',
          409,
        );
      await this.checkUnique(tx, tenantId, dto, id);
      const row = await this.repository.update(tx, id, {
        name: dto.name,
        name_search:
          dto.name === undefined ? undefined : toSearchText(dto.name),
        slug: dto.slug,
        description: dto.description,
        icon: dto.icon,
        status: dto.status,
        updated_at: new Date(),
        updated_by: actorId,
      });
      return this.detail(row);
    });
  }

  async findOne({ tenantId }: CategoryScope, id: string) {
    const row = await this.repository.findById(tenantId, id);
    if (!row || row.status === 'DELETED') throw notFound();
    return this.detail(row);
  }

  list(scope: CategoryScope, query: ListCategoriesQueryDto) {
    return this.page(scope, query, query.status);
  }

  listTrash(scope: CategoryScope, query: ListTrashedCategoriesQueryDto) {
    return this.page(scope, query, 'DELETED');
  }

  private async page(
    { tenantId }: CategoryScope,
    query: ListTrashedCategoriesQueryDto,
    status: 'PUBLIC' | 'PRIVATE' | 'DELETED' | undefined,
  ) {
    const page = Number(query.page ?? 1);
    const limit = Number(query.items_per_page ?? 10);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 100 ||
      (page - 1) * limit > Number.MAX_SAFE_INTEGER
    )
      throw categoryError(
        CategoryErrorCode.INVALID_PAGINATION,
        'Invalid page or limit.',
        400,
      );
    const search = query.search ? toSearchText(query.search) : undefined;
    const [items, total] = await this.repository.list(
      tenantId,
      page,
      limit,
      status,
      search,
    );
    const totalPages = Math.ceil(total / limit);
    return {
      items: items.map((item) => this.detail(item)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevious: page > 1,
        hasNext: page < totalPages,
      },
    };
  }

  deleteMany({ tenantId, actorId }: CategoryScope, ids: string[]) {
    return this.repository.softDelete(tenantId, ids, actorId, new Date());
  }

  restoreMany({ tenantId, actorId }: CategoryScope, ids: string[]) {
    return this.write(tenantId, async (tx) => {
      const rows = await this.repository.findDeleted(tx, tenantId, ids);
      if (!rows.length) return { count: 0 };
      const restored = rows.map((row) => row.id);
      const conflicts = await this.repository.findRestoreConflicts(
        tx,
        tenantId,
        restored,
      );
      if (conflicts.name) throw nameTaken();
      if (conflicts.slug) throw slugTaken();
      const count = await this.repository.restore(
        tx,
        tenantId,
        restored,
        await this.repository.nextPosition(tx, tenantId),
        actorId,
        new Date(),
      );
      return { count };
    });
  }

  purgeMany({ tenantId }: CategoryScope, ids: string[]) {
    return this.repository.purge(tenantId, ids);
  }

  reorder({ tenantId, actorId }: CategoryScope, orderedIds: string[]) {
    return this.write(tenantId, async (tx) => {
      const rows = await this.repository.findPositions(
        tx,
        tenantId,
        orderedIds,
      );
      if (rows.length !== orderedIds.length) throw notFound();
      // Reuse the slots these categories already hold, in the requested order.
      const slots = rows.map((row) => row.position).sort((a, b) => a - b);
      const count = await this.repository.setPositions(
        tx,
        tenantId,
        orderedIds.map((id, index) => ({ id, position: slots[index] })),
        actorId,
        new Date(),
      );
      return { count };
    });
  }
}
