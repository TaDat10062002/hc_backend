import { Injectable, UnauthorizedException } from '@nestjs/common';
import { verify } from 'argon2';
import type { Session, SessionData } from 'express-session';
import { AuthRepository } from './auth.repository.js';

interface SessionContext {
  session?: Session & Partial<SessionData>;
}

@Injectable()
export class AuthService {
  constructor(private readonly repository: AuthRepository) {}

  async login(email: string, password: string, context: SessionContext) {
    const session = context.session;
    if (!session) {
      throw new UnauthorizedException('Session is unavailable');
    }
    const userId = await this.authenticate(email, password);
    await new Promise<void>((resolve, reject) => {
      session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    // regenerate replaces the session on the context; use the new instance.
    const newSession = context.session;
    if (!newSession) {
      throw new UnauthorizedException('Session is unavailable');
    }
    newSession.userId = userId;
    await new Promise<void>((resolve, reject) => {
      newSession.save((error) => (error ? reject(error) : resolve()));
    });
    return this.currentUser(userId);
  }

  async currentSession(context: SessionContext) {
    if (!context.session?.userId) {
      throw new UnauthorizedException('Session is invalid');
    }
    return this.currentUser(context.session.userId);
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
}
