import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService, type Identity } from '../auth.service.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ANY_PERMISSION_KEY } from '../decorators/require-any-permission.decorator.js';
import { ALL_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';
import { ROLES_KEY, type SystemRole } from '../decorators/roles.decorator.js';
import { authError, AuthErrorCode } from '../errors/auth-errors.js';
import {
  permissionDeniedError,
  roleRequiredError,
} from '../errors/authorization-errors.js';

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.metadata<boolean>(IS_PUBLIC_KEY, context)) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const userId = request.session?.userId;
    if (!userId) {
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    }
    const identity = await this.auth.resolveIdentity(userId, request);

    this.checkRoles(identity, context);
    this.checkPermissions(identity, context);
    // Read by @CurrentIdentity() in controllers.
    Object.assign(request, { identity });
    return true;
  }

  private checkRoles(identity: Identity, context: ExecutionContext) {
    const roles = this.metadata<SystemRole[]>(ROLES_KEY, context);
    if (!roles) return;
    const allowed = roles.some(
      (role) =>
        identity.role === role &&
        (role !== 'ADMIN' || Boolean(identity.tenantId)),
    );
    if (!allowed) throw roleRequiredError();
  }

  private checkPermissions(identity: Identity, context: ExecutionContext) {
    const all = this.metadata<string[]>(ALL_PERMISSIONS_KEY, context);
    const any = this.metadata<string[]>(ANY_PERMISSION_KEY, context);
    if (!all && !any) return;

    const has = (code: string) => identity.permissions[code] === true;
    // Tenant permissions never apply to accounts outside a tenant.
    if (
      !identity.tenantId ||
      (all && !all.every(has)) ||
      (any && !any.some(has))
    ) {
      throw permissionDeniedError();
    }
  }

  private metadata<T>(key: string, context: ExecutionContext): T | undefined {
    return this.reflector.getAllAndOverride<T | undefined>(key, [
      context.getHandler(),
      context.getClass(),
    ]);
  }
}
