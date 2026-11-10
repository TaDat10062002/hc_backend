import { Injectable, UnauthorizedException } from '@nestjs/common';
import { verify } from 'argon2';
import type { Session, SessionData } from 'express-session';
import { AuthRepository } from './auth.repository.js';
import { RedisService } from '../redis/redis.service.js';

const IDENTITY_CACHE_TTL_SECONDS = 60;

interface SessionContext {
  session?: Session & Partial<SessionData>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly repository: AuthRepository,
    private readonly redis: RedisService,
  ) {}

  async login(email: string, password: string, context: SessionContext) {
    const session = context.session;
    if (!session) {
      throw new UnauthorizedException('Session is unavailable');
    }
    const userId = await this.authenticate(email, password);
    const identity = await this.currentUser(userId);
    await new Promise<void>((resolve, reject) => {
      session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    // regenerate replaces the session on the context; use the new instance.
    const newSession = context.session;
    if (!newSession) {
      throw new UnauthorizedException('Session is unavailable');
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
      throw new UnauthorizedException('Session is invalid');
    }
    const session = context.session;
    const identity = await this.cachedCurrentUser(session.userId!);
    session.tenantId = identity.tenantId;
    session.role = identity.role;
    session.permissions = identity.permissions;
    await new Promise<void>((resolve, reject) => {
      session.save((error) => (error ? reject(error) : resolve()));
    });
    return identity;
  }

  async logout(context: SessionContext): Promise<void> {
    const session = context.session;
    if (!session?.userId) {
      throw new UnauthorizedException('Session is invalid');
    }
    await new Promise<void>((resolve, reject) => {
      session.destroy((error) => (error ? reject(error) : resolve()));
    });
  }

  async authenticate(email: string, password: string): Promise<string> {
    const user = await this.repository.findByEmail(email);
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid credentials');
    }

    let valid = false;
    try {
      valid = await verify(user.password_hash, password);
    } catch {
      valid = false;
    }
    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    return user.id;
  }

  async currentUser(userId: string) {
    const user = await this.repository.findIdentityById(userId);
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session is invalid');
    }
    return user;
  }

  async cachedCurrentUser(userId: string) {
    const key = `auth:identity:${userId}`;
    const cached = await this.redis.client.get(key);
    if (cached) {
      return JSON.parse(cached) as Awaited<ReturnType<AuthService['currentUser']>>;
    }
    const identity = await this.currentUser(userId);
    await this.redis.client.set(key, JSON.stringify(identity), {
      EX: IDENTITY_CACHE_TTL_SECONDS,
    });
    return identity;
  }
}
