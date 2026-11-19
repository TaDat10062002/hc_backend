import { BadRequestException, ConflictException, NotFoundException, ValidationPipe, type INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Prisma } from '../../generated/prisma/client.js';
import { SuperadminAuthService } from '../../common/auth/superadmin-auth.service.js';
import { SuccessResponseInterceptor } from '../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../infrastructure/database/prisma/prisma.service.js';
import { TenantRegistrationsController } from './tenant-registrations.controller.js';
import { TenantRegistrationsRepository } from './tenant-registrations.repository.js';
import { TenantRegistrationsService } from './tenant-registrations.service.js';

const id = '33333333-3333-4333-8333-333333333333';
const tenantId = '22222222-2222-4222-8222-222222222222';
const packageId = '11111111-1111-4111-8111-111111111111';
const otherId = '44444444-4444-4444-8444-444444444444';
const row = (overrides: Record<string, unknown> = {}) => ({
  id, tenant_id: tenantId, package_id: packageId, status: 'PENDING',
  started_at: null, ended_at: null,
  created_at: new Date('2026-11-18T00:00:00Z'),
  updated_at: new Date('2026-11-18T00:00:00Z'),
  tenants: { email: 'contact@acme.com' },
  packages: { id: packageId, code: 'PRO', name: 'Pro', description: 'Gói Pro', max_users: 15 },
  ...overrides,
});
const prismaError = (code: string) => new Prisma.PrismaClientKnownRequestError(code, { code, clientVersion: '7.10.1' });

describe('Tenant registrations API', () => {
  let app: INestApplication;
  const findUser = vi.fn();
  const repository = {
    create: vi.fn(), findById: vi.fn(), list: vi.fn(),
    updatePending: vi.fn(), deletePending: vi.fn(), deletePendingMany: vi.fn(),
    activate: vi.fn(), cancel: vi.fn(), reactivate: vi.fn(), changePackage: vi.fn(),
  };
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [TenantRegistrationsController],
      providers: [
        TenantRegistrationsService,
        { provide: TenantRegistrationsRepository, useValue: repository },
        { provide: PrismaService, useValue: { users: { findUnique: findUser } } },
        SuperadminAuthService,
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-test-session')) req.session = { userId: 'user-1' } as Request['session'];
      next();
    });
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, forbidNonWhitelisted: true, transform: true,
      exceptionFactory: (errors) => new BadRequestException({
        message: 'Validation failed',
        errors: errors.map((error) => ({ field: error.property, messages: Object.values(error.constraints ?? {}) })),
      }),
    }));
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    findUser.mockReset().mockResolvedValue({ status: 'ACTIVE', roles: { code: 'SUPERADMIN' } });
    Object.values(repository).forEach((mock) => mock.mockReset());
    repository.create.mockResolvedValue(row());
    repository.findById.mockResolvedValue(row());
    repository.list.mockResolvedValue([[row()], 1]);
    repository.updatePending.mockResolvedValue(row({ updated_at: new Date('2026-11-18T01:00:00Z') }));
    repository.deletePending.mockResolvedValue({ count: 1 });
    repository.deletePendingMany.mockResolvedValue({ count: 1 });
    repository.activate.mockResolvedValue({
      kind: 'activated',
      registration: row({ status: 'ACTIVE', started_at: new Date('2026-11-18T00:00:00Z'), ended_at: new Date('2027-11-18T00:00:00Z') }),
      admin: { id: otherId, name: 'Acme', email: 'contact@acme.com', tenant_id: tenantId, status: 'ACTIVE', created_at: new Date(), updated_at: new Date() },
      permissions: [{ permission_code: 'user.read', name: 'Xem người dùng', description: 'Xem', group_code: 'user', display_order: 10 }],
    });
  });

  it('requires current ACTIVE SUPERADMIN for every route', async () => {
    const routes = () => [
      () => api().post('/api/v1/tenant-registrations').send({ tenantId, packageId }),
      () => api().get('/api/v1/tenant-registrations'),
      () => api().get(`/api/v1/tenant-registrations/${id}`),
      () => api().put(`/api/v1/tenant-registrations/${id}`).send({ packageId }),
      () => api().delete(`/api/v1/tenant-registrations/${id}`),
      () => api().delete('/api/v1/tenant-registrations/bulk').send({ selectedIds: [id] }),
      () => api().post(`/api/v1/tenant-registrations/${id}/active`).send({ startedAt: '2026-11-18T00:00:00Z', endedAt: '2027-11-18T00:00:00Z' }),
      () => api().post(`/api/v1/tenant-registrations/${id}/cancel`),
      () => api().post(`/api/v1/tenant-registrations/${id}/reactivate`),
      () => api().post(`/api/v1/tenant-registrations/${id}/upgrade`),
      () => api().post(`/api/v1/tenant-registrations/${id}/downgrade`),
    ];
    for (const call of routes()) await call().expect(401);
    for (const user of [null, { status: 'INACTIVE', roles: { code: 'SUPERADMIN' } }]) {
      findUser.mockResolvedValue(user);
      for (const call of routes()) await call().set('x-test-session', '1').expect(401);
    }
    findUser.mockResolvedValue({ status: 'ACTIVE', roles: { code: 'ADMIN' } });
    for (const call of routes()) await call().set('x-test-session', '1').expect(403);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('creates PENDING registration and rejects duplicate or invalid references', async () => {
    const created = await api().post('/api/v1/tenant-registrations')
      .set('x-test-session', '1').send({ tenantId, packageId }).expect(201);
    expect(repository.create).toHaveBeenCalledWith(tenantId, packageId);
    expect(created.body.data).toMatchObject({
      tenantId, tenantEmail: 'contact@acme.com', packageId, status: 'PENDING',
      package: { id: packageId, code: 'PRO', name: 'Pro', description: 'Gói Pro', maxUsers: 15 },
    });
    for (const body of [{ tenantId }, { packageId }, { tenantId: 'bad', packageId },
      { tenantId, packageId: 'bad' }, { tenantId, packageId, status: 'ACTIVE' }])
      await api().post('/api/v1/tenant-registrations').send(body).expect(400);
    repository.create.mockRejectedValueOnce(prismaError('P2003'));
    await api().post('/api/v1/tenant-registrations').set('x-test-session', '1')
      .send({ tenantId, packageId }).expect(400);
    repository.create.mockRejectedValueOnce(prismaError('P2002'));
    await api().post('/api/v1/tenant-registrations').set('x-test-session', '1')
      .send({ tenantId, packageId }).expect(409);
  });

  it('maps concurrent duplicate creation to one success and one 409', async () => {
    let written = false;
    repository.create.mockImplementation(async () => {
      if (written) throw prismaError('P2002');
      written = true;
      return row();
    });
    const results = await Promise.all([
      api().post('/api/v1/tenant-registrations').set('x-test-session', '1').send({ tenantId, packageId }),
      api().post('/api/v1/tenant-registrations').set('x-test-session', '1').send({ tenantId, packageId }),
    ]);
    expect(results.map((result) => result.status).sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('lists filtered registrations with current email, package fields and pagination', async () => {
    repository.list.mockResolvedValueOnce([[row({ tenants: { email: 'new@acme.com' } })], 3]);
    const result = await api().get(`/api/v1/tenant-registrations?page=2&limit=1&tenantId=${tenantId}&status=PENDING`)
      .set('x-test-session', '1').expect(200);
    expect(repository.list).toHaveBeenCalledWith(2, 1, tenantId, 'PENDING', undefined);
    expect(result.body.data.items[0]).toMatchObject({ tenantEmail: 'new@acme.com', package: { maxUsers: 15 } });
    expect(result.body.data.pagination).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3, hasPrevious: true, hasNext: true });
    repository.list.mockResolvedValueOnce([[], 0]);
    const empty = await api().get('/api/v1/tenant-registrations').set('x-test-session', '1').expect(200);
    expect(empty.body.data.pagination).toEqual({ page: 1, limit: 10, total: 0, totalPages: 0, hasPrevious: false, hasNext: false });
    for (const query of ['page=0', 'limit=101', 'tenantId=bad', 'status=BAD', 'extra=x'])
      await api().get(`/api/v1/tenant-registrations?${query}`).set('x-test-session', '1').expect(400);
  });

  it('searches tenant email or package across the paginated list', async () => {
    repository.list.mockResolvedValueOnce([[row()], 2]);
    const result = await api().get('/api/v1/tenant-registrations?page=2&limit=1&status=PENDING&search=%20pro%20')
      .set('x-test-session', '1').expect(200);
    expect(repository.list).toHaveBeenCalledWith(2, 1, undefined, 'PENDING', 'pro');
    expect(result.body.data.pagination).toMatchObject({ total: 2, totalPages: 2 });
  });

  it('returns detail, current tenant email, 404 and UUID validation', async () => {
    repository.findById.mockResolvedValueOnce(row({ tenants: { email: 'changed@acme.com' } }));
    const detail = await api().get(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').expect(200);
    expect(detail.body.data.tenantEmail).toBe('changed@acme.com');
    repository.findById.mockResolvedValueOnce(null);
    await api().get(`/api/v1/tenant-registrations/${otherId}`).set('x-test-session', '1').expect(404);
    await api().get('/api/v1/tenant-registrations/bad').expect(400);
  });

  it('changes package only while PENDING and preserves tenant and status', async () => {
    const newPackage = { id: otherId, code: 'ULTRA', name: 'Ultra', description: null, max_users: 25 };
    repository.updatePending.mockResolvedValueOnce(row({ package_id: otherId, packages: newPackage }));
    const result = await api().put(`/api/v1/tenant-registrations/${id}`)
      .set('x-test-session', '1').send({ packageId: otherId }).expect(200);
    expect(repository.updatePending).toHaveBeenCalledWith(id, otherId);
    expect(result.body.data).toMatchObject({ tenantId, packageId: otherId, status: 'PENDING', package: { code: 'ULTRA', maxUsers: 25 } });
    for (const body of [{}, { packageId: 'bad' }, { packageId, tenantId }, { packageId, status: 'ACTIVE' }])
      await api().put(`/api/v1/tenant-registrations/${id}`).send(body).expect(400);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2003'));
    await api().put(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').send({ packageId }).expect(400);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
    await api().put(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').send({ packageId }).expect(409);
    repository.updatePending.mockRejectedValueOnce(prismaError('P2025'));
    repository.findById.mockResolvedValueOnce(null);
    await api().put(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').send({ packageId }).expect(404);
  });

  it('hard-deletes only PENDING and distinguishes missing from ACTIVE', async () => {
    const deleted = await api().delete(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').expect(200);
    expect(deleted.body.data).toEqual({ id });
    await api().post('/api/v1/tenant-registrations').set('x-test-session', '1')
      .send({ tenantId, packageId }).expect(201);
    repository.deletePending.mockResolvedValue({ count: 0 });
    repository.findById.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
    await api().delete(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').expect(409);
    repository.findById.mockResolvedValueOnce(null);
    await api().delete(`/api/v1/tenant-registrations/${otherId}`).set('x-test-session', '1').expect(404);
  });

  it('bulk hard-deletes pending registrations and validates selected IDs', async () => {
    repository.deletePendingMany.mockResolvedValueOnce({ count: 1 });
    const result = await api().delete('/api/v1/tenant-registrations/bulk')
      .set('x-test-session', '1').send({ selectedIds: [id, otherId] }).expect(200);
    expect(repository.deletePendingMany).toHaveBeenCalledWith([id, otherId]);
    expect(result.body.data).toEqual({ count: 1 });
    for (const body of [
      {}, { selectedIds: [] }, { selectedIds: [id, id] },
      { selectedIds: ['bad'] }, { selectedIds: [id], extra: true },
      { selectedIds: Array.from({ length: 101 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`) },
    ]) await api().delete('/api/v1/tenant-registrations/bulk')
      .set('x-test-session', '1').send(body).expect(400);
  });

  it('validates activation dates and returns ADMIN details only on success', async () => {
    const url = `/api/v1/tenant-registrations/${id}/active`;
    const dates = { startedAt: '2026-11-18T00:00:00Z', endedAt: '2027-11-18T00:00:00Z' };
    const result = await api().post(url).set('x-test-session', '1').send(dates).expect(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body.data).toMatchObject({
      registration: { status: 'ACTIVE', startedAt: new Date(dates.startedAt).toISOString(), endedAt: new Date(dates.endedAt).toISOString() },
      admin: { name: 'Acme', email: 'contact@acme.com', tenantId, role: 'ADMIN', initialPassword: '123456789' },
      permissions: [{ code: 'user.read', groupCode: 'user', displayOrder: 10 }],
    });
    expect(JSON.stringify(result.body)).not.toContain('password_hash');
    expect(repository.activate).toHaveBeenCalledWith(id, new Date(dates.startedAt), new Date(dates.endedAt), expect.stringMatching(/^\$argon2/));
    for (const invalid of [{ startedAt: dates.startedAt },
      { startedAt: '2026-11-18T00:00:00', endedAt: dates.endedAt },
      { startedAt: dates.endedAt, endedAt: dates.startedAt },
      { ...dates, extra: true }])
      await api().post(url).set('x-test-session', '1').send(invalid).expect(400);
    await api().post(url).set('x-test-session', '1').send({}).expect(400);
    await api().post('/api/v1/tenant-registrations/bad/active').set('x-test-session', '1').send(dates).expect(400);
  });

  it('distinguishes missing, active and duplicate email without exposing the password', async () => {
    const url = `/api/v1/tenant-registrations/${id}/active`;
    const dates = { startedAt: '2026-11-18T00:00:00Z', endedAt: '2027-11-18T00:00:00Z' };
    for (const [outcome, status] of [['missing', 404], ['active', 409]] as const) {
      repository.activate.mockResolvedValueOnce({ kind: outcome });
      const response = await api().post(url).set('x-test-session', '1').send(dates).expect(status);
      expect(JSON.stringify(response.body)).not.toContain('123456789');
    }
    repository.activate.mockRejectedValueOnce(prismaError('P2002'));
    const response = await api().post(url).set('x-test-session', '1').send(dates).expect(409);
    expect(JSON.stringify(response.body)).not.toContain('123456789');
  });

  it('exposes nullable dates on reads without exposing initial password', async () => {
    const pending = await api().get(`/api/v1/tenant-registrations/${id}`).set('x-test-session', '1').expect(200);
    expect(pending.body.data).toMatchObject({ startedAt: null, endedAt: null });
    repository.list.mockResolvedValueOnce([[row({ status: 'ACTIVE', started_at: new Date('2026-11-18T00:00:00Z'), ended_at: new Date('2027-11-18T00:00:00Z') })], 1]);
    const active = await api().get('/api/v1/tenant-registrations').set('x-test-session', '1').expect(200);
    expect(active.body.data.items[0]).toMatchObject({ status: 'ACTIVE', startedAt: '2026-11-18T00:00:00.000Z', endedAt: '2027-11-18T00:00:00.000Z' });
    expect(JSON.stringify(active.body)).not.toContain('initialPassword');
  });

  it('reactivates cancelled registrations and reports invalid or missing registrations', async () => {
    repository.reactivate.mockResolvedValueOnce(row({ status: 'ACTIVE', cancelled_at: null }));
    const result = await api().post(`/api/v1/tenant-registrations/${id}/reactivate`).set('x-test-session', '1').expect(200);
    expect(result.body.data).toMatchObject({ status: 'ACTIVE', cancelledAt: null });
    await api().post('/api/v1/tenant-registrations/bad/reactivate').set('x-test-session', '1').expect(400);
    repository.reactivate.mockRejectedValueOnce(new NotFoundException());
    await api().post(`/api/v1/tenant-registrations/${id}/reactivate`).set('x-test-session', '1').expect(404);
    repository.reactivate.mockRejectedValueOnce(new ConflictException());
    await api().post(`/api/v1/tenant-registrations/${id}/reactivate`).set('x-test-session', '1').expect(409);
  });

  it('cancels and exposes the cancellation timestamp', async () => {
    repository.cancel.mockResolvedValueOnce(row({ status: 'CANCELLED', cancelled_at: new Date('2026-11-19T00:00:00Z') }));
    const result = await api().post(`/api/v1/tenant-registrations/${id}/cancel`).set('x-test-session', '1').expect(200);
    expect(result.body.data).toMatchObject({ status: 'CANCELLED', cancelledAt: '2026-11-19T00:00:00.000Z', packageId });
    expect(repository.cancel).toHaveBeenCalledWith(id);
    await api().post('/api/v1/tenant-registrations/bad/cancel').set('x-test-session', '1').expect(400);
    repository.cancel.mockRejectedValueOnce(new NotFoundException());
    await api().post(`/api/v1/tenant-registrations/${id}/cancel`).set('x-test-session', '1').expect(404);
  });

  it('routes package changes and reports invalid requests and conflicts', async () => {
    for (const [action, code] of [['upgrade', 'HC_PRO'], ['downgrade', 'HC_FREE']] as const) {
      repository.changePackage.mockResolvedValueOnce(row({ status: 'ACTIVE' }));
      await api().post(`/api/v1/tenant-registrations/${id}/${action}`).set('x-test-session', '1').expect(200);
      expect(repository.changePackage).toHaveBeenLastCalledWith(id, code);
      await api().post(`/api/v1/tenant-registrations/bad/${action}`).set('x-test-session', '1').expect(400);
      repository.changePackage.mockRejectedValueOnce(new NotFoundException());
      await api().post(`/api/v1/tenant-registrations/${id}/${action}`).set('x-test-session', '1').expect(404);
      repository.changePackage.mockRejectedValueOnce(new ConflictException());
      await api().post(`/api/v1/tenant-registrations/${id}/${action}`).set('x-test-session', '1').expect(409);
    }
  });

  it('documents all routes including activation without a public route', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const paths = Object.keys(document.paths).filter((path) => path.startsWith('/api/v1/tenant-registrations'));
    expect(paths).toEqual(['/api/v1/tenant-registrations/{id}/reactivate', '/api/v1/tenant-registrations/{id}/cancel', '/api/v1/tenant-registrations/{id}/upgrade', '/api/v1/tenant-registrations/{id}/downgrade', '/api/v1/tenant-registrations', '/api/v1/tenant-registrations/bulk', '/api/v1/tenant-registrations/{id}', '/api/v1/tenant-registrations/{id}/active']);
    expect(document.paths['/api/v1/tenant-registrations/bulk']?.delete?.requestBody).toBeDefined();
    expect(document.paths['/api/v1/tenant-registrations']?.post?.responses?.['201']?.content?.['application/json']?.example)
      .toMatchObject({ data: { tenantEmail: 'contact@acme.com', package: { code: 'HC_PRO', name: 'HC_PRO', description: 'Gói HC_PRO', maxUsers: 15 } } });
    expect(document.paths['/api/v1/tenant-registrations/{id}']?.put?.responses?.['409']).toBeDefined();
    expect(document.paths['/api/v1/tenant-registrations/{id}']?.delete?.responses?.['409']).toBeDefined();
    expect(document.paths['/api/v1/tenant-registrations/{id}']?.patch).toBeUndefined();
    expect(document.paths['/api/v1/tenant-registrations/{id}/active']?.post?.requestBody).toBeDefined();
    expect(document.paths['/api/v1/tenant-registrations/{id}/active']?.post?.responses?.['200']).toBeDefined();
  });
});
