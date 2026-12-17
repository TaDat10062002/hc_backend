import { hash, verify } from 'argon2';
import nodemailer from 'nodemailer';
import type { ConfigService } from '@nestjs/config';
import type { AuthRepository } from '../auth.repository.js';
import type { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';
import { EmailService } from '../../../infrastructure/email/email.service.js';

describe('PasswordResetService', () => {
  const repository = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    findIdentityById: vi.fn(),
    updatePassword: vi.fn(),
  };
  const client = { eval: vi.fn(), set: vi.fn(), getDel: vi.fn(), del: vi.fn() };
  const config = {
    get: (key: string) =>
      ({
        GMAIL_USER: 'sender@gmail.com',
        GMAIL_APP_PASSWORD: 'secret',
        SUPERADMIN_PASSWORD_RESET_URL: 'https://example.com/reset',
        TENANT_PASSWORD_RESET_URL: 'https://tenant.example.com/reset',
      })[key],
  };
  const service = new PasswordResetService(
    repository as unknown as AuthRepository,
    { client } as unknown as RedisService,
    config as ConfigService,
    new EmailService(),
  );
  const sendMail = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    client.eval.mockResolvedValue(1);
    vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
      sendMail,
    } as never);
  });

  it('returns the same response for missing users and creates a hashed expiring token for active users', async () => {
    repository.findByEmail
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'user-1',
        email: 'user@example.com',
        status: 'ACTIVE',
      });
    expect(await service.request('user@example.com')).toEqual({
      success: true,
    });
    expect(await service.request('user@example.com')).toEqual({
      success: true,
    });
    const message = sendMail.mock.calls[0][0];
    expect(message).toMatchObject({
      from: 'sender@gmail.com',
      to: 'user@example.com',
      subject: 'Đặt lại mật khẩu Helpcenter',
    });
    const token = new URL(
      message.text.match(/https:\/\/\S+/)[0],
    ).searchParams.get('token');
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(client.set).toHaveBeenCalledWith(
      expect.stringMatching(/^auth:reset:token:[a-f0-9]{64}$/),
      'user-1',
      { EX: 900 },
    );
    expect(client.set.mock.calls[0][0]).not.toContain(token);
  });

  it('sends the link to the SUPERADMIN domain only for SUPERADMIN users', async () => {
    const user = { id: 'user-1', email: 'u@example.com', status: 'ACTIVE' };
    repository.findByEmail.mockResolvedValue(user);
    repository.findIdentityById
      .mockResolvedValueOnce({ role: 'SUPERADMIN' })
      .mockResolvedValueOnce({ role: 'ADMIN' });
    await service.request('u@example.com');
    await service.request('u@example.com');
    expect(sendMail.mock.calls[0][0].text).toContain('https://example.com/reset');
    expect(sendMail.mock.calls[1][0].text).toContain(
      'https://tenant.example.com/reset',
    );
  });

  it('limits requests and removes the token when delivery fails', async () => {
    client.eval.mockResolvedValueOnce(4).mockResolvedValueOnce(1);
    repository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
    });
    sendMail.mockRejectedValueOnce(new Error('SMTP failure'));
    expect(await service.request('user@example.com')).toEqual({
      success: true,
    });
    expect(repository.findByEmail).not.toHaveBeenCalled();
    expect(await service.request('user@example.com')).toEqual({
      success: true,
    });
    await vi.waitFor(() =>
      expect(client.del).toHaveBeenCalledWith(client.set.mock.calls[0][0]),
    );
  });

  it('responds without waiting for the email to be sent', async () => {
    repository.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
    });
    sendMail.mockReturnValueOnce(new Promise(() => {}));
    await expect(service.request('user@example.com')).resolves.toEqual({
      success: true,
    });
    expect(sendMail).toHaveBeenCalledOnce();
    expect(client.del).not.toHaveBeenCalled();
  });

  it('checks Gmail and reset URL configuration before the rate limit', async () => {
    for (const missing of [
      'GMAIL_USER',
      'GMAIL_APP_PASSWORD',
      'SUPERADMIN_PASSWORD_RESET_URL',
      'TENANT_PASSWORD_RESET_URL',
    ]) {
      const incompleteConfig = {
        get: (key: string) => (key === missing ? undefined : config.get(key)),
      };
      const reset = new PasswordResetService(
        repository as unknown as AuthRepository,
        { client } as unknown as RedisService,
        incompleteConfig as ConfigService,
        new EmailService(),
      );
      await expect(reset.request('user@example.com')).rejects.toThrow(
        'Gmail and password reset URL configuration is required',
      );
      expect(client.eval).not.toHaveBeenCalled();
    }
  });

  it('consumes a valid token once and rejects expired or reused tokens', async () => {
    const oldHash = await hash('old-password-long');
    client.getDel.mockResolvedValueOnce('user-1').mockResolvedValueOnce(null);
    repository.findById.mockResolvedValue({
      id: 'user-1',
      status: 'ACTIVE',
      password_hash: oldHash,
    });
    repository.updatePassword.mockResolvedValue({ count: 1 });
    await expect(
      service.reset('a'.repeat(64), 'New-Password-Long-1!'),
    ).resolves.toEqual({ success: true });
    expect(
      await verify(
        repository.updatePassword.mock.calls[0][2],
        'New-Password-Long-1!',
      ),
    ).toBe(true);
    await expect(
      service.reset('a'.repeat(64), 'New-Password-Long-1!'),
    ).rejects.toThrow();
    expect(repository.updatePassword).toHaveBeenCalledOnce();
  });

  it('rejects invalid or expired tokens without changing a password', async () => {
    client.getDel.mockResolvedValue(null);
    await expect(
      service.reset('b'.repeat(64), 'New-Password-Long-1!'),
    ).rejects.toThrow();
    await expect(
      service.reset('c'.repeat(64), 'New-Password-Long-1!'),
    ).rejects.toThrow();
    expect(repository.updatePassword).not.toHaveBeenCalled();
  });
});
