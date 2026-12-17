import { ConfigModule, ConfigService } from '@nestjs/config';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { AuthModule } from '../auth.module.js';
import { AuthService } from '../auth.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';
import { SessionService } from '../services/session.service.js';

describe('Global guard on auth endpoints', () => {
  let app: INestApplication;
  const auth = { login: vi.fn() };
  const passwordReset = { request: vi.fn(), reset: vi.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue({ get: () => undefined })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(RedisService)
      .useValue({})
      .overrideProvider(SessionService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue(auth)
      .overrideProvider(PasswordResetService)
      .useValue(passwordReset)
      .compile();
    app = module.createNestApplication();
    await app.init();
  });
  afterAll(async () => app.close());

  it('keeps login, forgot-password and reset-password public', async () => {
    const http = () => request(app.getHttpServer());
    await http()
      .post('/auth/login')
      .send({ email: 'user@example.com', password: 'password' })
      .expect(200);
    await http()
      .post('/auth/forgot-password')
      .send({ email: 'user@example.com' })
      .expect(200);
    await http()
      .post('/auth/reset-password')
      .send({ token: 'token', newPassword: 'New-Password-Long-1!' })
      .expect(200);
    expect(auth.login).toHaveBeenCalledOnce();
    expect(passwordReset.request).toHaveBeenCalledOnce();
    expect(passwordReset.reset).toHaveBeenCalledOnce();
  });

  it('rejects GET /auth/me without a session', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });
});
