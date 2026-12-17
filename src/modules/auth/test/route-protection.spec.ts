import { getQueueToken } from '@nestjs/bullmq';
import { Logger, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { AppModule } from '../../../app.module.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import {
  EXPIRED_DOWNGRADE_QUEUE,
  ExpiredDowngradeProcessor,
} from '../../platform/tenant-registrations/processors/expired-downgrade.processor.js';
import { AuthService } from '../auth.service.js';
import { SessionService } from '../services/session.service.js';
import { testIdentity } from './authorization-test.providers.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

const PUBLIC = [
  'post /auth/login',
  'post /auth/forgot-password',
  'post /auth/reset-password',
  // Avatar images are loaded by <img> tags, which cannot send the session cookie cross-origin.
  'get /avatars/{path}',
];

// Walks every registered route, so a new unprotected endpoint fails here.
describe('Protection of every application route', () => {
  let app: INestApplication;
  let routes: { method: Method; path: string }[];
  const resolveIdentity = vi.fn();

  beforeAll(async () => {
    // Handlers fail on the empty stubs; only the guard's status matters here.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConfigService)
      .useValue({ get: () => undefined })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(RedisService)
      .useValue({ client: {} })
      .overrideProvider(getQueueToken(EXPIRED_DOWNGRADE_QUEUE))
      .useValue({})
      .overrideProvider(ExpiredDowngradeProcessor)
      .useValue({})
      .overrideProvider(SessionService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({ resolveIdentity })
      .compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-session'))
        req.session = { userId: 'user-1' } as Request['session'];
      next();
    });
    await app.init();
    const { paths } = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    routes = Object.entries(paths).flatMap(([path, item]) =>
      Object.keys(item).map((method) => ({ method: method as Method, path })),
    );
  });
  afterAll(async () => app.close());

  const status = async (
    { method, path }: { method: Method; path: string },
    signedIn: boolean,
  ) => {
    const url = path.replace(
      /\{\w+\}/g,
      '11111111-1111-4111-8111-111111111111',
    );
    const call = request(app.getHttpServer())[method](url);
    return (await (signedIn ? call.set('x-session', '1') : call)).status;
  };

  it('requires a session on every route except the public ones', async () => {
    expect(routes.length).toBeGreaterThan(80);
    for (const route of routes) {
      const name = `${route.method} ${route.path}`;
      const result = await status(route, false);
      if (PUBLIC.includes(name)) expect(result, name).not.toBe(401);
      else expect(result, name).toBe(401);
    }
  });

  it('documents guard responses and keeps public routes cookie-free', () => {
    const { paths } = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    for (const { method, path } of routes) {
      const name = `${method} ${path}`;
      const operation = (paths[path] as Record<string, any>)[method];
      if (path === '/') continue;
      if (PUBLIC.includes(name)) {
        expect(operation.security, name).toBeUndefined();
        continue;
      }
      const expected = path.startsWith('/auth/')
        ? ['401', '503']
        : ['401', '403', '503'];
      expect(Object.keys(operation.responses), name).toEqual(
        expect.arrayContaining(expected),
      );
      expect(operation.security, name).toContainEqual({ 'helpcenter.sid': [] });
    }
  });

  // Routes that only need a session.
  const sessionOnly = (path: string) =>
    path === '/' || path.startsWith('/auth/') || path.startsWith('/avatars/');
  it.each([
    [
      'SUPERADMIN',
      testIdentity('SUPERADMIN'),
      (path: string) =>
        !path.startsWith('/workspace/') && !path.startsWith('/tenant/'),
    ],
    [
      'ADMIN without permissions',
      testIdentity('ADMIN', 'tenant-1'),
      (path: string) => sessionOnly(path) || path.startsWith('/tenant/'),
    ],
    ['custom role', testIdentity('EDITOR', 'tenant-1'), sessionOnly],
  ])('limits %s to its own routes', async (_name, identity, allowed) => {
    resolveIdentity.mockResolvedValue(identity);
    for (const route of routes) {
      const name = `${route.method} ${route.path}`;
      const result = await status(route, true);
      if (allowed(route.path)) expect(result, name).not.toBe(403);
      else expect(result, name).toBe(403);
    }
  });
});
