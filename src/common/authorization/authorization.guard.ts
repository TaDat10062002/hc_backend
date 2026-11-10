import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';
import { AuthService } from '../../modules/auth/auth.service.js';
import { ACCESS_KEY, type AccessPolicy } from './authorization.decorators.js';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<AccessPolicy>(ACCESS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!policy)
      throw new ForbiddenException('Access policy is not configured');
    if ('public' in policy) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.session?.userId;
    if (!userId) throw new UnauthorizedException('Session is invalid');

    if ('cachedIdentity' in policy) {
      await this.auth.cachedCurrentUser(userId);
      return true;
    }

    const user = await this.prisma.users.findUnique({
      where: { id: userId },
      select: {
        status: true,
        roles: {
          select: {
            role_permissions: {
              select: { permissions: { select: { code: true } } },
            },
          },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE')
      throw new UnauthorizedException('Session is invalid');
    if ('authenticated' in policy) return true;
    if (
      !user.roles?.role_permissions.some(
        (entry) => entry.permissions.code === policy.permission,
      )
    ) {
      throw new ForbiddenException('Permission denied');
    }
    return true;
  }
}
