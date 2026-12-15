import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  CategoriesRepository,
  type CategoryRow,
} from './categories.repository.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { ListCategoriesQueryDto } from './dto/list-categories-query.dto.js';
import type { ListTrashedCategoriesQueryDto } from './dto/list-trashed-categories-query.dto.js';
import type { UpdateCategoryDto } from './dto/update-category.dto.js';
import { CategoryErrorCode, categoryError } from './errors/category-errors.js';
import { toSearchText } from '../../../common/utils/text.js';

// The tenant every operation is limited to, and the user it is recorded as.
export interface CategoryScope {
  tenantId: string;
  actorId: string;
}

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

  private isPrismaError(error: unknown, code: string) {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === code
    );
  }

  // The unique indexes reject two writes that raced past the duplicate checks.
  private conflict() {
    return categoryError(
      CategoryErrorCode.NAME_OR_SLUG_ALREADY_EXISTS,
      'Category name or slug already exists.',
      409,
    );
  }

  async create({ tenantId, actorId }: CategoryScope, dto: CreateCategoryDto) {
    try {
      const now = new Date();
      const row = await this.repository.create(tenantId, {
        name: dto.name,
        name_search: toSearchText(dto.name),
        slug: dto.slug,
        description: dto.description ?? null,
        icon: dto.icon ?? null,
        status: 'PRIVATE',
        created_at: now,
        updated_at: now,
        created_by: actorId,
        updated_by: actorId,
      });
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002')) throw this.conflict();
      throw error;
    }
  }

  async update(
    { tenantId, actorId }: CategoryScope,
    id: string,
    dto: UpdateCategoryDto,
  ) {
    try {
      const row = await this.repository.update(tenantId, id, {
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
    } catch (error) {
      if (this.isPrismaError(error, 'P2002')) throw this.conflict();
      throw error;
    }
  }

  async findOne({ tenantId }: CategoryScope, id: string) {
    const row = await this.repository.findById(tenantId, id);
    if (!row || row.status === 'DELETED')
      throw categoryError(
        CategoryErrorCode.NOT_FOUND,
        'Category not found.',
        404,
      );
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

  async restoreMany({ tenantId, actorId }: CategoryScope, ids: string[]) {
    try {
      return await this.repository.restore(tenantId, ids, actorId, new Date());
    } catch (error) {
      if (this.isPrismaError(error, 'P2002')) throw this.conflict();
      throw error;
    }
  }

  purgeMany({ tenantId }: CategoryScope, ids: string[]) {
    return this.repository.purge(tenantId, ids);
  }

  reorder({ tenantId, actorId }: CategoryScope, orderedIds: string[]) {
    return this.repository.reorder(tenantId, orderedIds, actorId, new Date());
  }
}
