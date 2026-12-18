import { AvatarService } from '../../../auth/services/avatar.service.js';
import { ValidationPipe, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HttpAdapterHost } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { verify } from 'argon2';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { authorizationFromUserRow } from '../../../auth/test/authorization-test.providers.js';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { Prisma } from '../../../../generated/prisma/client.js';
import { UsersController } from '../users.controller.js';
import { UsersRepository } from '../users.repository.js';
import { UsersService } from '../users.service.js';
import { HttpExceptionFilter } from '../../../../common/filters/http-exception.filter.js';

const id = '11111111-1111-4111-8111-111111111111';
const tenant = '22222222-2222-4222-8222-222222222222';
const target = '33333333-3333-4333-8333-333333333333';
const roleId = '55555555-5555-4555-8555-5555555555ab';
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
  const repository = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn(),
    delete: vi.fn(),
    bulkDelete: vi.fn(),
    bulkRestore: vi.fn(),
    restore: vi.fn(),
    updatePassword: vi.fn(),
  };
  const identity = vi.fn();
  const del = vi.fn();
  const cache = new Map<string, string>();
  const get = vi.fn(async (key: string) => cache.get(key) ?? null);
  const set = vi.fn(async (key: string, value: string, _options: { EX: number }) => {
    cache.set(key, value);
  });
  const incr = vi.fn(async (key: string) => {
    const next = Number(cache.get(key) ?? 0) + 1;
    cache.set(key, String(next));
    return next;
  });
  const api = () => request(app.getHttpServer());
  const create = {
    name: ' An ',
    email: ' An@Example.com ',
    tenant_id: tenant,
    role_id: roleId,
    password: 'Initial-Pass-1!',
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        UsersService,
        {
          provide: AvatarService,
          useValue: { toUrl: (value: string | null) => value },
        },
        ...authorizationFromUserRow(identity),
        { provide: UsersRepository, useValue: repository },
        { provide: RedisService, useValue: { client: { del, get, set, incr } } },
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
        req.session = { userId: id, save: (done: () => void) => done() } as unknown as Request['session'];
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
    cache.clear();
    identity.mockResolvedValue({
      status: 'ACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    repository.list.mockResolvedValue([[row()], 1]);
    repository.findById.mockResolvedValue(row());
    for (const method of [
      repository.create,
      repository.update,
      repository.setStatus,
      repository.delete,
      repository.restore,
      repository.updatePassword,
    ])
      method.mockResolvedValue(row());
    del.mockResolvedValue(1);
  });

  it('caches list and detail reads for one hour and checks current authorization on cache hits', async () => {
    const first = await api().get('/api/v1/users').set('x-session', 'yes').expect(200);
    const second = await api().get('/api/v1/users?page=1&items_per_page=10').set('x-session', 'yes').expect(200);
    expect(second.body).toEqual(first.body);
    expect(repository.list).toHaveBeenCalledTimes(1);
    const detail = await api().get(`/api/v1/users/${id}`).set('x-session', 'yes').expect(200);
    const cached = await api().get(`/api/v1/users/${id}`).set('x-session', 'yes').expect(200);
    expect(cached.body).toEqual(detail.body);
    expect(repository.findById).toHaveBeenCalledTimes(1);
    for (const call of set.mock.calls) {
      expect(call[2]).toEqual({ EX: 3600 });
      expect(call[1]).not.toMatch(/password|auth:identity/);
    }
    get.mockClear();
    identity.mockResolvedValue({ status: 'INACTIVE', roles: { code: 'SUPERADMIN' } });
    await api().get('/api/v1/users').set('x-session', 'yes').expect(401);
    await api().get(`/api/v1/users/${id}`).set('x-session', 'yes').expect(401);
    expect(get).not.toHaveBeenCalled();
  });

  it('separates cache entries by pagination, tenant, status, search and user ID', async () => {
    for (const query of ['', 'page=2', 'items_per_page=5', `tenant_id=${tenant}`, 'status=DELETED', 'search=an']) {
      await api().get(`/api/v1/users?${query}`).set('x-session', 'yes').expect(200);
    }
    await api().get('/api/v1/users?search=%20an%20').set('x-session', 'yes').expect(200);
    expect(repository.list).toHaveBeenCalledTimes(6);
    for (const userId of [id, target]) {
      await api().get(`/api/v1/users/${userId}`).set('x-session', 'yes').expect(200);
    }
    expect(repository.findById).toHaveBeenCalledTimes(2);
  });

  it.each(['create', 'update', 'status', 'delete', 'restore', 'password', 'bulk-delete', 'bulk-restore'])('invalidates list and detail cache after %s succeeds', async (action) => {
    const read = async () => {
      await api().get('/api/v1/users').set('x-session', 'yes').expect(200);
      return api().get(`/api/v1/users/${id}`).set('x-session', 'yes').expect(200);
    };
    await read();
    repository.bulkDelete.mockResolvedValue({ deletedCount: 1 });
    repository.bulkRestore.mockResolvedValue({ restoredCount: 1 });
    switch (action) {
      case 'create':
        await api().post('/api/v1/users').set('x-session', 'yes').send(create).expect(201);
        break;
      case 'update':
        await app.get(UsersService).update('platform', id, { name: 'New name' });
        break;
      case 'delete':
        await api().delete(`/api/v1/users/${id}`).set('x-session', 'yes').expect(200);
        break;
      case 'restore':
        await api().post(`/api/v1/users/${id}/restore`).set('x-session', 'yes').expect(200);
        break;
      case 'bulk-delete':
      case 'bulk-restore':
        await api().post(`/api/v1/users/${action}`).set('x-session', 'yes').send({ ids: [id] }).expect(200);
        break;
      default:
        await api().patch(`/api/v1/users/${id}/${action}`).set('x-session', 'yes')
          .send(action === 'status' ? { status: 'INACTIVE' } : { newPassword: 'New-Password-1!' }).expect(200);
    }
    expect(incr).toHaveBeenCalledExactlyOnceWith('users:cache:version');
    repository.findById.mockResolvedValue({ ...row(), name: 'Refreshed' });
    const refreshed = await read();
    expect(refreshed.body.data.name).toBe('Refreshed');
    expect(repository.list).toHaveBeenCalledTimes(2);
    expect(repository.findById).toHaveBeenCalledTimes(2);
  });

  it('keeps read cache on failed writes and batches that change nothing', async () => {
    await api().get('/api/v1/users').set('x-session', 'yes').expect(200);
    repository.update.mockRejectedValueOnce(new Error('write failed'));
    await expect(app.get(UsersService).update('platform', id, { name: 'New' })).rejects.toThrow('Unable to save user.');
    repository.bulkDelete.mockResolvedValue({ deletedCount: 0 });
    repository.bulkRestore.mockResolvedValue({ restoredCount: 0 });
    for (const action of ['bulk-delete', 'bulk-restore']) {
      await api().post(`/api/v1/users/${action}`).set('x-session', 'yes').send({ ids: [id] }).expect(200);
    }
    await api().get('/api/v1/users').set('x-session', 'yes').expect(200);
    expect(repository.list).toHaveBeenCalledTimes(1);
    expect(incr).not.toHaveBeenCalled();
  });

  it('preserves successful writes if read cache invalidation fails', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    incr.mockRejectedValueOnce(new Error('private redis connection details'));
    try {
      await expect(app.get(UsersService).update('platform', id, { name: 'New' })).resolves.toMatchObject({ id });
      expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('one hour'));
      expect(JSON.stringify(warn.mock.calls)).not.toContain('private redis');
    } finally {
      warn.mockRestore();
    }
  });

  it('protects every route using current account state', async () => {
    const calls = [
      () => api().get('/api/v1/users'),
      () => api().get(`/api/v1/users/${id}`),
      () => api().post('/api/v1/users').send(create),
      () =>
        api().patch(`/api/v1/users/${id}/status`).send({ status: 'INACTIVE' }),
      () => api().delete(`/api/v1/users/${id}`),
      () =>
        api()
          .post('/api/v1/users/bulk-delete')
          .send({ ids: [id] }),
      () => api().post(`/api/v1/users/${id}/restore`),
      () =>
        api()
          .post('/api/v1/users/bulk-restore')
          .send({ ids: [id] }),
      () =>
        api()
          .patch(`/api/v1/users/${id}/password`)
          .send({ newPassword: 'New-Password-1!' }),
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
    for (const method of [
      repository.create,
      repository.update,
      repository.setStatus,
      repository.delete,
      repository.restore,
      repository.updatePassword,
    ])
      expect(method).not.toHaveBeenCalled();
  });

  it('returns safe details including DELETED and 404 for missing/out-of-scope users', async () => {
    repository.findById.mockResolvedValue({
      ...row(),
      status: 'DELETED',
      password_hash: 'Must-Not-Leak-1!',
      password: 'Must-Not-Leak-1!',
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
    await api().get(`/api/v1/users/${target}`).set('x-session', 'yes').expect(404);
    await api().get(`/api/v1/users/${target}`).set('x-session', 'yes').expect(404);
    expect(repository.findById).toHaveBeenCalledTimes(3);
  });

  it('combines status and tenant filters', async () => {
    const result = await api()
      .get('/api/v1/users')
      .set('x-session', 'yes')
      .query({
        page: 2,
        items_per_page: 5,
        tenant_id: tenant,
        status: 'DELETED',
        search: ' An ',
      })
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith('platform', 2, 5, {
      status: 'DELETED',
      tenant_id: tenant,
      OR: [
        { name: { contains: 'An', mode: 'insensitive' } },
        { email: { contains: 'An', mode: 'insensitive' } },
      ],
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

  it('filters users holding a role', async () => {
    await api()
      .get('/api/v1/users')
      .set('x-session', 'yes')
      .query({ role_id: roleId })
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith('platform', 1, 10, {
      status: { not: 'DELETED' },
      role_id: roleId,
    });
  });

  it('filters users who can be given a role', async () => {
    await api()
      .get('/api/v1/users')
      .set('x-session', 'yes')
      .query({ exclude_role_id: roleId })
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith('platform', 1, 10, {
      AND: [
        { status: { not: 'DELETED' } },
        {
          OR: [
            { role_id: null },
            {
              role_id: { not: roleId },
              roles: { is: { code: { notIn: ['ADMIN', 'SUPERADMIN'] } } },
            },
          ],
        },
      ],
    });
  });

  it.each([
    { page: '0' },
    { items_per_page: '101' },
    { page: '9007199254740991', items_per_page: '100' },
    { role_id: 'bad' },
    { exclude_role_id: 'bad' },
    { tenant_id: 'bad' },
    { status: 'UNKNOWN' },
    { unknown: 'x' },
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
    expect(repository.list).toHaveBeenCalledWith('platform', 1, 10, {
      status: { not: 'DELETED' },
    });
  });

  it('normalizes create input, hashes passwords, and persists no plain password', async () => {
    const response = await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
      .expect(201);
    const op = repository.create.mock.calls[0][1];
    expect(op).toMatchObject({
      name: 'An',
      email: 'an@example.com',
      tenant_id: tenant,
      role_id: roleId,
    });
    expect(op).not.toHaveProperty('password');
    expect(op).not.toHaveProperty('role');
    expect(await verify(op.password_hash, create.password)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('password');
  });

  it.each([
    { role: 'SUPERADMIN' },
    { role: 'EDITOR' },
    { role_id: 'EDITOR' },
    { role_id: null },
    { confirmPassword: 'Initial-Pass-1!' },
    { name: ' ' },
    { email: 'bad' },
    { tenant_id: 'bad' },
    { password: 'short' },
    { password: 'a'.repeat(129) },
    { password: 'alllowercase!!' },
    { password: 'ALLUPPERCASE!!' },
    { password: 'NoSpecialChars12' },
    { email_verified_at: '2026-01-01' },
  ])('rejects bad create input %j', async (change) => {
    await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send({ ...create, ...change })
      .expect(400);
    for (const method of [
      repository.create,
      repository.update,
      repository.setStatus,
      repository.delete,
      repository.restore,
      repository.updatePassword,
    ])
      expect(method).not.toHaveBeenCalled();
  });

  it.each(['name', 'email', 'password', 'tenant_id', 'role_id'] as const)(
    'requires %s even when the other create fields are valid',
    async (field) => {
      const body = { ...create };
      delete (body as Partial<typeof create>)[field];
      await api().post('/api/v1/users').set('x-session', 'yes').send(body).expect(400);
      expect(repository.create).not.toHaveBeenCalled();
    },
  );

  it('rejects the legacy role payload without role_id', async () => {
    const { role_id: _roleId, ...body } = create;
    await api().post('/api/v1/users').set('x-session', 'yes')
      .send({ ...body, role: 'EDITOR' }).expect(400);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('normalizes role and tenant UUIDs and preserves the supplied password', async () => {
    const tenantId = 'abcdefab-abcd-4abc-8abc-abcdefabcdef';
    const password = '  Valid Password!  ';
    await api().post('/api/v1/users').set('x-session', 'yes')
      .send({ ...create, role_id: roleId.toUpperCase(), tenant_id: tenantId.toUpperCase(), password }).expect(201);
    const persisted = repository.create.mock.lastCall?.[1];
    expect(persisted).toMatchObject({ role_id: roleId, tenant_id: tenantId });
    expect(await verify(persisted.password_hash, password)).toBe(true);
  });

  it.each([
    {},
    { name: null },
    { name: '  ' },
    { role_id: null },
    { role_id: '' },
    { role_id: 'not-a-uuid' },
    { email: 'not-an-email' },
    { email: null },
    { role: 'ADMIN' },
    { tenant_id: target },
    { status: 'ACTIVE' },
  ])('rejects PATCH body %j without writes', async (body) => {
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send(body)
      .expect(400);
    expect(repository.update).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it.each([
    { email: 'new@example.com' },
    { role_id: '55555555-5555-4555-8555-555555555555' },
    { name: 'New', role_id: '55555555-5555-4555-8555-555555555555' },
  ])('accepts PATCH body %j', async (body) => {
    repository.update.mockResolvedValue(row());
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send(body)
      .expect(200);
    expect(repository.update).toHaveBeenCalledWith('platform', id, body);
  });

  it('trims and lowercases the email passed to the update', async () => {
    repository.update.mockResolvedValue(row());
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ email: ' New@Example.com ' })
      .expect(200);
    expect(repository.update).toHaveBeenCalledWith('platform', id, {
      email: 'new@example.com',
    });
  });

  it('passes only the trimmed name to the update', async () => {
    repository.update.mockResolvedValue(row());
    await api()
      .patch(`/api/v1/users/${id}`)
      .set('x-session', 'yes')
      .send({ name: ' New ' })
      .expect(200);
    expect(repository.update).toHaveBeenCalledWith('platform', id, { name: 'New' });
    expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
  });

  it.each([
    ['users_email_unique', 'User email already exists.'],
    [
      'users_one_active_admin_per_tenant',
      'Tenant already has an ACTIVE ADMIN.',
    ],
  ])('maps unique conflict %s to 409', async (targetName, message) => {
    repository.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: '7',
        meta: { target: targetName },
      }),
    );
    const result = await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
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
        .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
        .expect(201);
      expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
      expect(repository.create.mock.invocationCallOrder[0]).toBeLessThan(
        del.mock.invocationCallOrder[0],
      );
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('60 seconds'));
      expect(JSON.stringify(warn.mock.calls)).not.toContain('sensitive');
    } finally {
      warn.mockRestore();
    }
  });

  it.each(['create', 'password'] as const)('does not expose or log %s arguments on unexpected failure', async (action) => {
    const method = action === 'create' ? repository.create : repository.updatePassword;
    method.mockRejectedValue(
      new Error('password_hash=private-hash newPassword=private-password'),
    );
    const errorLog = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const call = action === 'create'
        ? api().post('/api/v1/users').send({ ...create, password: 'Private-Pass-1!' })
        : api().patch(`/api/v1/users/${id}/password`).send({ newPassword: 'Private-Pass-1!' });
      const result = await call.set('x-session', 'yes').expect(500);
      expect(result.body).toEqual({
        success: false,
        data: null,
        message: 'Internal server error',
      });
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain('private-');
      expect(consoleLog).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
      consoleLog.mockRestore();
    }
  });

  it('runs a SUPERADMIN lifecycle through all write routes and returns safe password success', async () => {
    await api()
      .post('/api/v1/users')
      .set('x-session', 'yes')
      .send(create)
      .expect(201);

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
      .send({ newPassword: 'New-Password-1!' })
      .expect(200);
    expect(response.body.data).toEqual({ success: true });
    const saved = repository.updatePassword.mock.lastCall?.[2];
    expect(await verify(saved, 'New-Password-1!')).toBe(true);
    expect(await verify(saved, create.password)).toBe(false);
    expect(del).toHaveBeenCalledTimes(4);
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

  it.each([
    {},
    { ids: null },
    { ids: id },
    { ids: [] },
    { ids: ['invalid'] },
    { ids: [tenant, tenant.toUpperCase()] },
    { ids: [id], other: true },
    { ids: Array.from({ length: 101 }, () => randomUUID()) },
  ])('rejects invalid bulk body %j', async (body) => {
    await api()
      .post('/api/v1/users/bulk-delete')
      .set('x-session', 'yes')
      .send(body)
      .expect(400);
    expect(repository.bulkDelete).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it.each([1, 100])(
    'deletes %i users and clears identity caches after commit',
    async (count) => {
      const ids = Array.from({ length: count }, () => randomUUID());
      repository.bulkDelete.mockImplementation(async () => {
        expect(del).not.toHaveBeenCalled();
        return { deletedCount: count };
      });
      const result = await api()
        .post('/api/v1/users/bulk-delete')
        .set('x-session', 'yes')
        .send({ ids })
        .expect(200);
      expect(result.body.data).toEqual({ deletedCount: count });
      expect(result.body.success).toBe(true);
      expect(del).toHaveBeenCalledTimes(count);
      for (const id of ids)
        expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
    },
  );

  it('continues cache cleanup after Redis failure', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    repository.bulkDelete.mockResolvedValue({ deletedCount: 2 });
    del.mockRejectedValueOnce(new Error('redis unavailable'));
    await api()
      .post('/api/v1/users/bulk-delete')
      .set('x-session', 'yes')
      .send({ ids: [id, target] })
      .expect(200);
    expect(del).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('hides internal bulk write errors and does not clear caches', async () => {
    repository.bulkDelete.mockRejectedValue(
      new Error('private-write-arguments'),
    );
    const result = await api()
      .post('/api/v1/users/bulk-delete')
      .set('x-session', 'yes')
      .send({ ids: [id] })
      .expect(500);
    expect(JSON.stringify(result.body)).not.toContain(
      'private-write-arguments',
    );
    expect(del).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { ids: null },
    { ids: id },
    { ids: [] },
    { ids: ['invalid'] },
    { ids: [tenant, tenant.toUpperCase()] },
    { ids: [id], other: true },
    { ids: Array.from({ length: 101 }, () => randomUUID()) },
  ])('rejects invalid bulk body %j', async (body) => {
    await api()
      .post('/api/v1/users/bulk-restore')
      .set('x-session', 'yes')
      .send(body)
      .expect(400);
    expect(repository.bulkRestore).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it.each([1, 100])(
    'restores %i users and clears identity caches after commit',
    async (count) => {
      const ids = Array.from({ length: count }, () => randomUUID());
      repository.bulkRestore.mockImplementation(async () => {
        expect(del).not.toHaveBeenCalled();
        return { restoredCount: count };
      });
      const result = await api()
        .post('/api/v1/users/bulk-restore')
        .set('x-session', 'yes')
        .send({ ids })
        .expect(200);
      expect(result.body.data).toEqual({ restoredCount: count });
      expect(result.body.success).toBe(true);
      expect(del).toHaveBeenCalledTimes(count);
      for (const id of ids)
        expect(del).toHaveBeenCalledWith(`auth:identity:${id}`);
    },
  );

  it('continues cache cleanup after Redis failure', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    repository.bulkRestore.mockResolvedValue({ restoredCount: 2 });
    del.mockRejectedValueOnce(new Error('redis unavailable'));
    await api()
      .post('/api/v1/users/bulk-restore')
      .set('x-session', 'yes')
      .send({ ids: [id, target] })
      .expect(200);
    expect(del).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('hides internal bulk write errors and does not clear caches', async () => {
    repository.bulkRestore.mockRejectedValue(
      new Error('private-write-arguments'),
    );
    const result = await api()
      .post('/api/v1/users/bulk-restore')
      .set('x-session', 'yes')
      .send({ ids: [id] })
      .expect(500);
    expect(JSON.stringify(result.body)).not.toContain(
      'private-write-arguments',
    );
    expect(del).not.toHaveBeenCalled();
  });

  it('documents all routes, query fields, errors and safe response examples', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const paths = Object.entries(doc.paths).filter(([path]) =>
      path.startsWith('/api/v1/users'),
    );
    expect(paths).toHaveLength(7);
    expect(doc.paths['/api/v1/users/{id}']?.patch).toBeDefined();
    expect(doc.paths['/api/v1/users']?.post?.responses['201']).toBeDefined();
    const schema = doc.components?.schemas?.CreateUserDto;
    expect(schema && 'properties' in schema ? schema.required?.slice().sort() : []).toEqual(
      ['name', 'email', 'password', 'tenant_id', 'role_id'].sort(),
    );
    expect(schema && 'properties' in schema ? schema.properties?.role_id : undefined).toMatchObject({ format: 'uuid' });
    expect(schema && 'properties' in schema ? schema.properties : {}).not.toHaveProperty('role');
    for (const [, path] of paths)
      for (const op of Object.values(path ?? {})) {
        if (typeof op === 'object' && op && 'responses' in op) {
          for (const code of ['400', '401', '403', '404', '409'])
            expect(op.responses[code]).toBeDefined();
        }
      }
    expect(doc.components?.schemas?.ListUsersQueryDto).toBeUndefined(); // Swagger emits query parameters directly.
    const params = doc.paths['/api/v1/users']?.get?.parameters ?? [];
    expect(params.map((p) => ('name' in p ? p.name : '')).sort()).toEqual(['exclude_role_id', 'items_per_page', 'page', 'role_id', 'search', 'status', 'tenant_id']);
    expect(JSON.stringify(doc.paths)).not.toContain('password_hash');
  });
});
