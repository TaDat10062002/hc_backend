import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Public } from '../decorators/public.decorator.js';
import { RequireAnyPermission } from '../decorators/require-any-permission.decorator.js';
import { RequirePermissions } from '../decorators/require-permissions.decorator.js';
import { Roles } from '../decorators/roles.decorator.js';
import { identityUnavailableError } from '../errors/authorization-errors.js';
import {
  authorizationProviders,
  testIdentity,
} from './authorization-test.providers.js';

const handled = vi.fn(() => 'ok');

@Controller('probe')
class ProbeController {
  @Public() @Get('public') open() {
    return handled();
  }
  @Get('session') session() {
    return handled();
  }
  @Roles('SUPERADMIN') @Get('superadmin') superadmin() {
    return handled();
  }
  @Roles('ADMIN') @Get('admin') admin() {
    return handled();
  }
  @RequirePermissions('article.create', 'article.publish') @Get('all') all() {
    return handled();
  }
  @RequireAnyPermission('article.update.own', 'article.update.all')
  @Get('any')
  any() {
    return handled();
  }
}

describe('AuthorizationGuard', () => {
  let app: INestApplication;
  const resolveIdentity = vi.fn();
  const get = (path: string) =>
    request(app.getHttpServer()).get(`/probe/${path}`).set('x-session', '1');

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: authorizationProviders(resolveIdentity),
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = (
        req.get('x-session')
          ? { userId: 'user-1', permissions: { 'article.create': true } }
          : {}
      ) as Request['session'];
      next();
    });
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    handled.mockClear();
    resolveIdentity.mockReset();
  });

  it('lets public endpoints through without loading identity', async () => {
    await request(app.getHttpServer()).get('/probe/public').expect(200);
    expect(resolveIdentity).not.toHaveBeenCalled();
  });

  it('requires a session on every other endpoint, declared or not', async () => {
    for (const path of ['session', 'superadmin', 'admin', 'all', 'any']) {
      const response = await request(app.getHttpServer())
        .get(`/probe/${path}`)
        .expect(401);
      expect(response.body.code).toBe('AUTH_INVALID_SESSION');
    }
    expect(handled).not.toHaveBeenCalled();
  });

  const codes = ['article.create', 'article.publish', 'article.update.own'];
  it.each([
    ['SUPERADMIN', testIdentity('SUPERADMIN'), [200, 200, 403, 403, 403]],
    ['ADMIN', testIdentity('ADMIN', 't', codes), [200, 403, 200, 200, 200]],
    [
      'ADMIN without tenant',
      testIdentity('ADMIN', null, codes),
      [200, 403, 403, 403, 403],
    ],
    [
      'custom role',
      testIdentity('EDITOR', 't', ['article.update.own']),
      [200, 403, 403, 403, 200],
    ],
    [
      'custom role missing one code',
      testIdentity('EDITOR', 't', ['article.create']),
      [200, 403, 403, 403, 403],
    ],
    ['no role', testIdentity(null, 't'), [200, 403, 403, 403, 403]],
    [
      'no tenant with codes',
      testIdentity(null, null, codes),
      [200, 403, 403, 403, 403],
    ],
  ])('applies the access matrix for %s', async (_name, identity, expected) => {
    resolveIdentity.mockResolvedValue(identity);
    const paths = ['session', 'superadmin', 'admin', 'all', 'any'];
    for (const [index, path] of paths.entries())
      await get(path).expect(expected[index]);
  });

  it('only counts codes whose value is true and hides permissions on 403', async () => {
    resolveIdentity.mockResolvedValue({
      ...testIdentity('EDITOR', 't', ['article.read.own']),
      permissions: { 'article.update.own': false, 'article.read.own': true },
    });
    const response = await get('any').expect(403);
    expect(response.body.code).toBe('AUTHZ_PERMISSION_DENIED');
    expect(JSON.stringify(response.body)).not.toContain('article.read.own');
  });

  it('answers 503 and ignores session permissions when identity cannot load', async () => {
    resolveIdentity.mockRejectedValue(identityUnavailableError(new Error()));
    await get('all').expect(503);
    expect(handled).not.toHaveBeenCalled();
  });
});
