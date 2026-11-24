import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { CreatePackageDto } from './dto/create-package.dto.js';
import { ListPackagesQueryDto } from './dto/list-packages-query.dto.js';
import { UpdatePackageDto } from './dto/update-package.dto.js';
import { UpdatePackageStatusDto } from './dto/update-package-status.dto.js';
import { PackagesRepository } from './packages.repository.js';

const CACHE_VERSION_KEY = 'packages:cache:version';
const CACHE_TTL_SECONDS = 60 * 60;

export interface PackageListResult {
  items: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    maxUsers: number;
    status: string;
    createdAt: Date | string;
    updatedAt: Date | string;
  }[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasPrevious: boolean;
    hasNext: boolean;
  };
}

@Injectable()
export class PackagesService {
  constructor(
    private readonly repository: PackagesRepository,
    private readonly redis: RedisService,
    private readonly superadminAuth: SuperadminAuthService,
  ) {}

  async authorize(userId?: string): Promise<void> {
    await this.superadminAuth.authorize(userId, 'packages');
  }

  async create(userId: string | undefined, dto: CreatePackageDto) {
    await this.authorize(userId);
    const code = dto.code.trim().toUpperCase();
    const known = await this.repository.findPermissionCodes(
      dto.permissionCodes,
    );
    if (known.length !== dto.permissionCodes.length)
      throw new BadRequestException(
        'One or more permission codes do not exist.',
      );
    try {
      const item = await this.repository.create({
        code,
        name: dto.name,
        description: dto.description,
        maxUsers: dto.maxUsers,
        permissionCodes: dto.permissionCodes,
      });
      await this.invalidateCache();
      return this.detail(item);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw new ConflictException('Package code already exists.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException(
          'One or more permission codes do not exist.',
        );
      throw error;
    }
  }

  async list(
    userId: string | undefined,
    query: ListPackagesQueryDto,
  ): Promise<PackageListResult> {
    await this.authorize(userId);
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 10);
    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      limit > 100 ||
      (page - 1) * limit > Number.MAX_SAFE_INTEGER
    )
      throw new BadRequestException('Invalid page or limit.');
    const search = query.search?.trim();
    const version = await this.cacheVersion();
    const key = `packages:list:${version}:${JSON.stringify([page, limit, query.status ?? null, search ?? null])}`;
    const cached = await this.redis.client.get(key);
    if (cached) return JSON.parse(cached) as PackageListResult;
    const [items, total] = await this.repository.list(
      page,
      limit,
      query.status,
      search,
    );
    const totalPages = Math.ceil(total / limit);
    const result = {
      items: items.map((item) => this.summary(item)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasPrevious: page > 1,
        hasNext: page < totalPages,
      },
    };
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async findOne(userId: string | undefined, id: string) {
    await this.authorize(userId);
    const version = await this.cacheVersion();
    const key = `packages:detail:${version}:${id}`;
    const cached = await this.redis.client.get(key);
    if (cached)
      return JSON.parse(cached) as ReturnType<PackagesService['detail']>;
    const item = await this.repository.findById(id);
    if (!item) throw new NotFoundException('Package not found.');
    const result = this.detail(item);
    await this.redis.client.set(key, JSON.stringify(result), {
      EX: CACHE_TTL_SECONDS,
    });
    return result;
  }

  async updateStatus(
    userId: string | undefined,
    id: string,
    dto: UpdatePackageStatusDto,
  ) {
    await this.authorize(userId);
    try {
      const item =
        dto.status === 'INACTIVE'
          ? await this.repository.deactivateUnused(id).then((result) => {
              if (result.kind === 'missing')
                throw new NotFoundException('Package not found.');
              if (result.kind === 'in_use')
                throw new ConflictException(
                  'Package is used by a tenant registration.',
                );
              return result.item;
            })
          : await this.repository.updateStatus(id, dto.status);
      await this.invalidateCache();
      return this.detail(item);
    } catch (error) {
      if (this.isPrismaError(error, 'P2025'))
        throw new NotFoundException('Package not found.');
      if (this.isPrismaError(error, 'P2034'))
        throw new ConflictException('Package changed concurrently. Retry.');
      throw error;
    }
  }

  async update(userId: string | undefined, id: string, dto: UpdatePackageDto) {
    await this.authorize(userId);
    const known = await this.repository.findPermissionCodes(
      dto.permissionCodes,
    );
    if (known.length !== dto.permissionCodes.length)
      throw new BadRequestException(
        'One or more permission codes do not exist.',
      );

    try {
      const result = await this.repository.updateInactive(id, {
        code: dto.code.trim().toUpperCase(),
        name: dto.name,
        description: dto.description,
        maxUsers: dto.maxUsers,
        permissionCodes: dto.permissionCodes,
      });
      if (result.kind === 'missing')
        throw new NotFoundException('Package not found.');
      if (result.kind === 'conflict')
        throw new ConflictException(
          'Only inactive packages without registrations can be updated.',
        );
      await this.invalidateCache();
      return this.detail(result.package);
    } catch (error) {
      if (this.isPrismaError(error, 'P2002'))
        throw new ConflictException('Package code already exists.');
      if (this.isPrismaError(error, 'P2003'))
        throw new BadRequestException(
          'One or more permission codes do not exist.',
        );
      if (this.isPrismaError(error, 'P2034'))
        throw new ConflictException('Package changed concurrently. Retry.');
      throw error;
    }
  }

  async delete(userId: string | undefined, id: string) {
    await this.authorize(userId);
    try {
      const result = await this.repository.deleteInactive(id);
      if (result.count === 1) {
        await this.invalidateCache();
        return { id };
      }
    } catch (error) {
      if (this.isPrismaError(error, 'P2003'))
        throw new ConflictException('Package has a tenant registration.');
      throw error;
    }
    if (!(await this.repository.findById(id)))
      throw new NotFoundException('Package not found.');
    throw new ConflictException(
      'Only inactive packages without registrations can be deleted.',
    );
  }

  async deleteMany(userId: string | undefined, selectedIds: string[]) {
    await this.authorize(userId);
    try {
      const result = await this.repository.deleteInactiveMany(selectedIds);
      if (result.count > 0) await this.invalidateCache();
      return result;
    } catch (error) {
      if (this.isPrismaError(error, 'P2003'))
        throw new ConflictException('Package has a tenant registration.');
      throw error;
    }
  }

  private async cacheVersion(): Promise<string> {
    return (await this.redis.client.get(CACHE_VERSION_KEY)) ?? '0';
  }

  private async invalidateCache(): Promise<void> {
    await this.redis.client.incr(CACHE_VERSION_KEY);
  }

  private summary(item: {
    id: string;
    code: string;
    name: string;
    description: string | null;
    max_users: number;
    status: string;
    created_at: Date;
    updated_at: Date;
  }) {
    return {
      id: item.id,
      code: item.code,
      name: item.name,
      description: item.description,
      maxUsers: item.max_users,
      status: item.status,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    };
  }

  private detail(
    item: NonNullable<Awaited<ReturnType<PackagesRepository['findById']>>>,
  ) {
    return {
      ...this.summary(item),
      permissionCodes: item.package_permissions.map(
        (link) => link.permission_code,
      ),
    };
  }

  private isPrismaError(error: unknown, code: string): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === code
    );
  }
}
