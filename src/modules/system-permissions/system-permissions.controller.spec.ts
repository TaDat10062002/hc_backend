import { type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { SuccessResponseInterceptor } from '../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';
import { SystemPermissionsController } from './system-permissions.controller.js';

describe('GET /api/v1/system-permissions', () => {
  let app: INestApplication;
  const findMany = vi.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [SystemPermissionsController],
      providers: [
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
        {
          provide: PrismaService,
          useValue: {
            system_permissions: { findMany },
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  beforeEach(() => {
    findMany.mockReset();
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
      })),
      message: 'Lấy danh mục quyền thành công',
    });
  });

  it('exposes no write routes', async () => {
    for (const method of ['post', 'patch', 'delete'] as const) {
      await request(app.getHttpServer())
        [method]('/api/v1/system-permissions')
        .expect(404);
    }
  });
});
