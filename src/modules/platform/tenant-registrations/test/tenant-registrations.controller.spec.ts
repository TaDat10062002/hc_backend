import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Prisma } from '../../../../generated/prisma/client.js';
import { authorizationFromUserRow } from '../../../auth/test/authorization-test.providers.js';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { TenantRegistrationsController } from '../tenant-registrations.controller.js';
import { TenantRegistrationsRepository } from '../tenant-registrations.repository.js';
import { TenantRegistrationsService } from '../tenant-registrations.service.js';

const id = '33333333-3333-4333-8333-333333333333';
const tenantId = '22222222-2222-4222-8222-222222222222';
const packageId = '11111111-1111-4111-8111-111111111111';
const otherId = '44444444-4444-4444-8444-444444444444';
const upgradeDates = {
  started_at: '2026-11-19T00:00:00Z',
  ended_at: '2027-11-19T00:00:00Z',
};
const row = (overrides: Record<string, unknown> = {}) => ({
  id,
  tenant_id: tenantId,
  package_id: packageId,
  status: 'PENDING',
  started_at: null,
  ended_at: null,
  created_at: new Date('2026-11-18T00:00:00Z'),
  updated_at: new Date('2026-11-18T00:00:00Z'),
  tenants: { email: 'contact@acme.com' },
  packages: {
    id: packageId,
    code: 'PRO',
    name: 'Pro',
    description: 'Gói Pro',
    max_users: 15,
  },
  ...overrides,
});
const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(code, {
    code,
    clientVersion: '7.10.1',
  });

describe('Tenant registrations API', () => {
  let app: INestApplication;
  const findUser = vi.fn();
  const cache = new Map<string, string>();
  const redis = {
    client: {
      get: vi.fn(async (key: string) => cache.get(key) ?? null),
      set: vi.fn(
        async (key: string, value: string, _options: { EX: number }) => {
          cache.set(key, value);
        },
      ),
      incr: vi.fn(async (key: string) => {
        const next = Number(cache.get(key) ?? 0) + 1;
        cache.set(key, String(next));
        return next;
      }),
    },
  };
  const repository = {
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    updatePending: vi.fn(),
    deletePending: vi.fn(),
    deletePendingMany: vi.fn(),
    activate: vi.fn(),
    changePackage: vi.fn(),
  };
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TenantRegistrationsController],
      providers: [
        TenantRegistrationsService,
        { provide: TenantRegistrationsRepository, useValue: repository },
        { provide: RedisService, useValue: redis },
        {
          provide: PrismaService,
          useValue: { users: { findUnique: findUser } },
        },
        ...authorizationFromUserRow(findUser),
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-test-session'))
        req.session = {
          userId: 'user-1',
          save: (done: () => void) => done(),
        } as unknown as Request['session'];
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: (errors) =>
          new BadRequestException({
            message: 'Validation failed',
            errors: errors.map((error) => ({
              field: error.property,
              messages: Object.values(error.constraints ?? {}),
            })),
          }),
      }),
    );
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    cache.clear();
    Object.values(redis.client).forEach((mock) => mock.mockClear());
    findUser
      .mockReset()
      .mockResolvedValue({ status: 'ACTIVE', roles: { code: 'SUPERADMIN' } });
    Object.values(repository).forEach((mock) => mock.mockReset());
    repository.create.mockResolvedValue(row());
    repository.findById.mockResolvedValue(row());
    repository.list.mockResolvedValue([[row()], 1]);
    repository.updatePending.mockResolvedValue(
      row({ updated_at: new Date('2026-11-18T01:00:00Z') }),
    );
    repository.deletePending.mockResolvedValue({ count: 1 });
    repository.deletePendingMany.mockResolvedValue({ count: 1 });
    repository.activate.mockResolvedValue({
      kind: 'activated',
      registration: row({
        status: 'ACTIVE',
        started_at: new Date('2026-11-18T00:00:00Z'),
        ended_at: new Date('2027-11-18T00:00:00Z'),
      }),
      admin: {
        id: otherId,
        name: 'Acme',
        email: 'contact@acme.com',
        tenant_id: tenantId,
        status: 'ACTIVE',
        created_at: new Date(),
        updated_at: new Date(),
      },
      permissions: [
        {
          permission_code: 'user.read',
          name: 'Xem người dùng',
          description: 'Xem',
          group_code: 'user',
          display_order: 10,
        },
      ],
    });
  });

  it('caches repeated list and detail reads for one hour and rechecks authorization', async () => {
    const firstList = await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(200);
    const secondList = await api()
      .get('/api/v1/tenant-registrations?page=1&items_per_page=10')
      .set('x-test-session', '1')
      .expect(200);
    expect(secondList.body).toEqual(firstList.body);
    expect(repository.list).toHaveBeenCalledTimes(1);
    const firstDetail = await api()
      .get(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    const secondDetail = await api()
      .get(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(secondDetail.body).toEqual(firstDetail.body);
    expect(repository.findById).toHaveBeenCalledTimes(1);
    for (const call of redis.client.set.mock.calls)
      expect(call[2]).toEqual({ EX: 3600 });
    redis.client.get.mockClear();
    findUser.mockResolvedValue({ status: 'ACTIVE', roles: { code: 'ADMIN' } });
    await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(403);
    await api()
      .get(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(403);
    expect(redis.client.get).not.toHaveBeenCalled();
  });

  it('separates list filters and normalizes search whitespace in cache keys', async () => {
    for (const query of [
      '',
      'page=2',
      'items_per_page=5',
      `tenantId=${tenantId}`,
      'status=ACTIVE',
      'search=pro',
    ]) {
      await api()
        .get(`/api/v1/tenant-registrations?${query}`)
        .set('x-test-session', '1')
        .expect(200);
    }
    await api()
      .get('/api/v1/tenant-registrations?search=%20pro%20')
      .set('x-test-session', '1')
      .expect(200);
    expect(repository.list).toHaveBeenCalledTimes(6);
    for (const registrationId of [id, otherId]) {
      await api()
        .get(`/api/v1/tenant-registrations/${registrationId}`)
        .set('x-test-session', '1')
        .expect(200);
    }
    expect(repository.findById).toHaveBeenCalledTimes(2);
  });

  it.each([
    'create',
    'update',
    'delete',
    'bulk',
    'activate',
    'upgrade',
    'downgrade',
  ])('invalidates list and detail cache after %s succeeds', async (action) => {
    const read = async () => {
      await api()
        .get('/api/v1/tenant-registrations')
        .set('x-test-session', '1')
        .expect(200);
      return api()
        .get(`/api/v1/tenant-registrations/${id}`)
        .set('x-test-session', '1')
        .expect(200);
    };
    await read();
    repository.changePackage.mockResolvedValue(row());
    switch (action) {
      case 'create':
        await api()
          .post('/api/v1/tenant-registrations')
          .set('x-test-session', '1')
          .send({ tenantId, packageId })
          .expect(201);
        break;
      case 'update':
        await api()
          .put(`/api/v1/tenant-registrations/${id}`)
          .set('x-test-session', '1')
          .send({ packageId })
          .expect(200);
        break;
      case 'delete':
        await api()
          .delete(`/api/v1/tenant-registrations/${id}`)
          .set('x-test-session', '1')
          .expect(200);
        break;
      case 'bulk':
        await api()
          .delete('/api/v1/tenant-registrations/bulk')
          .set('x-test-session', '1')
          .send({ selectedIds: [id] })
          .expect(200);
        break;
      case 'activate':
        await api()
          .post(`/api/v1/tenant-registrations/${id}/active`)
          .set('x-test-session', '1')
          .send({
            startedAt: upgradeDates.started_at,
            endedAt: upgradeDates.ended_at,
          })
          .expect(200);
        break;
      default:
        await api()
          .post(`/api/v1/tenant-registrations/${id}/${action}`)
          .set('x-test-session', '1')
          .send(action === 'upgrade' ? upgradeDates : {})
          .expect(200);
    }
    expect(
      redis.client.incr.mock.calls.filter(
        ([key]) => key === 'tenant-registrations:cache:version',
      ),
    ).toHaveLength(1);
    if (action === 'activate')
      expect(redis.client.incr).toHaveBeenCalledWith('users:cache:version');
    repository.findById.mockResolvedValue(row({ status: 'ACTIVE' }));
    const refreshed = await read();
    expect(refreshed.body.data.status).toBe('ACTIVE');
    expect(repository.list).toHaveBeenCalledTimes(2);
    expect(repository.findById).toHaveBeenCalledTimes(2);
  });

  it('keeps cache when a mutation fails or bulk deletion changes nothing', async () => {
    await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(200);
    repository.create.mockRejectedValueOnce(prismaError('P2002'));
    await api()
      .post('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .send({ tenantId, packageId })
      .expect(409);
    repository.changePackage.mockRejectedValueOnce(new ConflictException());
    await api()
      .post(`/api/v1/tenant-registrations/${id}/downgrade`)
      .set('x-test-session', '1')
      .expect(409);
    repository.activate.mockResolvedValueOnce({ kind: 'active' });
    await api()
      .post(`/api/v1/tenant-registrations/${id}/active`)
      .set('x-test-session', '1')
      .send({
        startedAt: upgradeDates.started_at,
        endedAt: upgradeDates.ended_at,
      })
      .expect(409);
    repository.deletePendingMany.mockResolvedValueOnce({ count: 0 });
    await api()
      .delete('/api/v1/tenant-registrations/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds: [id] })
      .expect(200);
    await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(200);
    expect(redis.client.incr).not.toHaveBeenCalled();
    expect(repository.list).toHaveBeenCalledTimes(1);
  });

  it('requires current ACTIVE SUPERADMIN for every route', async () => {
    const routes = () => [
      () =>
        api()
          .post('/api/v1/tenant-registrations')
          .send({ tenantId, packageId }),
      () => api().get('/api/v1/tenant-registrations'),
      () => api().get(`/api/v1/tenant-registrations/${id}`),
      () => api().put(`/api/v1/tenant-registrations/${id}`).send({ packageId }),
      () => api().delete(`/api/v1/tenant-registrations/${id}`),
      () =>
        api()
          .delete('/api/v1/tenant-registrations/bulk')
          .send({ selectedIds: [id] }),
      () =>
        api().post(`/api/v1/tenant-registrations/${id}/active`).send({
          startedAt: '2026-11-18T00:00:00Z',
          endedAt: '2027-11-18T00:00:00Z',
        }),
      () =>
        api()
          .post(`/api/v1/tenant-registrations/${id}/upgrade`)
          .send(upgradeDates),
      () => api().post(`/api/v1/tenant-registrations/${id}/downgrade`),
    ];
    for (const call of routes()) await call().expect(401);
    for (const user of [
      null,
      { status: 'INACTIVE', roles: { code: 'SUPERADMIN' } },
    ]) {
      findUser.mockResolvedValue(user);
      for (const call of routes())
        await call().set('x-test-session', '1').expect(401);
    }
    findUser.mockResolvedValue({ status: 'ACTIVE', roles: { code: 'ADMIN' } });
    for (const call of routes())
      await call().set('x-test-session', '1').expect(403);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('creates PENDING registration and rejects duplicate or invalid references', async () => {
    const created = await api()
      .post('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .send({ tenantId, packageId })
      .expect(201);
    expect(repository.create).toHaveBeenCalledWith(tenantId, packageId);
    expect(created.body.data).toMatchObject({
      tenantId,
      tenantEmail: 'contact@acme.com',
      packageId,
      status: 'PENDING',
      package: {
        id: packageId,
        code: 'PRO',
        name: 'Pro',
        description: 'Gói Pro',
        maxUsers: 15,
      },
    });
    for (const body of [
      { tenantId },
      { packageId },
      { tenantId: 'bad', packageId },
      { tenantId, packageId: 'bad' },
      { tenantId, packageId, status: 'ACTIVE' },
    ])
      await api()
        .post('/api/v1/tenant-registrations')
        .send(body)
        .set('x-test-session', '1')
        .expect(400);
    repository.create.mockRejectedValueOnce(prismaError('P2003'));
    await api()
      .post('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .send({ tenantId, packageId })
      .expect(400);
    repository.create.mockRejectedValueOnce(prismaError('P2002'));
    await api()
      .post('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .send({ tenantId, packageId })
      .expect(409);
  });

  it('maps concurrent duplicate creation to one success and one 409', async () => {
    let written = false;
    repository.create.mockImplementation(async () => {
      if (written) throw prismaError('P2002');
      written = true;
      return row();
    });
    const results = await Promise.all([
      api()
        .post('/api/v1/tenant-registrations')
        .set('x-test-session', '1')
        .send({ tenantId, packageId }),
      api()
        .post('/api/v1/tenant-registrations')
        .set('x-test-session', '1')
        .send({ tenantId, packageId }),
    ]);
    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([201, 409]);
  });

  it('lists filtered registrations with current email, package fields and pagination', async () => {
    repository.list.mockResolvedValueOnce([
      [row({ tenants: { email: 'new@acme.com' } })],
      3,
    ]);
    const result = await api()
      .get(
        `/api/v1/tenant-registrations?page=2&items_per_page=1&tenantId=${tenantId}&status=PENDING`,
      )
      .set('x-test-session', '1')
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith(
      2,
      1,
      tenantId,
      'PENDING',
      undefined,
    );
    expect(result.body.data.items[0]).toMatchObject({
      tenantEmail: 'new@acme.com',
      package: { maxUsers: 15 },
    });
    expect(result.body.data.pagination).toEqual({
      page: 2,
      limit: 1,
      total: 3,
      totalPages: 3,
      hasPrevious: true,
      hasNext: true,
    });
    repository.list.mockResolvedValueOnce([[], 0]);
    const empty = await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(200);
    expect(empty.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasPrevious: false,
      hasNext: false,
    });
    for (const query of [
      'page=0',
      'items_per_page=101',
      'tenantId=bad',
      'status=BAD',
      'extra=x',
    ])
      await api()
        .get(`/api/v1/tenant-registrations?${query}`)
        .set('x-test-session', '1')
        .expect(400);
  });

  it('searches tenant email or package across the paginated list', async () => {
    repository.list.mockResolvedValueOnce([[row()], 2]);
    const result = await api()
      .get(
        '/api/v1/tenant-registrations?page=2&items_per_page=1&status=PENDING&search=%20pro%20',
      )
      .set('x-test-session', '1')
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith(
      2,
      1,
      undefined,
      'PENDING',
      'pro',
    );
    expect(result.body.data.pagination).toMatchObject({
      total: 2,
      totalPages: 2,
    });
  });

  it('returns detail, current tenant email, 404 and UUID validation', async () => {
    repository.findById.mockResolvedValueOnce(
      row({ tenants: { email: 'changed@acme.com' } }),
    );
    const detail = await api()
      .get(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(detail.body.data.tenantEmail).toBe('changed@acme.com');
    repository.findById.mockResolvedValueOnce(null);
    await api()
      .get(`/api/v1/tenant-registrations/${otherId}`)
      .set('x-test-session', '1')
      .expect(404);
    await api()
      .get('/api/v1/tenant-registrations/bad')
      .set('x-test-session', '1')
      .expect(400);
  });

  it('changes package only while PENDING and preserves tenant and status', async () => {
    const newPackage = {
      id: otherId,
      code: 'ULTRA',
      name: 'Ultra',
      description: null,
      max_users: 25,
    };
    repository.updatePending.mockResolvedValueOnce(
      row({ package_id: otherId, packages: newPackage }),
    );
    const result = await api()
      .put(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .send({ packageId: otherId })
      .expect(200);
    expect(repository.updatePending).toHaveBeenCalledWith(id, otherId);
    expect(result.body.data).toMatchObject({
      tenantId,
      packageId: otherId,
      status: 'PENDING',
      package: { code: 'ULTRA', maxUsers: 25 },
    });
    for (const body of [
      {},
      { packageId: 'bad' },
      { packageId, tenantId },
      { packageId, status: 'ACTIVE' },
    ])
      await api()
        .put(`/api/v1/tenant-registrations/${id}`)
        .send(body)
        .set('x-test-session', '1')
        .expect(400);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2003'));
    await api()
      .put(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .send({ packageId })
      .expect(400);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
    await api()
      .put(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .send({ packageId })
      .expect(409);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(null);
    await api()
      .put(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .send({ packageId })
      .expect(404);
  });

  it('hard-deletes only PENDING and distinguishes missing from ACTIVE', async () => {
    const deleted = await api()
      .delete(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(deleted.body.data).toEqual({ id });
    await api()
      .post('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .send({ tenantId, packageId })
      .expect(201);
    repository.deletePending.mockResolvedValue({ count: 0 });
    repository.findById.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
    await api()
      .delete(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(409);
    repository.findById.mockResolvedValueOnce(null);
    await api()
      .delete(`/api/v1/tenant-registrations/${otherId}`)
      .set('x-test-session', '1')
      .expect(404);
  });

  it('bulk hard-deletes pending registrations and validates selected IDs', async () => {
    repository.deletePendingMany.mockResolvedValueOnce({ count: 1 });
    const result = await api()
      .delete('/api/v1/tenant-registrations/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds: [id, otherId] })
      .expect(200);
    expect(repository.deletePendingMany).toHaveBeenCalledWith([id, otherId]);
    expect(result.body.data).toEqual({ count: 1 });
    for (const body of [
      {},
      { selectedIds: [] },
      { selectedIds: [id, id] },
      { selectedIds: ['bad'] },
      { selectedIds: [id], extra: true },
      {
        selectedIds: Array.from(
          { length: 101 },
          (_, index) =>
            `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        ),
      },
    ])
      await api()
        .delete('/api/v1/tenant-registrations/bulk')
        .set('x-test-session', '1')
        .send(body)
        .set('x-test-session', '1')
        .expect(400);
  });

  it('validates activation dates and returns ADMIN details only on success', async () => {
    const url = `/api/v1/tenant-registrations/${id}/active`;
    const dates = {
      startedAt: '2026-11-18T00:00:00Z',
      endedAt: '2027-11-18T00:00:00Z',
    };
    const result = await api()
      .post(url)
      .set('x-test-session', '1')
      .send(dates)
      .expect(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body.data).toMatchObject({
      registration: {
        status: 'ACTIVE',
        startedAt: new Date(dates.startedAt).toISOString(),
        endedAt: new Date(dates.endedAt).toISOString(),
      },
      admin: {
        name: 'Acme',
        email: 'contact@acme.com',
        tenantId,
        role: 'ADMIN',
        initialPassword: '123456789',
      },
      permissions: [{ code: 'user.read', groupCode: 'user', displayOrder: 10 }],
    });
    expect(JSON.stringify(result.body)).not.toContain('password_hash');
    expect(repository.activate).toHaveBeenCalledWith(
      id,
      new Date(dates.startedAt),
      new Date(dates.endedAt),
      expect.stringMatching(/^\$argon2/),
    );
    for (const invalid of [
      { startedAt: dates.startedAt },
      { startedAt: '2026-11-18T00:00:00', endedAt: dates.endedAt },
      { startedAt: dates.endedAt, endedAt: dates.startedAt },
      { ...dates, extra: true },
    ])
      await api()
        .post(url)
        .set('x-test-session', '1')
        .send(invalid)
        .expect(400);
    await api().post(url).set('x-test-session', '1').send({}).expect(400);
    await api()
      .post('/api/v1/tenant-registrations/bad/active')
      .set('x-test-session', '1')
      .send(dates)
      .expect(400);
  });

  it('distinguishes missing, active and duplicate email without exposing the password', async () => {
    const url = `/api/v1/tenant-registrations/${id}/active`;
    const dates = {
      startedAt: '2026-11-18T00:00:00Z',
      endedAt: '2027-11-18T00:00:00Z',
    };
    for (const [outcome, status] of [
      ['missing', 404],
      ['active', 409],
    ] as const) {
      repository.activate.mockResolvedValueOnce({ kind: outcome });
      const response = await api()
        .post(url)
        .set('x-test-session', '1')
        .send(dates)
        .expect(status);
      expect(JSON.stringify(response.body)).not.toContain('123456789');
    }
    repository.activate.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('ADMIN conflict', {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: 'users_one_active_admin_per_tenant' },
      }),
    );
    const response = await api()
      .post(url)
      .set('x-test-session', '1')
      .send(dates)
      .expect(409);
    expect(JSON.stringify(response.body)).not.toContain('123456789');
  });

  it('activates HC_FREE without dates and keeps HC_PRO dates required', async () => {
    const url = `/api/v1/tenant-registrations/${id}/active`;
    const free = row({ packages: { ...row().packages, code: 'HC_FREE' } });
    repository.findById.mockResolvedValueOnce(free);
    const activated = await repository.activate.getMockImplementation()!();
    repository.activate.mockResolvedValueOnce({
      ...activated,
      registration: { ...free, status: 'ACTIVE' },
    });
    const result = await api()
      .post(url)
      .set('x-test-session', '1')
      .send({})
      .expect(200);
    expect(result.body.data.registration).toMatchObject({
      status: 'ACTIVE',
      startedAt: null,
      endedAt: null,
      package: { code: 'HC_FREE' },
    });
    expect(repository.activate).toHaveBeenCalledWith(
      id,
      null,
      null,
      expect.stringMatching(/^\$argon2/),
    );
    repository.activate.mockClear();
    for (const body of [
      {},
      { startedAt: '2026-11-18T00:00:00Z' },
      { endedAt: '2027-11-18T00:00:00Z' },
    ]) {
      await api()
        .post(url)
        .set('x-test-session', '1')
        .send(body)
        .set('x-test-session', '1')
        .expect(400);
    }
    expect(repository.activate).not.toHaveBeenCalled();
  });

  it('exposes nullable dates on reads without exposing initial password', async () => {
    const pending = await api()
      .get(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(pending.body.data).toMatchObject({ startedAt: null, endedAt: null });
    repository.list.mockResolvedValueOnce([
      [
        row({
          status: 'ACTIVE',
          started_at: new Date('2026-11-18T00:00:00Z'),
          ended_at: new Date('2027-11-18T00:00:00Z'),
        }),
      ],
      1,
    ]);
    const active = await api()
      .get('/api/v1/tenant-registrations')
      .set('x-test-session', '1')
      .expect(200);
    expect(active.body.data.items[0]).toMatchObject({
      status: 'ACTIVE',
      startedAt: '2026-11-18T00:00:00.000Z',
      endedAt: '2027-11-18T00:00:00.000Z',
    });
    expect(JSON.stringify(active.body)).not.toContain('initialPassword');
  });

  it('routes package changes and reports invalid requests and conflicts', async () => {
    for (const [action, code] of [
      ['upgrade', 'HC_PRO'],
      ['downgrade', 'HC_FREE'],
    ] as const) {
      repository.changePackage.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
      await api()
        .post(`/api/v1/tenant-registrations/${id}/${action}`)
        .set('x-test-session', '1')
        .send(action === 'upgrade' ? upgradeDates : {})
        .expect(200);
      expect(repository.changePackage).toHaveBeenLastCalledWith(
        id,
        code,
        action === 'upgrade'
          ? {
              startedAt: new Date(upgradeDates.started_at),
              endedAt: new Date(upgradeDates.ended_at),
            }
          : undefined,
      );
      await api()
        .post(`/api/v1/tenant-registrations/bad/${action}`)
        .set('x-test-session', '1')
        .expect(400);
      repository.changePackage.mockRejectedValueOnce(new NotFoundException());
      await api()
        .post(`/api/v1/tenant-registrations/${id}/${action}`)
        .set('x-test-session', '1')
        .send(action === 'upgrade' ? upgradeDates : {})
        .expect(404);
      repository.changePackage.mockRejectedValueOnce(new ConflictException());
      await api()
        .post(`/api/v1/tenant-registrations/${id}/${action}`)
        .set('x-test-session', '1')
        .send(action === 'upgrade' ? upgradeDates : {})
        .expect(409);
    }
  });

  it('documents all routes including activation without a public route', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const paths = Object.keys(document.paths).filter((path) =>
      path.startsWith('/api/v1/tenant-registrations'),
    );
    expect(paths).toEqual([
      '/api/v1/tenant-registrations/{id}/upgrade',
      '/api/v1/tenant-registrations/{id}/downgrade',
      '/api/v1/tenant-registrations',
      '/api/v1/tenant-registrations/bulk',
      '/api/v1/tenant-registrations/{id}',
      '/api/v1/tenant-registrations/{id}/active',
    ]);
    expect(
      document.paths['/api/v1/tenant-registrations/bulk']?.delete?.requestBody,
    ).toBeDefined();
    expect(
      document.paths['/api/v1/tenant-registrations']?.post?.responses?.['201']
        ?.content?.['application/json']?.example,
    ).toMatchObject({
      data: {
        tenantEmail: 'contact@acme.com',
        package: {
          code: 'HC_PRO',
          name: 'HC_PRO',
          description: 'Gói HC_PRO',
          maxUsers: 15,
        },
      },
    });
    expect(
      document.paths['/api/v1/tenant-registrations/{id}']?.put?.responses?.[
        '409'
      ],
    ).toBeDefined();
    expect(
      document.paths['/api/v1/tenant-registrations/{id}']?.delete?.responses?.[
        '409'
      ],
    ).toBeDefined();
    expect(
      document.paths['/api/v1/tenant-registrations/{id}']?.patch,
    ).toBeUndefined();
    expect(
      document.paths['/api/v1/tenant-registrations/{id}/active']?.post
        ?.requestBody,
    ).toBeDefined();
    expect(
      document.paths['/api/v1/tenant-registrations/{id}/active']?.post
        ?.responses?.['200'],
    ).toBeDefined();
    expect(
      document.paths['/api/v1/tenant-registrations/{id}/upgrade']?.post
        ?.requestBody,
    ).toBeDefined();
    expect(
      document.components?.schemas?.UpgradeTenantRegistrationDto,
    ).toMatchObject({ required: ['started_at', 'ended_at'] });
  });

  it('requires valid snake_case upgrade dates without changing the registration on failure', async () => {
    for (const invalid of [
      {},
      { started_at: upgradeDates.started_at },
      { ended_at: upgradeDates.ended_at },
      { ...upgradeDates, started_at: null },
      { ...upgradeDates, ended_at: 'not-a-date' },
      { ...upgradeDates, started_at: '2026-11-19T00:00:00' },
      { started_at: upgradeDates.ended_at, ended_at: upgradeDates.started_at },
      { startedAt: upgradeDates.started_at, endedAt: upgradeDates.ended_at },
      { ...upgradeDates, extra: true },
    ]) {
      await api()
        .post(`/api/v1/tenant-registrations/${id}/upgrade`)
        .set('x-test-session', '1')
        .send(invalid)
        .expect(400);
    }
    expect(repository.changePackage).not.toHaveBeenCalled();
    repository.changePackage.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
    await api()
      .post(`/api/v1/tenant-registrations/${id}/upgrade`)
      .set('x-test-session', '1')
      .send({
        started_at: upgradeDates.started_at,
        ended_at: upgradeDates.started_at,
      })
      .expect(200);
  });
});
