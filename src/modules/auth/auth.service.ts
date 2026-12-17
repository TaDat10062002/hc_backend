import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { authError, AuthErrorCode } from './errors/auth-errors.js';
import { identityUnavailableError } from './errors/authorization-errors.js';
import { hash, verify } from 'argon2';
import type { Session, SessionData } from 'express-session';
import { AuthRepository } from './auth.repository.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  AvatarService,
  type UploadedAvatar,
} from './services/avatar.service.js';
import { canAccess, isUsableStatus } from './utils/account-access.js';

const IDENTITY_CACHE_TTL_SECONDS = 60;

interface SessionContext {
  session?: Session & Partial<SessionData>;
}

// Tenant status is reported first; the user status only when the tenant allows it.
function loginRefusal(tenantStatus: string | null, userStatus?: string) {
  if (tenantStatus === 'INACTIVE')
    return authError(AuthErrorCode.TENANT_INACTIVE, 'Tenant is inactive');
  if (tenantStatus === 'DELETED')
    return authError(AuthErrorCode.TENANT_DELETED, 'Tenant has been deleted');
  if (tenantStatus === 'EXCEEDED' && userStatus && isUsableStatus(userStatus))
    return authError(
      AuthErrorCode.TENANT_LIMIT_EXCEEDED,
      'Tenant has exceeded its package limit',
    );
  return authError(AuthErrorCode.ACCOUNT_UNAVAILABLE, 'Account is unavailable');
}

export type Identity = Awaited<ReturnType<AuthService['currentUser']>>;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly repository: AuthRepository,
    private readonly redis: RedisService,
    private readonly avatars: AvatarService,
  ) {}

  async login(email: string, password: string, context: SessionContext) {
    const session = context.session;
    if (!session) {
      throw authError(
        AuthErrorCode.SESSION_UNAVAILABLE,
        'Session is unavailable',
      );
    }
    const userId = await this.authenticate(email, password);
    const identity = await this.currentUser(userId).catch(async (error) => {
      if (!(error instanceof UnauthorizedException)) throw error;
      // The password is correct, so the tenant or user status refused it.
      const user = await this.repository.findIdentityById(userId);
      throw loginRefusal(user?.tenantStatus ?? null, user?.status);
    });
    await new Promise<void>((resolve, reject) => {
      session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    // regenerate replaces the session on the context; use the new instance.
    const newSession = context.session;
    if (!newSession) {
      throw authError(
        AuthErrorCode.SESSION_UNAVAILABLE,
        'Session is unavailable',
      );
    }
    newSession.userId = userId;
    newSession.tenantId = identity.tenantId;
    newSession.role = identity.role;
    newSession.permissions = identity.permissions;
    await new Promise<void>((resolve, reject) => {
      newSession.save((error) => (error ? reject(error) : resolve()));
    });
    return identity;
  }

  async currentSession(context: SessionContext) {
    if (!context.session?.userId) {
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    }
    return this.withAvatarUrl(
      await this.resolveIdentity(context.session.userId, context),
    );
  }

  // The database and identity cache hold the storage path; the API returns the public URL.
  private withAvatarUrl<T extends { avatar_url: string | null }>(identity: T) {
    return { ...identity, avatar_url: this.avatars.toUrl(identity.avatar_url) };
  }

  async resolveIdentity(
    userId: string,
    context?: SessionContext,
  ): Promise<Identity> {
    const key = `auth:identity:${userId}`;
    let cachedIdentity: Identity | undefined;
    try {
      const cached = await this.redis.client.get(key);
      if (cached) cachedIdentity = JSON.parse(cached) as Identity;
    } catch {
      this.logger.warn('Unable to read the identity cache.');
    }
    if (cachedIdentity) {
      if (cachedIdentity.id !== userId) {
        throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
      }
      return cachedIdentity;
    }

    let identity: Identity;
    try {
      identity = await this.currentUser(userId);
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw identityUnavailableError(error);
    }

    try {
      await this.redis.client.set(key, JSON.stringify(identity), {
        EX: IDENTITY_CACHE_TTL_SECONDS,
      });
    } catch {
      this.logger.warn('Unable to write the identity cache.');
    }
    await this.syncSession(identity, context?.session);
    return identity;
  }

  // Keeps the session copy up to date whenever the database has been read.
  private async syncSession(
    identity: Identity,
    session?: SessionContext['session'],
  ) {
    if (session?.userId !== identity.id) return;
    session.tenantId = identity.tenantId;
    session.role = identity.role;
    session.permissions = identity.permissions;
    await new Promise<void>((resolve, reject) => {
      session.save((error) => (error ? reject(error) : resolve()));
    });
  }

  async logout(context: SessionContext): Promise<void> {
    const session = context.session;
    if (!session?.userId) {
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    }
    await new Promise<void>((resolve, reject) => {
      session.destroy((error) => (error ? reject(error) : resolve()));
    });
  }

  async updateProfile(
    context: SessionContext,
    data: { name?: string; remove_avatar?: boolean; file?: UploadedAvatar },
  ) {
    const userId = context.session?.userId;
    if (!userId)
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    const current = await this.currentUser(userId);
    // Validate and store the new image first; nothing is saved if it fails.
    const newUrl = data.file
      ? await this.avatars.store(current, data.file)
      : undefined;
    const removing = !newUrl && data.remove_avatar === true;
    try {
      const result = await this.repository.updateProfile(userId, {
        name: data.name,
        avatar_url: newUrl ?? (removing ? null : undefined),
      });
      if (result.count !== 1)
        throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    } catch (error) {
      await this.avatars.discard(newUrl ?? null);
      throw error;
    }
    await this.redis.client.del(`auth:identity:${userId}`);
    await this.redis.client.incr('users:cache:version');
    if (newUrl || removing) await this.avatars.discard(current.avatar_url);
    return this.withAvatarUrl(await this.currentUser(userId));
  }

  async updatePassword(
    context: SessionContext,
    currentPassword: string,
    newPassword: string,
  ) {
    const userId = context.session?.userId;
    if (!userId)
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    const user = await this.repository.findById(userId);
    if (!user || user.id !== userId || !isUsableStatus(user.status)) {
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    }
    let valid = false;
    try {
      valid = await verify(user.password_hash, currentPassword);
    } catch {
      valid = false;
    }
    if (!valid)
      throw authError(
        AuthErrorCode.INVALID_CURRENT_PASSWORD,
        'Invalid credentials',
      );
    const passwordHash = await hash(newPassword);
    const result = await this.repository.updatePassword(
      userId,
      user.password_hash,
      passwordHash,
    );
    if (result.count !== 1)
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    await this.logout(context);
  }

  // Verifies credentials only; login checks tenant and user status afterwards.
  async authenticate(email: string, password: string): Promise<string> {
    const user = await this.repository.findByEmail(email);
    if (!user) {
      throw authError(AuthErrorCode.INVALID_CREDENTIALS, 'Invalid credentials');
    }

    let valid = false;
    try {
      valid = await verify(user.password_hash, password);
    } catch {
      valid = false;
    }
    if (!valid) {
      throw authError(AuthErrorCode.INVALID_CREDENTIALS, 'Invalid credentials');
    }
    return user.id;
  }

  async currentUser(userId: string) {
    const user = await this.repository.findIdentityById(userId);
    if (
      !user ||
      user.id !== userId ||
      !canAccess(user.tenantStatus ?? null, user.status, user.role)
    ) {
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    }
    const { tenantStatus: _, ...identity } = user;
    return identity;
  }
}
