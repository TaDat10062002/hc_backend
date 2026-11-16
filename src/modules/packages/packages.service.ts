import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  CreatePackageDto,
  ListPackagesQueryDto,
  UpdatePackageDto,
  UpdatePackageStatusDto,
} from './dto/package.dto.js';
import { PackagesRepository } from './packages.repository.js';

@Injectable()
export class PackagesService {
  constructor(private readonly repository: PackagesRepository) {}

  async authorize(userId?: string): Promise<void> {
    if (!userId) throw new UnauthorizedException('Sign in to manage packages.');
    const user = await this.repository.findUserRole(userId);
    if (!user)
      throw new UnauthorizedException(
        'Your session is no longer valid. Please sign in again.',
      );
    if (user.status !== 'ACTIVE')
      throw new UnauthorizedException(
        'Your account is inactive. Please contact an administrator.',
      );
    if (user.roles?.code !== 'SUPERADMIN')
      throw new ForbiddenException(
        'Only SUPERADMIN accounts can manage packages.',
      );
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
      return this.detail(
        await this.repository.create({
          code,
          name: dto.name,
          description: dto.description,
          maxUsers: dto.maxUsers,
          permissionCodes: dto.permissionCodes,
        }),
      );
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

  async list(userId: string | undefined, query: ListPackagesQueryDto) {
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
    const [items, total] = await this.repository.list(
      page,
      limit,
      query.status,
      query.code,
    );
    return {
      items: items.map((item) => this.summary(item)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(userId: string | undefined, id: string) {
    await this.authorize(userId);
    const item = await this.repository.findById(id);
    if (!item) throw new NotFoundException('Package not found.');
    return this.detail(item);
  }

  async updateStatus(
    userId: string | undefined,
    id: string,
    dto: UpdatePackageStatusDto,
  ) {
    await this.authorize(userId);
    try {
      return this.detail(await this.repository.updateStatus(id, dto.status));
    } catch (error) {
      if (this.isPrismaError(error, 'P2025'))
        throw new NotFoundException('Package not found.');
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
          'Only inactive packages without tenants can be updated.',
        );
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
      if (result.count === 1) return { id };
    } catch (error) {
      if (this.isPrismaError(error, 'P2003'))
        throw new ConflictException('Package is used by a tenant.');
      throw error;
    }
    if (!(await this.repository.findById(id)))
      throw new NotFoundException('Package not found.');
    throw new ConflictException(
      'Only inactive packages without tenants can be deleted.',
    );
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
