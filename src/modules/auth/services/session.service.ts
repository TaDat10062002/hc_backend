import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisStore } from 'connect-redis';
import session from 'express-session';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';

export const SESSION_COOKIE_NAME = 'helpcenter.sid';
const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class SessionService {
  readonly middleware: ReturnType<typeof session>;
  readonly sameSite: 'lax' | 'strict' | 'none';
  readonly secure: boolean;
  // Browsers only clear a cookie when these match the ones it was set with.
  readonly cookieOptions: {
    httpOnly: true;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
  };

  constructor(config: ConfigService, redis: RedisService) {
    const secret = config.get<string>('SESSION_SECRET');
    if (!secret) {
      throw new Error('SESSION_SECRET is required');
    }

    const sameSite = config.get<string>('SESSION_COOKIE_SAME_SITE') ?? 'lax';
    if (sameSite !== 'lax' && sameSite !== 'strict' && sameSite !== 'none') {
      throw new Error('SESSION_COOKIE_SAME_SITE must be lax, strict or none');
    }
    this.sameSite = sameSite;
    this.secure = config.get<string>('NODE_ENV') === 'production';
    if (sameSite === 'none' && !this.secure) {
      throw new Error('Cross-site cookies require HTTPS in production');
    }

    this.cookieOptions = { httpOnly: true, secure: this.secure, sameSite };

    this.middleware = session({
      name: SESSION_COOKIE_NAME,
      secret,
      store: new RedisStore({ client: redis.client }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: { ...this.cookieOptions, maxAge: SESSION_MAX_AGE },
    });
  }
}
