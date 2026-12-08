import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupSwagger } from '../setup-swagger.js';

@Controller('auth')
@ApiTags('Authentication')
class AuthStub {
  @Get()
  get() {}
}

@Controller('users')
@ApiTags('Superadmin - Tenant users')
class SuperadminStub {
  @Get()
  get() {}
}

@Controller('tenant/users')
@ApiTags('Admin - Tenant users')
class AdminStub {
  @Get()
  get() {}
}

@Controller('workspace/articles')
@ApiTags('Workspace (stub) - Articles')
class WorkspaceStub {
  @Get()
  get() {}
}

describe('setupSwagger', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthStub, SuperadminStub, AdminStub, WorkspaceStub],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    setupSwagger(app);
    await app.init();
  });

  afterAll(() => app.close());

  it.each([
    ['superadmin', ['/api/v1/auth', '/api/v1/users']],
    [
      'admin',
      ['/api/v1/auth', '/api/v1/tenant/users', '/api/v1/workspace/articles'],
    ],
  ])('trang %s chỉ chứa endpoint của vai trò đó', async (page, expected) => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/docs/${page}-json`)
      .expect(200);

    expect(Object.keys(response.body.paths).sort()).toEqual(expected);
  });

  it('mỗi trang có tab dẫn tới cả hai vai trò', async () => {
    const { text } = await request(app.getHttpServer())
      .get('/api/v1/docs/admin')
      .expect(200);

    expect(text).toContain('/api/v1/docs/superadmin');
    expect(text).toContain('role-tabs');
  });
});
