import { type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { SystemPermissionsController } from '../system-permissions.controller.js';
import { SystemPermissionsService } from '../system-permissions.service.js';
import { SystemPermissionsRepository } from '../system-permissions.repository.js';

import { authorizationFromUserRow } from '../../../auth/test/authorization-test.providers.js';

describe('GET /api/v1/system-permissions', () => {
  let app: INestApplication;
  const findMany = vi.fn();
  const findUnique = vi.fn();
  const get = vi.fn();
  const set = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SystemPermissionsController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
        SystemPermissionsService,
        SystemPermissionsRepository,
        ...authorizationFromUserRow(findUnique),
        {
          provide: PrismaService,
          useValue: {
            users: { findUnique },
            system_permissions: { findMany },
          },
        },
        { provide: RedisService, useValue: { client: { get, set } } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-test-session'))
        req.session = { userId: 'user-1', save: (done: () => void) => done() } as unknown as Request['session'];
      next();
    });
    await app.init();
  });

  beforeEach(() => {
    findMany.mockReset();
    findUnique.mockReset();
    get.mockReset();
    set.mockReset();
    get.mockResolvedValue(null);
    findUnique.mockResolvedValue({ status: 'ACTIVE', roles: { code: 'SUPERADMIN' } });
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns every permission with fields needed for checkboxes', async () => {
    const rows = Array.from({ length: 36 }, (_, index) => ({
      code: `permission.${index}`,
      name: `Quyền ${index}`,
      description: `Mô tả ${index}`,
      group_code: 'article',
      display_order: (index + 1) * 10,
    }));
    findMany.mockResolvedValue(rows);

    const response = await request(app.getHttpServer())
      .get('/api/v1/system-permissions')
      .set('x-test-session', '1')
      .expect(200);

    expect(findMany).toHaveBeenCalledExactlyOnceWith({
      orderBy: [{ display_order: 'asc' }, { code: 'asc' }],
    });
    expect(response.body).toEqual({
      success: true,
      data: rows.map((row) => ({
        code: row.code,
        name: row.name,
        description: row.description,
        groupCode: row.group_code,
        displayOrder: row.display_order,
        checked: false,
      })),
      message: 'System permission catalog retrieved successfully',
    });
    expect(set).toHaveBeenCalledWith(
      'system-permissions:catalog:v6',
      JSON.stringify({ permissions: response.body.data }, null, 2),
      { EX: 86400 },
    );
  });

  it('serves a cached catalog without reading the permission table', async () => {
    const catalog = [{ code: 'article.create', name: 'Tạo bài viết', description: 'Tạo bài viết', groupCode: 'article', displayOrder: 150 }];
    get.mockResolvedValue(JSON.stringify({ permissions: catalog }, null, 2));
    const response = await request(app.getHttpServer())
      .get('/api/v1/system-permissions')
      .set('x-test-session', '1')
      .expect(200);
    expect(response.body.data).toEqual(catalog);
    expect(findUnique).toHaveBeenCalledOnce();
    expect(findMany).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('allows only an active SUPERADMIN session', async () => {
    const missingSession = await request(app.getHttpServer()).get('/api/v1/system-permissions').expect(401);
    expect(missingSession.body.message).toBe('Session is invalid');
    findUnique.mockResolvedValueOnce(null);
    const missingUser = await request(app.getHttpServer()).get('/api/v1/system-permissions').set('x-test-session', '1').expect(401);
    expect(missingUser.body.message).toBe('Session is invalid');
    findUnique.mockResolvedValueOnce({ status: 'INACTIVE', roles: { code: 'SUPERADMIN' } });
    const inactiveUser = await request(app.getHttpServer()).get('/api/v1/system-permissions').set('x-test-session', '1').expect(401);
    expect(inactiveUser.body.message).toBe('Session is invalid');
    findUnique.mockResolvedValueOnce({ status: 'ACTIVE', roles: null });
    const noRole = await request(app.getHttpServer()).get('/api/v1/system-permissions').set('x-test-session', '1').expect(403);
    expect(noRole.body.message).toBe('You do not have the role required for this action');
    findUnique.mockResolvedValueOnce({ status: 'ACTIVE', roles: { code: 'ADMIN' } });
    const otherRole = await request(app.getHttpServer()).get('/api/v1/system-permissions').set('x-test-session', '1').expect(403);
    expect(otherRole.body.message).toBe('You do not have the role required for this action');
    expect(findMany).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('exposes no write routes', async () => {
    for (const method of ['post', 'patch', 'delete'] as const) {
      await request(app.getHttpServer())
        [method]('/api/v1/system-permissions')
        .expect(404);
    }
  });
});
