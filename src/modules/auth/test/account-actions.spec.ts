import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import type { Request, Response } from 'express';
import { AuthController } from '../auth.controller.js';
import type { SessionService } from '../services/session.service.js';
import type { AuthService } from '../auth.service.js';
import type { PasswordResetService } from '../services/password-reset.service.js';
import { UpdateProfileDto } from '../dto/update-profile.dto.js';
import { UpdatePasswordDto } from '../dto/update-password.dto.js';

describe('Account actions', () => {
  it('rejects forbidden fields and invalid profile or password values', async () => {
    const options = { whitelist: true, forbidNonWhitelisted: true };
    for (const input of [
      { email: 'other@example.com' },
      { name: '  ' },
      { avatar_url: 'https://example.com/a.png' },
      { remove_avatar: 'yes' },
    ]) {
      expect(
        await validate(plainToInstance(UpdateProfileDto, input), options),
      ).not.toHaveLength(0);
    }
    expect(
      await validate(
        plainToInstance(UpdateProfileDto, { remove_avatar: 'true' }),
        options,
      ),
    ).toHaveLength(0);
    expect(
      await validate(
        plainToInstance(UpdatePasswordDto, {
          currentPassword: 'old',
          newPassword: 'short',
        }),
        options,
      ),
    ).not.toHaveLength(0);
  });

  it('clears the session cookie only after the password change succeeds', async () => {
    const updatePassword = vi.fn().mockResolvedValue(undefined);
    const cookieOptions = { httpOnly: true, secure: true, sameSite: 'none' };
    const controller = new AuthController(
      { updatePassword } as unknown as AuthService,
      {} as PasswordResetService,
      { cookieOptions } as unknown as SessionService,
    );
    const clearCookie = vi.fn();
    const req = {} as Request;
    const res = { clearCookie } as unknown as Response;
    await controller.updatePassword(
      { currentPassword: 'old', newPassword: 'New-Password-Long-1!' },
      req,
      res,
    );
    expect(clearCookie).toHaveBeenCalledWith('helpcenter.sid', cookieOptions);
    clearCookie.mockClear();
    updatePassword.mockRejectedValueOnce(new Error('failure'));
    await expect(
      controller.updatePassword(
        { currentPassword: 'old', newPassword: 'New-Password-Long-1!' },
        req,
        res,
      ),
    ).rejects.toThrow();
    expect(clearCookie).not.toHaveBeenCalled();
  });

  it('returns permissions only from /me and keeps other auth bodies minimal', async () => {
    const identity = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      avatar_url: null,
      tenantId: null,
      role: 'EDITOR',
      permissions: { 'article.create': true },
      status: 'ACTIVE',
      tenant_id: null,
    };
    const auth = {
      login: vi.fn().mockResolvedValue(identity),
      currentSession: vi.fn().mockResolvedValue(identity),
      updateProfile: vi.fn().mockResolvedValue(identity),
    };
    const controller = new AuthController(
      auth as unknown as AuthService,
      {} as PasswordResetService,
      {} as SessionService,
    );
    const req = {} as Request;
    await expect(
      controller.login({ email: identity.email, password: 'password' }, req),
    ).resolves.toBeUndefined();
    await expect(
      controller.updateProfile({ name: 'User' }, undefined, req),
    ).resolves.toEqual({ name: 'User', avatar_url: null });
    await expect(controller.me(req)).resolves.toEqual({
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      avatar_url: null,
      tenantId: null,
      role: 'EDITOR',
      permissions: { 'article.create': true },
    });
  });
});
