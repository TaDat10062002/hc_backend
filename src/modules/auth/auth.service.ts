import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { authError, AuthErrorCode } from './errors/auth-errors.js';
import { identityUnavailableError } from './errors/authorization-errors.js';
import { hash, verify } from 'argon2';
import type { Session, SessionData } from 'express-session';
import { AuthRepository } from './auth.repository.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import { canAccess, isUsableStatus } from './utils/account-access.js';

const IDENTITY_CACHE_TTL_SECONDS = 60;

interface SessionContext {
  session?: Session & Partial<SessionData>;
  // Set when identity was read from the database during this request.
  identityRefreshed?: boolean;
}

const accountUnavailable = () =>
  authError(AuthErrorCode.ACCOUNT_UNAVAILABLE, 'Account is unavailable');

export type Identity = Awaited<ReturnType<AuthService['currentUser']>>;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly repository: AuthRepository,
    private readonly redis: RedisService,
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
      // The password is correct, so the account or tenant status refused it.
      const user = await this.repository.findIdentityById(userId);
      if (user?.tenantStatus === 'INACTIVE')
        throw authError(AuthErrorCode.TENANT_INACTIVE, 'Tenant is inactive');
      if (user?.tenantStatus === 'EXCEEDED')
        throw authError(
          AuthErrorCode.TENANT_LIMIT_EXCEEDED,
          'Tenant has exceeded its package limit',
        );
      throw accountUnavailable();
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
    const session = context.session;
    const identity = await this.resolveIdentity(session.userId!, context);
    // The guard may have refreshed the cache earlier in this same request.
    if (!context.identityRefreshed) return identity;
    session.tenantId = identity.tenantId;
    session.role = identity.role;
    session.permissions = identity.permissions;
    await new Promise<void>((resolve, reject) => {
      session.save((error) => (error ? reject(error) : resolve()));
    });
    return identity;
  }

  async resolveIdentity(
    userId: string,
    context?: SessionContext,
  ): Promise<Identity> {
    const key = `auth:identity:${userId}`;
    try {
      const cached = await this.redis.client.get(key);
      if (cached) return JSON.parse(cached) as Identity;
    } catch {
      this.logger.warn('Unable to read the identity cache.');
    }

    let identity: Identity;
    try {
      identity = await this.currentUser(userId);
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      throw identityUnavailableError(error);
    }
    if (context) context.identityRefreshed = true;

    try {
      await this.redis.client.set(key, JSON.stringify(identity), {
        EX: IDENTITY_CACHE_TTL_SECONDS,
      });
    } catch {
      this.logger.warn('Unable to write the identity cache.');
    }
    return identity;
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
    data: { name?: string; avatar_url?: string | null },
  ) {
    const userId = context.session?.userId;
    if (!userId)
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    await this.currentUser(userId);
    const result = await this.repository.updateProfile(userId, data);
    if (result.count !== 1)
      throw authError(AuthErrorCode.INVALID_SESSION, 'Session is invalid');
    await this.redis.client.del(`auth:identity:${userId}`);
    await this.redis.client.incr('users:cache:version');
    return this.currentUser(userId);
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
    // Checked after the password so a wrong one never reveals the status.
    if (!isUsableStatus(user.status)) throw accountUnavailable();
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
