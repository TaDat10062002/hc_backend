import { ValidationPipe, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HttpAdapterHost } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { verify } from 'argon2';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import { SuccessResponseInterceptor } from '../../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';
import { HttpExceptionFilter } from '../../../common/filters/http-exception.filter.js';

const id = '11111111-1111-4111-8111-111111111111';
const tenant = '22222222-2222-4222-8222-222222222222';
const target = '33333333-3333-4333-8333-333333333333';
const row = () => ({
  id,
  tenant_id: tenant,
  roles: { code: 'EDITOR' },
  name: 'An',
  email: 'an@example.com',
  status: 'ACTIVE',
  avatar_url: null,
  created_at: new Date('2026-11-20T00:00:00Z'),
  updated_at: new Date('2026-11-20T00:00:00Z'),
});

describe('Users HTTP contract (mock repository; no database)', () => {
  let app: INestApplication;
  const repository = { list: vi.fn(), findById: vi.fn(), write: vi.fn() };
  const identity = vi.fn();
  const del = vi.fn();
  const api = () => request(app.getHttpServer());
  const create = {
    name: ' An ',
    email: ' An@Example.com ',
    tenant_id: tenant,
    role: 'EDITOR',
    password: 'initial-password',
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        UsersService,
        SuperadminAuthService,
        { provide: UsersRepository, useValue: repository },
        { provide: RedisService, useValue: { client: { del } } },
        {
          provide: PrismaService,
          useValue: { users: { findUnique: identity } },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-session'))
        req.session = { userId: id } as Request['session'];
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalInterceptors(new SuccessResponseInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    vi.resetAllMocks();
    identity.mockResolvedValue({
      status: 'ACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    repository.list.mockResolvedValue([[row()], 1]);
    repository.findById.mockResolvedValue(row());
    repository.write.mockResolvedValue(row());
    del.mockResolvedValue(1);
  });

  it('protects every route using current account state', async () => {
    const calls = [
      () => api().get('/api/v1/users'),
      () => api().get(`/api/v1/users/${id}`),
      () => api().post('/api/v1/users').send(create),
      () => api().patch(`/api/v1/users/${id}`).send({ name: 'New' }),
      () =>
        api().patch(`/api/v1/users/${id}/status`).send({ status: 'INACTIVE' }),
      () => api().delete(`/api/v1/users/${id}`),
      () => api().post(`/api/v1/users/${id}/restore`),
      () =>
        api()
          .patch(`/api/v1/users/${id}/password`)
          .send({ newPassword: 'new-password' }),
    ];
    for (const call of calls) await call().expect(401);
    for (const actor of [
      null,
      { status: 'INACTIVE', roles: { code: 'SUPERADMIN' } },
      { status: 'DELETED', roles: { code: 'SUPERADMIN' } },
    ]) {
      identity.mockResolvedValue(actor);
      for (const call of calls)
        await call().set('x-session', 'yes').expect(401);
    }
    for (const role of ['ADMIN', 'EDITOR', null]) {
      identity.mockResolvedValue({
        status: 'ACTIVE',
        roles: role ? { code: role } : null,
      });
      for (const call of calls)
        await call().set('x-session', 'yes').expect(403);
    }
    expect(repository.write).not.toHaveBeenCalled();
  });

  it('returns safe details including DELETED and 404 for missing/out-of-scope users', async () => {
    repository.findById.mockResolvedValue({
      ...row(),
      status: 'DELETED',
      password_hash: 'must-not-leak',
      password: 'must-not-leak',
    });
    const result = await api()
      .get(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .expect(200);
    expect(result.body.data).toMatchObject({
      status: 'DELETED',
      role: 'EDITOR',
      tenant_id: tenant,
    });
    expect(result.body.data).not.toHaveProperty('password_hash');
    expect(result.body.data).not.toHaveProperty('password');
    repository.findById.mockResolvedValue(null);
    await api().get(`/api/v1/users/${id}`).set('x-session', 'yes').expect(404);
  });

  it('combines filters and converts inclusive Vietnam dates to exclusive UTC bounds', async () => {
    const result = await api()
      .get('/api/v1/users')
      .set('x-session', 'yes')
      .query({
        page: 2,
        limit: 5,
        search: ' An ',
        tenant_id: tenant,
        status: 'DELETED',
        created_from: '2026-11-20',
        created_to: '2026-11-20',
        updated_to: '2026-11-21',
      })
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith(2, 5, {
      status: 'DELETED',
      tenant_id: tenant,
      OR: [
        { name: { contains: 'An', mode: 'insensitive' } },
        { email: { contains: 'An', mode: 'insensitive' } },
      ],
      created_at: {
        gte: new Date('2026-11-19T17:00:00Z'),
        lt: new Date('2026-11-20T17:00:00Z'),
      },
      updated_at: { lt: new Date('2026-11-21T17:00:00Z') },
    });
    expect(result.body).toMatchObject({
      success: true,
      data: {
        pagination: {
          page: 2,
          limit: 5,
          total: 1,
          totalPages: 1,
          hasPrevious: true,
          hasNext: false,
        },
      },
    });
    expect(result.body.data.items[0]).not.toHaveProperty('password_hash');
  });

  it.each([
    { page: '0' },
    { limit: '101' },
    { page: '9007199254740991', limit: '100' },
    { tenant_id: 'bad' },
    { status: 'UNKNOWN' },
    { unknown: 'x' },
    { created_from: '2026-02-30' },
    { created_from: '2026-11-21', created_to: '2026-11-20' },
    { updated_from: 'bad' },
  ])('rejects bad list query %j', async (query) => {
    await api()
      .get('/api/v1/users')
      .set('x-session', 'yes')
      .query(query)
      .expect(400);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('defaults to page 1, 10 items and excludes DELETED', async () => {
    await api().get('/api/v1/users').set('x-session', 'yes').expect(200);
    expect(repository.list).toHaveBeenCalledWith(1, 10, {
      status: { not: 'DELETED' },
    });
  });

  it('normalizes create input, hashes passwords, and persists no plain password', async () => {
    const response = await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
      .expect(201);
    const op = repository.write.mock.calls[0][0];
    expect(op).toMatchObject({
      kind: 'create',
      name: 'An',
      email: 'an@example.com',
      tenant_id: tenant,
      role: 'EDITOR',
    });
    expect(op).not.toHaveProperty('password');
    expect(await verify(op.password_hash, create.password)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('password');
  });

  it.each([
    { role: 'SUPERADMIN' },
    { name: ' ' },
    { email: 'bad' },
    { tenant_id: 'bad' },
    { password: 'short' },
    { password: 'a'.repeat(129) },
    { email_verified_at: '2026-01-01' },
  ])('rejects bad create input %j', async (change) => {
    await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send({ ...create, ...change })
      .expect(400);
    expect(repository.write).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { name: null },
    { email: null },
    { role: null },
    { tenant_id: null },
    { status: 'ACTIVE' },
    { password: 'new-password' },
    { email_verified_at: '2026-01-01' },
  ])('rejects empty or forbidden PATCH %j', async (body) => {
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send(body)
      .expect(400);
    expect(repository.write).not.toHaveBeenCalled();
  });

  it('preserves omitted fields and permits clearing the avatar or changing tenant and role', async () => {
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ avatar_url: null })
      .expect(200);
    expect(repository.write).toHaveBeenLastCalledWith(
      { kind: 'update', data: { avatar_url: null } },
      id,
    );
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ tenant_id: target, role: 'ADMIN' })
      .expect(200);
    expect(repository.write).toHaveBeenLastCalledWith(
      { kind: 'update', data: { tenant_id: target, role: 'ADMIN' } },
      id,
    );
  });

  it.each([
    ['users_email_unique', 'User email already exists.'],
    [
      'users_one_active_admin_per_tenant',
      'Tenant already has an ACTIVE ADMIN.',
    ],
  ])('maps unique conflict %s to 409', async (targetName, message) => {
    repository.write.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: '7',
        meta: { target: targetName },
      }),
    );
    const result = await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ name: 'New' })
      .expect(409);
    expect(result.body.message).toBe(message);
    expect(del).not.toHaveBeenCalled();
  });

  it('invalidates identity after successful writes and tolerates cache failure without leaking error details', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    del.mockRejectedValue(new Error('sensitive redis details'));
    try {
      await api()
        .patch(`/api/v1/users/${id}`)
        .set('x-session', 'yes')
        .send({ name: 'New' })
        .expect(200);
      expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
      expect(repository.write.mock.invocationCallOrder[0]).toBeLessThan(
        del.mock.invocationCallOrder[0],
      );
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('60 seconds'));
      expect(JSON.stringify(warn.mock.calls)).not.toContain('sensitive');
    } finally {
      warn.mockRestore();
    }
  });

  it('does not expose or log database write arguments on unexpected failure', async () => {
    repository.write.mockRejectedValue(
      new Error('password_hash=private-hash newPassword=private-password'),
    );
    const errorLog = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    try {
      const result = await api()
        .patch(`/api/v1/users/${id}/password`)
        .set('x-session', 'yes')
        .send({ newPassword: 'private-password' })
        .expect(500);
      expect(result.body).toEqual({
        success: false,
        data: null,
        message: 'Internal server error',
      });
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain('private-');
      expect(del).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
    }
  });

  it('runs a SUPERADMIN lifecycle through all write routes and returns safe password success', async () => {
    await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
      .expect(201);
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ role: 'ADMIN' })
      .expect(200);
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ role: 'EDITOR', tenant_id: target })
      .expect(200);
    await api()
      .patch(`/api/v1/users/${id}/status`)
      .set('x-session', 'yes')
      .send({ status: 'INACTIVE' })
      .expect(200);
    await api()
      .delete(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .expect(200);
    await api()
      .post(`/api/v1/users/${id}/restore`)
      .set('x-session', 'yes')
      .expect(200);
    const response = await api()
      .patch(`/api/v1/users/${id}/password`)
      .set('x-session', 'yes')
      .send({ newPassword: 'new-password' })
      .expect(200);
    expect(response.body.data).toEqual({ success: true });
    const saved = repository.write.mock.lastCall?.[0];
    expect(await verify(saved.password_hash, 'new-password')).toBe(true);
    expect(await verify(saved.password_hash, create.password)).toBe(false);
    expect(del).toHaveBeenCalledTimes(6);
    await api()
      .patch(`/api/v1/users/${id}/status`)
      .set('x-session', 'yes')
      .send({ status: 'DELETED' })
      .expect(400);
  });

  it.each(['short', 'a'.repeat(129)])(
    'rejects invalid password length',
    async (newPassword) => {
      await api()
        .patch(`/api/v1/users/${id}/password`)
        .set('x-session', 'yes')
        .send({ newPassword })
        .expect(400);
    },
  );

  it('documents all routes, query fields, errors and safe response examples', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const paths = Object.entries(doc.paths).filter(([path]) =>
      path.startsWith('/api/v1/users'),
    );
    expect(paths).toHaveLength(5);
    expect(doc.paths['/api/v1/users']?.post?.responses['201']).toBeDefined();
    for (const [, path] of paths)
      for (const op of Object.values(path ?? {})) {
        if (typeof op === 'object' && op && 'responses' in op) {
          for (const code of ['400', '401', '403', '404', '409'])
            expect(op.responses[code]).toBeDefined();
        }
      }
    expect(doc.components?.schemas?.ListUsersQueryDto).toBeUndefined(); // Swagger emits query parameters directly.
    const params = doc.paths['/api/v1/users']?.get?.parameters ?? [];
    expect(params.map((p) => ('name' in p ? p.name : ''))).toContain(
      'created_from',
    );
    expect(JSON.stringify(doc.paths)).not.toContain('password_hash');
  });
});
