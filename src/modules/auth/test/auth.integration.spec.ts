import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { hash } from 'argon2';
import { createClient } from 'redis';
import request from 'supertest';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { AuthModule } from '../auth.module.js';
import { SessionService } from '../services/session.service.js';
import { SuccessResponseInterceptor } from '../../../common/response/success-response.interceptor.js';

const redisUrl = process.env.TEST_REDIS_URL;
const redisSuite = redisUrl ? describe : describe.skip;

redisSuite('Redis-backed authentication', () => {
  let app: INestApplication;
  let redis: ReturnType<typeof createClient>;
  let user: {
    id: string;
    email: string;
    name: string;
    status: string;
    role: string | null;
    tenant_id: string | null;
    password_hash: string;
  };

  beforeAll(async () => {
    user = {
      id: 'user-1',
      email: 'user@example.com',
      name: 'User',
      status: 'ACTIVE',
      role: null,
      tenant_id: null,
      password_hash: await hash('Correct-Pass-1!x'),
    };
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        AuthModule,
      ],
    })
      .overrideProvider(ConfigService)
      .useValue({
        get: (key: string) =>
          ({
            REDIS_URL: redisUrl,
            SESSION_SECRET: 'test-secret-for-integration-only',
          })[key],
      })
      .overrideProvider(PrismaService)
      .useValue({
        $transaction(callback: (tx: unknown) => Promise<unknown>) {
          return callback(this);
        },
        users: {
          findUnique: async ({
            where,
            select,
          }: {
            where: { id?: string; email?: string };
            select?: unknown;
          }) => {
            if (where.id !== user.id && where.email !== user.email) return null;
            if (!select) return user;
            const { password_hash: _passwordHash, role, ...identity } = user;
            return {
              ...identity,
              roles: role ? { code: role } : null,
            };
          },
        },
      })
      .compile();

    app = module.createNestApplication();
    app.useGlobalInterceptors(new SuccessResponseInterceptor());
    app.use(app.get(SessionService).middleware);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    redis = createClient({ url: redisUrl });
    await redis.connect();
  });

  afterAll(async () => {
    await redis?.close();
    await app?.close();
  });

  it('renews the cookie and Redis TTL, returns current identity, and destroys the session on logout', async () => {
    const agent = request.agent(app.getHttpServer());
    const login = await agent
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(200);
    expect(login.body).toEqual({
      success: true,
      data: null,
      message: 'Đăng nhập thành công',
    });
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly');
    const originalCookie = login.headers['set-cookie'];

    const keys = await redis.keys('sess:*');
    expect(keys).toHaveLength(1);
    expect(JSON.parse((await redis.get(keys[0]))!)).toMatchObject({
      userId: user.id,
      tenantId: null,
      role: null,
      permissions: {},
    });
    expect(await redis.ttl(keys[0])).toBeGreaterThan(604000);
    await redis.expire(keys[0], 30);

    user.role = 'EDITOR';
    user.tenant_id = 'tenant-1';

    const me = await agent.get('/auth/me').expect(200);
    expect(me.body.data).toMatchObject({
      id: user.id,
      role: 'EDITOR',
      tenantId: 'tenant-1',
      permissions: {},
    });
    expect(me.body.data).not.toHaveProperty('tenant_id');
    expect(me.body.data).not.toHaveProperty('status');
    expect(JSON.parse((await redis.get(keys[0]))!)).toMatchObject({
      tenantId: 'tenant-1',
      role: 'EDITOR',
      permissions: {},
    });
    expect(me.headers['set-cookie']).toBeDefined();
    expect(await redis.ttl(keys[0])).toBeGreaterThan(604000);

    await agent.post('/auth/logout').expect(200);
    expect(await redis.exists(keys[0])).toBe(0);
    await agent.get('/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', originalCookie)
      .expect(401);
  });

  it('keeps the session valid after the identity cache expires', async () => {
    user.status = 'ACTIVE';
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(200);
    await agent.get('/auth/me').expect(200);

    const sessionKeys = await redis.keys('sess:*');
    expect(sessionKeys).toHaveLength(1);
    expect(await redis.exists(`auth:identity:${user.id}`)).toBe(1);
    await redis.del(`auth:identity:${user.id}`);

    const response = await agent.get('/auth/me').expect(200);
    expect(response.body.data.id).toBe(user.id);
    expect(await redis.exists(`auth:identity:${user.id}`)).toBe(1);
    expect(await redis.ttl(sessionKeys[0])).toBeGreaterThan(604000);
    await agent.post('/auth/logout').expect(200);
  });

  it('does not create sessions for wrong passwords or inactive accounts', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password: 'Wrong-Pass-123!' })
      .expect(401);
    user.status = 'INACTIVE';
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(401);
    expect(await redis.keys('sess:*')).toHaveLength(0);
  });

  it('replaces the old session identifier on login', async () => {
    user.status = 'ACTIVE';
    const agent = request.agent(app.getHttpServer());
    const first = await agent
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(200);
    const oldKey = (await redis.keys('sess:*'))[0];
    const second = await agent
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(200);
    expect(second.headers['set-cookie']).not.toEqual(
      first.headers['set-cookie'],
    );
    expect(await redis.exists(oldKey)).toBe(0);
    await agent.post('/auth/logout').expect(200);
  });

  it('does not authenticate an existing session when Redis becomes unavailable', async () => {
    user.status = 'ACTIVE';
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email: user.email, password: 'Correct-Pass-1!x' })
      .expect(200);
    const keys = await redis.keys('sess:*');
    app.get(RedisService).client.destroy();
    const response = await agent.get('/auth/me');
    expect(response.status).toBeGreaterThanOrEqual(400);
    if (keys.length) await redis.del(keys);
  });
});
