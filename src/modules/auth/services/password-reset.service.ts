import { Injectable, Logger } from '@nestjs/common';
import { authError, AuthErrorCode } from '../errors/auth-errors.js';
import { ConfigService } from '@nestjs/config';
import { hash } from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { EmailService } from '../../../infrastructure/email/email.service.js';
import { AuthRepository } from '../auth.repository.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { isUsableStatus } from '../utils/account-access.js';

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex');

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly repository: AuthRepository,
    private readonly redis: RedisService,
    private readonly config: ConfigService,
    private readonly email: EmailService,
  ) {}

  async request(email: string) {
    const normalized = email.trim();
    const gmailUser = this.config.get<string>('GMAIL_USER');
    const gmailPassword = this.config.get<string>('GMAIL_APP_PASSWORD');
    const frontendUrl = this.config.get<string>('PASSWORD_RESET_URL');
    if (!gmailUser || !gmailPassword || !frontendUrl) {
      throw new Error('Gmail and password reset URL configuration is required');
    }
    const url = new URL(frontendUrl);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
      throw new Error('PASSWORD_RESET_URL must use HTTPS');
    }
    const rateKey = `auth:reset:rate:${digest(normalized)}`;
    const count = await this.redis.client.eval(
      "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], 900) end; return n",
      { keys: [rateKey], arguments: [] },
    );
    if (Number(count) > 3) return { success: true };
    const user = await this.repository.findByEmail(normalized);
    if (!user || !isUsableStatus(user.status)) return { success: true };

    const token = randomBytes(32).toString('hex');
    const key = `auth:reset:token:${digest(token)}`;
    url.searchParams.set('token', token);
    await this.redis.client.set(key, user.id, { EX: 900 });
    // Not awaited: the response time must not reveal whether the account exists.
    void this.email
      .send(
        { user: gmailUser, password: gmailPassword },
        {
          to: user.email,
          subject: 'Đặt lại mật khẩu Helpcenter',
          text: `Mở liên kết sau để đặt lại mật khẩu (có hiệu lực 15 phút): ${url.toString()}`,
        },
      )
      .catch(() => this.discardToken(key));
    return { success: true };
  }

  private async discardToken(key: string) {
    this.logger.warn('Unable to send the password reset email.');
    try {
      await this.redis.client.del(key);
    } catch {
      this.logger.warn('Unable to delete the unsent password reset token.');
    }
  }

  async reset(token: string, newPassword: string) {
    const userId = await this.redis.client.getDel(
      `auth:reset:token:${digest(token)}`,
    );
    if (!userId)
      throw authError(
        AuthErrorCode.INVALID_RESET_LINK,
        'Invalid or expired reset link',
      );
    const user = await this.repository.findById(userId);
    if (!user || user.id !== userId || !isUsableStatus(user.status)) {
      throw authError(
        AuthErrorCode.INVALID_RESET_LINK,
        'Invalid or expired reset link',
      );
    }
    const result = await this.repository.updatePassword(
      userId,
      user.password_hash,
      await hash(newPassword),
    );
    if (result.count !== 1)
      throw authError(
        AuthErrorCode.INVALID_RESET_LINK,
        'Invalid or expired reset link',
      );
    return { success: true };
  }
}
