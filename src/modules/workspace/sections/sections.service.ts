import { Injectable } from '@nestjs/common';
import { toSearchText } from '../../../common/utils/text.js';
import { Prisma } from '../../../generated/prisma/client.js';
import type { CreateSectionDto } from './dto/create-section.dto.js';
import type { ListSectionsQueryDto } from './dto/list-sections-query.dto.js';
import type { ListTrashedSectionsQueryDto } from './dto/list-trashed-sections-query.dto.js';
import type { UpdateSectionDto } from './dto/update-section.dto.js';
import { SectionErrorCode, sectionError } from './errors/section-errors.js';
import { SectionsRepository, type SectionRow } from './sections.repository.js';

// The tenant every operation is limited to, and the user it is recorded as.
export interface SectionScope {
  tenantId: string;
  actorId: string;
}

@Injectable()
export class SectionsService {
  constructor(private readonly repository: SectionsRepository) {}

  private detail(row: SectionRow) {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      status: row.status,
      category: row.category,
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
    return sectionError(
      SectionErrorCode.NAME_OR_SLUG_ALREADY_EXISTS,
      'Section name or slug already exists.',
      409,
    );
  }

  async create({ tenantId, actorId }: SectionScope, dto: CreateSectionDto) {
    try {
      const now = new Date();
      const row = await this.repository.create(tenantId, {
        category_id: dto.categoryId,
        name: dto.name,
        name_search: toSearchText(dto.name),
        slug: dto.slug,
        description: dto.description ?? null,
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
    { tenantId, actorId }: SectionScope,
    id: string,
    dto: UpdateSectionDto,
  ) {
    try {
      const row = await this.repository.update(tenantId, id, {
        name: dto.name,
        name_search:
          dto.name === undefined ? undefined : toSearchText(dto.name),
        slug: dto.slug,
        description: dto.description,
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

  async move(
    { tenantId, actorId }: SectionScope,
    id: string,
    categoryId: string,
  ) {
    try {
      const row = await this.repository.move(
        tenantId,
        id,
        categoryId,
        actorId,
        new Date(),
      );
      return this.detail(row);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002')) throw this.conflict();
      throw error;
    }
  }

  async findOne({ tenantId }: SectionScope, id: string) {
    const row = await this.repository.findById(tenantId, id);
    if (!row || row.status === 'DELETED')
      throw sectionError(SectionErrorCode.NOT_FOUND, 'Section not found.', 404);
    return this.detail(row);
  }

  list(scope: SectionScope, query: ListSectionsQueryDto) {
    return this.page(scope, query, query.status);
  }

  listTrash(scope: SectionScope, query: ListTrashedSectionsQueryDto) {
    return this.page(scope, query, 'DELETED');
  }

  private async page(
    { tenantId }: SectionScope,
    query: ListTrashedSectionsQueryDto,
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
      throw sectionError(
        SectionErrorCode.INVALID_PAGINATION,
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
      query.categoryId,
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

  deleteMany({ tenantId, actorId }: SectionScope, ids: string[]) {
    return this.repository.softDelete(tenantId, ids, actorId, new Date());
  }

  async restoreMany({ tenantId, actorId }: SectionScope, ids: string[]) {
    try {
      return await this.repository.restore(tenantId, ids, actorId, new Date());
    } catch (error) {
      if (this.isPrismaError(error, 'P2002')) throw this.conflict();
      throw error;
    }
  }

  purgeMany({ tenantId }: SectionScope, ids: string[]) {
    return this.repository.purgeMany(tenantId, ids);
  }

  purge({ tenantId }: SectionScope, id: string) {
    return this.repository.purge(tenantId, id);
  }
}
