import { BadRequestException, UnauthorizedException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Prisma } from '../../../../generated/prisma/client.js';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import {
  authorizationProviders,
  testIdentity,
} from '../../../auth/test/authorization-test.providers.js';
import { identityUnavailableError } from '../../../auth/errors/authorization-errors.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { TenantsController } from '../tenants.controller.js';
import { TenantsRepository } from '../tenants.repository.js';
import { TenantsService } from '../tenants.service.js';

const id = '22222222-2222-4222-8222-222222222222';
const missingId = '33333333-3333-4333-8333-333333333333';
const row = (overrides: Record<string, unknown> = {}) => ({
  id, name: 'Acme', email: 'contact@acme.com', slug: 'acme', status: 'ACTIVE',
  created_at: new Date('2026-11-16T00:00:00Z'), updated_at: new Date('2026-11-16T00:00:00Z'), ...overrides,
});
const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError(code, { code, clientVersion: '7.10.1' });

describe('Tenants API', () => {
  let app: INestApplication;
  const resolveIdentity = vi.fn();
  const cache = new Map<string, string>();
  const redis = {
    client: {
      get: vi.fn(async (key: string) => cache.get(key) ?? null),
      set: vi.fn(async (key: string, value: string, _options: { EX: number }) => {
        cache.set(key, value);
      }),
      incr: vi.fn(async (key: string) => {
        const next = Number(cache.get(key) ?? 0) + 1;
        cache.set(key, String(next));
        return next;
      }),
    },
  };
  const repository = {
    listActive: vi.fn(),
    create: vi.fn(), findById: vi.fn(), list: vi.fn(),
    update: vi.fn(), setStatus: vi.fn(), markDeletedMany: vi.fn(),
  };
  const api = () => request(app.getHttpServer());

  it('serves the static ACTIVE route, follows exact cursors and does not cache pages', async () => {
    const item = row({ created_at: new Date('2026-11-20T00:00:00.123Z') });
    repository.listActive.mockResolvedValueOnce([item, row()]).mockResolvedValueOnce([item]).mockResolvedValueOnce([]);
    const first = await api().get('/api/v1/tenants/active?items_per_page=1').expect(200);
    expect(first.body.data.hasMore).toBe(true);
    expect(first.body.data.items[0]).not.toHaveProperty('cursor_time');
    const token = first.body.data.nextCursor;
    const second = await api().get('/api/v1/tenants/active').query({ items_per_page: 1, cursor: token }).expect(200);
    expect(repository.listActive).toHaveBeenLastCalledWith(1, { v: 1, t: '2026-11-20T00:00:00.123000Z', id });
    expect(second.body.data.nextCursor).toBeNull();
    expect(second.body.data.hasMore).toBe(false);
    const empty = await api().get('/api/v1/tenants/active').expect(200);
    expect(empty.body.data).toEqual({ items: [], nextCursor: null, hasMore: false });
    expect(redis.client.get).not.toHaveBeenCalled();
  });

  it.each(['items_per_page=0', 'items_per_page=101', 'items_per_page=abc', 'cursor=bad', 'cursor=', 'status=ACTIVE', 'items_per_page=1&items_per_page=2'])('rejects invalid active query %s', async (query) => {
    await api().get(`/api/v1/tenants/active?${query}`).expect(400);
    expect(repository.listActive).not.toHaveBeenCalled();
  });

  it('enforces authorization on the static cursor route', async () => {
    await api().get('/api/v1/tenants/active').set('x-test-anonymous', '1').expect(401);
    resolveIdentity.mockRejectedValueOnce(new UnauthorizedException());
    await api().get('/api/v1/tenants/active').expect(401);
    resolveIdentity.mockResolvedValueOnce(testIdentity('ADMIN', 'tenant-1'));
    await api().get('/api/v1/tenants/active').expect(403);
    resolveIdentity.mockRejectedValueOnce(identityUnavailableError(new Error()));
    await api().get('/api/v1/tenants/active').expect(503);
    expect(repository.listActive).not.toHaveBeenCalled();
  });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TenantsController],
      providers: [TenantsService, { provide: TenantsRepository, useValue: repository },
        ...authorizationProviders(resolveIdentity),
        { provide: RedisService, useValue: redis },
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor }],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (!req.get('x-test-anonymous')) req.session = { userId: 'user-1' } as Request['session'];
      next();
    });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
      exceptionFactory: (errors) => new BadRequestException({ message: 'Validation failed', errors: errors.map((e) => ({ field: e.property, messages: Object.values(e.constraints ?? {}) })) }),
    }));
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    cache.clear();
    Object.values(redis.client).forEach((mock) => mock.mockClear());
    Object.values(repository).forEach((mock) => mock.mockReset());
    resolveIdentity.mockReset().mockResolvedValue(testIdentity('SUPERADMIN'));
    repository.create.mockResolvedValue(row());
    repository.findById.mockResolvedValue(row());
    repository.list.mockResolvedValue([[row()], 1]);
    repository.update.mockResolvedValue(row({ status: 'INACTIVE' }));
    repository.setStatus.mockResolvedValue(row({ status: 'INACTIVE', updated_at: new Date('2026-11-16T01:00:00Z') }));
    repository.markDeletedMany.mockResolvedValue({ count: 1 });
  });

  it('caches tenant lists and details for one hour', async () => {
    const service = app.get(TenantsService);
    await service.list({ search: ' acme ' });
    await service.list({ search: 'acme' });
    expect(repository.list).toHaveBeenCalledOnce();
    await service.list({ search: 'other' });
    expect(repository.list).toHaveBeenCalledTimes(2);

    await service.findOne(id);
    await service.findOne(id);
    expect(repository.findById).toHaveBeenCalledOnce();
    expect(redis.client.set).toHaveBeenCalledTimes(3);
    for (const [, , options] of redis.client.set.mock.calls)
      expect(options).toEqual({ EX: 3600 });
  });

  it('invalidates tenant caches after successful writes', async () => {
    const service = app.get(TenantsService);
    await service.list({});
    await service.findOne(id);
    const writes = [
      () => service.create({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }),
      () => service.update(id, { name: 'Acme', email: 'contact@acme.com', slug: 'acme' }),
      () => service.updateStatus(id, { status: 'INACTIVE' }),
      () => service.delete(id),
      () => service.restore(id),
      () => service.deleteMany([id]),
    ];
    for (const [index, write] of writes.entries()) {
      await write();
      expect(redis.client.incr).toHaveBeenCalledTimes(index + 1);
      await service.list({});
      await service.findOne(id);
      expect(repository.list).toHaveBeenCalledTimes(index + 2);
      expect(repository.findById).toHaveBeenCalledTimes(index + 2);
    }
    expect(redis.client.incr).toHaveBeenCalledWith('tenants:cache:version');
    repository.markDeletedMany.mockResolvedValueOnce({ count: 0 });
    await service.deleteMany([id]);
    expect(redis.client.incr).toHaveBeenCalledTimes(writes.length);
  });

  it('registers all routes behind the SUPERADMIN guard', async () => {
    const calls = [
      () => api().post('/api/v1/tenants').send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }),
      () => api().get('/api/v1/tenants'), () => api().get(`/api/v1/tenants/${id}`),
      () => api().put(`/api/v1/tenants/${id}`).send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }),
      () => api().patch(`/api/v1/tenants/${id}/status`).send({ status: 'INACTIVE' }),
      () => api().delete(`/api/v1/tenants/${id}`), () => api().post(`/api/v1/tenants/${id}/restore`),
      () => api().delete('/api/v1/tenants/bulk').send({ selectedIds: [id] }),
    ];
    for (const [index, call] of calls.entries()) await call().set('x-test-session', '1').expect(index === 0 ? 201 : 200);
    expect(resolveIdentity).toHaveBeenCalledTimes(8);
    expect(resolveIdentity).toHaveBeenCalledWith('user-1', expect.anything());
  });

  it('documents all tenant routes and response examples', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const paths = document.paths;
    expect(Object.keys(paths).filter((path) => path.startsWith('/api/v1/tenants'))).toHaveLength(6);
    expect(paths['/api/v1/tenants']?.post?.responses?.['201']).toBeDefined();
    expect(paths['/api/v1/tenants']?.get?.responses?.['200']).toBeDefined();
    expect(paths['/api/v1/tenants/{id}']?.put?.responses?.['200']).toBeDefined();
    expect(paths['/api/v1/tenants/{id}/status']?.patch?.responses?.['409']).toBeDefined();
    expect(paths['/api/v1/tenants/{id}']?.delete?.responses?.['409']).toBeDefined();
    expect(paths['/api/v1/tenants/{id}/restore']?.post?.responses?.['200']).toBeDefined();
    expect(paths['/api/v1/tenants/bulk']?.delete?.requestBody).toBeDefined();
    expect(document.components?.schemas?.CreateTenantDto?.properties).not.toHaveProperty('packageId');
    expect(document.components?.schemas?.UpdateTenantDto?.properties).not.toHaveProperty('packageId');
    expect(paths['/api/v1/tenants']?.post?.responses?.['201']?.content?.['application/json']?.example?.data).not.toHaveProperty('packageId');
  });

  it('creates normalized tenant and rejects packageId and invalid bodies', async () => {
    const result = await api().post('/api/v1/tenants').send({ name: ' Acme ', email: ' Contact@Acme.com ', slug: ' ACME ' }).expect(201);
    expect(repository.create).toHaveBeenCalledWith({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' });
    expect(result.body.data).toMatchObject({ id, email: 'contact@acme.com', status: 'ACTIVE' });
    expect(result.body.data).not.toHaveProperty('packageId');
    expect((await api().get('/api/v1/tenants').expect(200)).body.data.items[0]).not.toHaveProperty('packageId');
    expect((await api().get(`/api/v1/tenants/${id}`).expect(200)).body.data).not.toHaveProperty('packageId');
    for (const body of [
      { name: ' ', email: 'contact@acme.com', slug: 'ok' },
      { name: 'Acme', email: 'bad', slug: 'ok' },
      { name: 'Acme', slug: 'ok' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'bad_slug' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'ok', status: 'ACTIVE' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'ok', packageId: id },
    ])
      await api().post('/api/v1/tenants').send(body).expect(400);
    repository.create.mockRejectedValueOnce(prismaError('P2002'));
    await api().post('/api/v1/tenants').send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }).expect(409);
  });

  it('lists with combined filters, pagination and validation', async () => {
    const result = await api().get('/api/v1/tenants?status=DELETED&search=acme&page=2&items_per_page=5').expect(200);
    expect(repository.list).toHaveBeenCalledWith(2, 5, 'DELETED', 'acme');
    expect(result.body.data.pagination).toEqual({ page: 2, limit: 5, total: 1, totalPages: 1, hasPrevious: true, hasNext: false });
    repository.list.mockResolvedValueOnce([[], 0]);
    const empty = await api().get('/api/v1/tenants').expect(200);
    expect(empty.body.data.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0, hasPrevious: false, hasNext: false });
    for (const query of ['page=0', 'page=abc', 'items_per_page=0', 'items_per_page=101', 'status=UNKNOWN', 'extra=x'])
      await api().get(`/api/v1/tenants?${query}`).expect(400);
  });

  it('reads deleted tenants, distinguishes missing IDs and validates UUID', async () => {
    repository.findById.mockResolvedValueOnce(row({ status: 'DELETED' }));
    expect((await api().get(`/api/v1/tenants/${id}`).expect(200)).body.data.status).toBe('DELETED');
    repository.findById.mockResolvedValueOnce(null);
    await api().get(`/api/v1/tenants/${missingId}`).expect(404);
    await api().get('/api/v1/tenants/invalid').expect(400);
  });

  it('replaces content without changing status and maps write conflicts', async () => {
    const result = await api().put(`/api/v1/tenants/${id}`).send({ name: ' Acme ', email: ' Contact@Acme.com ', slug: ' ACME ' }).expect(200);
    expect(repository.update).toHaveBeenCalledWith(id, { name: 'Acme', email: 'contact@acme.com', slug: 'acme' });
    expect(result.body.data).toMatchObject({ status: 'INACTIVE' });
    expect(result.body.data).not.toHaveProperty('packageId');
    for (const body of [
      { name: ' ', email: 'contact@acme.com', slug: 'acme' },
      { name: 'Acme', email: 'bad', slug: 'acme' },
      { name: 'Acme', slug: 'acme' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'bad_slug' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'acme', status: 'ACTIVE' },
      { name: 'Acme', email: 'contact@acme.com', slug: 'acme', packageId: id },
    ])
      await api().put(`/api/v1/tenants/${id}`).send(body).expect(400);
    repository.update.mockRejectedValueOnce(prismaError('P2002'));
    await api().put(`/api/v1/tenants/${id}`).send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }).expect(409);
    repository.update.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(row({ status: 'DELETED' }));
    await api().put(`/api/v1/tenants/${id}`).send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }).expect(409);
    repository.update.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(null);
    await api().put(`/api/v1/tenants/${id}`).send({ name: 'Acme', email: 'contact@acme.com', slug: 'acme' }).expect(404);
  });

  it('changes status, soft-deletes and restores as INACTIVE with conflict handling', async () => {
    const changed = await api().patch(`/api/v1/tenants/${id}/status`).send({ status: 'INACTIVE' }).expect(200);
    expect(changed.body.data.updatedAt).toBe('2026-11-16T01:00:00.000Z');
    expect(repository.setStatus).toHaveBeenCalledWith(id, { not: 'DELETED' }, 'INACTIVE');
    for (const body of [{ status: 'DELETED' }, { status: 'ACTIVE', name: 'Changed' }])
      await api().patch(`/api/v1/tenants/${id}/status`).send(body).expect(400);
    repository.setStatus.mockResolvedValueOnce(row({ status: 'DELETED' }));
    expect((await api().delete(`/api/v1/tenants/${id}`).expect(200)).body.data.status).toBe('DELETED');
    expect(repository.setStatus).toHaveBeenCalledWith(id, { not: 'DELETED' }, 'DELETED');
    expect((await api().post(`/api/v1/tenants/${id}/restore`).expect(200)).body.data.status).toBe('INACTIVE');
    expect(repository.setStatus).toHaveBeenCalledWith(id, 'DELETED', 'INACTIVE');
    for (const call of [() => api().delete(`/api/v1/tenants/${id}`), () => api().post(`/api/v1/tenants/${id}/restore`)]) {
      repository.setStatus.mockRejectedValueOnce(prismaError('P2025'));
      await call().expect(409);
      repository.setStatus.mockRejectedValueOnce(prismaError('P2025'));
      repository.findById.mockResolvedValueOnce(null);
      await call().expect(404);
    }
  });

  it('bulk soft deletes selected tenants and validates IDs', async () => {
    const result = await api().delete('/api/v1/tenants/bulk').send({ selectedIds: [id] }).expect(200);
    expect(result.body.data).toEqual({ count: 1 });
    expect(repository.markDeletedMany).toHaveBeenCalledExactlyOnceWith([id]);
    for (const body of [
      { selectedIds: [] },
      { selectedIds: [id, id] },
      { selectedIds: ['invalid'] },
      { selectedIds: [id], extra: true },
    ]) await api().delete('/api/v1/tenants/bulk').send(body).expect(400);
    expect(repository.markDeletedMany).toHaveBeenCalledTimes(1);
  });

  it('rejects more than 100 selected tenant IDs', async () => {
    const selectedIds = Array.from(
      { length: 101 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    );
    await api().delete('/api/v1/tenants/bulk').send({ selectedIds }).expect(400);
    expect(repository.markDeletedMany).not.toHaveBeenCalled();
  });
});
