import { Controller, Get, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';
import { Authenticated, CachedIdentity, Public, RequirePermission } from './authorization.decorators.js';
import { AuthorizationGuard } from './authorization.guard.js';
import { AuthService } from '../../modules/auth/auth.service.js';

@Controller()
class TestController {
  @Get('public') @Public() publicRoute() { return 'ok'; }
  @Get('account') @Authenticated() account() { return 'ok'; }
  @Get('me') @CachedIdentity() me() { return 'ok'; }
  @Get('protected') @RequirePermission('article.read.own') protectedRoute() { return 'ok'; }
  @Get('unconfigured') unconfigured() { return 'ok'; }
}

describe('AuthorizationGuard', () => {
  let app: INestApplication;
  const cachedCurrentUser = vi.fn();
  let user: { status: string; roles: { role_permissions: { permissions: { code: string } }[] } | null } | null;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TestController],
      providers: [
        { provide: APP_GUARD, useClass: AuthorizationGuard },
        { provide: PrismaService, useValue: { users: { findUnique: async () => user } } },
        { provide: AuthService, useValue: { cachedCurrentUser } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-test-session')) req.session = { userId: 'user-1' } as Request['session'];
      next();
    });
    await app.init();
  });

  beforeEach(() => {
    cachedCurrentUser.mockReset();
    user = { status: 'ACTIVE', roles: { role_permissions: [{ permissions: { code: 'article.read.own' } }] } };
  });

  it('uses the cached identity for /me and still requires a session', async () => {
    await request(app.getHttpServer()).get('/me').expect(401);
    user = null;
    await request(app.getHttpServer()).get('/me').set('x-test-session', '1').expect(200);
    expect(cachedCurrentUser).toHaveBeenCalledExactlyOnceWith('user-1');
  });
  afterAll(async () => { await app.close(); });

  it('allows public requests and denies unconfigured endpoints', async () => {
    await request(app.getHttpServer()).get('/public').expect(200);
    await request(app.getHttpServer()).get('/unconfigured').expect(403);
  });

  it('requires an active account for authenticated and permission routes', async () => {
    await request(app.getHttpServer()).get('/account').expect(401);
    await request(app.getHttpServer()).get('/protected').expect(401);
    user = { status: 'INACTIVE', roles: null };
    await request(app.getHttpServer()).get('/account').set('x-test-session', '1').expect(401);
    user = null;
    await request(app.getHttpServer()).get('/protected').set('x-test-session', '1').expect(401);
  });

  it('checks the current permission on each request', async () => {
    await request(app.getHttpServer()).get('/protected').set('x-test-session', '1').expect(200);
    user = { status: 'ACTIVE', roles: { role_permissions: [] } };
    await request(app.getHttpServer()).get('/protected').set('x-test-session', '1').expect(403);
    await request(app.getHttpServer()).get('/account').set('x-test-session', '1').expect(200);
  });
});
