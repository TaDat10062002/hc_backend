import {
  BadRequestException,
  HttpException,
  Logger,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { APP_INTERCEPTOR, HttpAdapterHost } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Prisma } from '../../../../generated/prisma/client.js';
import { authorizationFromUserRow } from '../../../auth/test/authorization-test.providers.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { HttpExceptionFilter } from '../../../../common/filters/http-exception.filter.js';
import { PackagesController } from '../packages.controller.js';
import { PackagesRepository } from '../packages.repository.js';
import { PackagesService } from '../packages.service.js';

const id = '11111111-1111-4111-8111-111111111111';
const row = (overrides: Record<string, unknown> = {}) => ({
  id,
  code: 'PRO',
  name: 'Pro',
  description: null,
  max_users: 15,
  status: 'ACTIVE',
  created_at: new Date('2026-11-16T00:00:00Z'),
  updated_at: new Date('2026-11-16T00:00:00Z'),
  package_permissions: [{ permission_code: 'article.create' }],
  ...overrides,
});

describe('Packages API', () => {
  let app: INestApplication;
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
    findUserRole: vi.fn(),
    findPermissionCodes: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
    findById: vi.fn(),
    updateStatus: vi.fn(),
    deactivateUnused: vi.fn(),
    updateInactive: vi.fn(),
    deleteInactive: vi.fn(),
    deleteInactiveMany: vi.fn(),
  };
  const validCreate = {
    code: ' pro ',
    name: 'Pro',
    maxUsers: 15,
    permissionCodes: ['article.create'],
  };
  const authed = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PackagesController],
      providers: [
        PackagesService,
        { provide: PackagesRepository, useValue: repository },
        { provide: RedisService, useValue: redis },
        {
          provide: PrismaService,
          useValue: { users: { findUnique: repository.findUserRole } },
        },
        ...authorizationFromUserRow(repository.findUserRole),
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new HttpExceptionFilter(app.get(HttpAdapterHost)));
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-test-session'))
        req.session = { userId: 'user-1', save: (done: () => void) => done() } as unknown as Request['session'];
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

  beforeEach(() => {
    cache.clear();
    Object.values(redis.client).forEach((mock) => mock.mockClear());
    Object.values(repository).forEach((mock) => mock.mockReset());
    repository.findUserRole.mockResolvedValue({
      status: 'ACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    repository.findPermissionCodes.mockResolvedValue([
      { code: 'article.create' },
    ]);
    repository.create.mockResolvedValue(row());
    repository.list.mockResolvedValue([[row()], 1]);
    repository.findById.mockResolvedValue(row());
    repository.updateStatus.mockResolvedValue(row({ status: 'INACTIVE' }));
    repository.deactivateUnused.mockResolvedValue({
      kind: 'updated',
      item: row({ status: 'INACTIVE' }),
    });
    repository.updateInactive.mockResolvedValue({
      kind: 'updated',
      package: row({ status: 'INACTIVE' }),
    });
    repository.deleteInactive.mockResolvedValue({ count: 1 });
    repository.deleteInactiveMany.mockResolvedValue({ count: 1 });
  });
  afterAll(async () => {
    await app.close();
  });

  const routes = () => [
    () => authed().post('/api/v1/packages').send(validCreate),
    () => authed().get('/api/v1/packages'),
    () => authed().get(`/api/v1/packages/${id}`),
    () => authed().put(`/api/v1/packages/${id}`).send(validCreate),
    () =>
      authed()
        .patch(`/api/v1/packages/${id}/status`)
        .send({ status: 'INACTIVE' }),
    () => authed().delete(`/api/v1/packages/${id}`),
    () =>
      authed()
        .delete('/api/v1/packages/bulk')
        .send({ selectedIds: [id] }),
  ];

  it.each([
    [
      0,
      'findPermissionCodes',
      [],
      400,
      'PACKAGE_PERMISSION_NOT_FOUND',
      'One or more permission codes do not exist.',
    ],
    [
      3,
      'findPermissionCodes',
      [],
      400,
      'PACKAGE_PERMISSION_NOT_FOUND',
      'One or more permission codes do not exist.',
    ],
    [2, 'findById', null, 404, 'PACKAGE_NOT_FOUND', 'Package not found.'],
    [
      3,
      'updateInactive',
      { kind: 'missing' },
      404,
      'PACKAGE_NOT_FOUND',
      'Package not found.',
    ],
    [
      4,
      'deactivateUnused',
      { kind: 'missing' },
      404,
      'PACKAGE_NOT_FOUND',
      'Package not found.',
    ],
    [
      4,
      'deactivateUnused',
      { kind: 'in_use' },
      409,
      'PACKAGE_IN_USE',
      'Package is used by a tenant registration.',
    ],
    [
      3,
      'updateInactive',
      { kind: 'conflict' },
      409,
      'PACKAGE_UPDATE_NOT_ALLOWED',
      'Only inactive packages without registrations can be updated.',
    ],
    [
      5,
      'deleteInactive',
      { count: 0 },
      409,
      'PACKAGE_DELETE_NOT_ALLOWED',
      'Only inactive packages without registrations can be deleted.',
    ],
  ] as const)(
    'returns the business error contract for route %i / %s / %j',
    async (route, method, result, status, code, message) => {
      repository[method].mockResolvedValueOnce(result);
      const response = await routes()
        [route]()
        .set('x-test-session', '1')
        .expect(status);
      expect(response.body).toEqual({
        success: false,
        data: null,
        message,
        code,
      });
      expect(redis.client.incr).not.toHaveBeenCalled();
    },
  );

  it('returns the same missing-package code after a single delete finds no row', async () => {
    repository.deleteInactive.mockResolvedValueOnce({ count: 0 });
    repository.findById.mockResolvedValueOnce(null);
    const response = await routes()[5]().set('x-test-session', '1').expect(404);
    expect(response.body).toEqual({
      success: false,
      data: null,
      message: 'Package not found.',
      code: 'PACKAGE_NOT_FOUND',
    });
    expect(redis.client.incr).not.toHaveBeenCalled();
  });

  it.each([
    'items_per_page=101',
    'page=9007199254740992',
    'items_per_page=9007199254740992',
    'page=9007199254740991&items_per_page=2',
  ])('returns a pagination business code for %s', async (query) => {
    const response = await authed()
      .get(`/api/v1/packages?${query}`)
      .set('x-test-session', '1')
      .expect(400);
    expect(response.body).toEqual({
      success: false,
      data: null,
      message: 'Invalid page or limit.',
      code: 'PACKAGE_INVALID_PAGINATION',
    });
    expect(repository.list).not.toHaveBeenCalled();
    expect(redis.client.get).not.toHaveBeenCalled();
  });

  it.each([
    [
      0,
      'create',
      'P2002',
      409,
      'PACKAGE_CODE_ALREADY_EXISTS',
      'Package code already exists.',
    ],
    [
      0,
      'create',
      'P2003',
      400,
      'PACKAGE_PERMISSION_NOT_FOUND',
      'One or more permission codes do not exist.',
    ],
    [
      3,
      'updateInactive',
      'P2002',
      409,
      'PACKAGE_CODE_ALREADY_EXISTS',
      'Package code already exists.',
    ],
    [
      3,
      'updateInactive',
      'P2003',
      400,
      'PACKAGE_PERMISSION_NOT_FOUND',
      'One or more permission codes do not exist.',
    ],
    [
      3,
      'updateInactive',
      'P2034',
      409,
      'PACKAGE_CONCURRENT_MODIFICATION',
      'Package changed concurrently. Retry.',
    ],
    [
      4,
      'deactivateUnused',
      'P2025',
      404,
      'PACKAGE_NOT_FOUND',
      'Package not found.',
    ],
    [
      4,
      'deactivateUnused',
      'P2034',
      409,
      'PACKAGE_CONCURRENT_MODIFICATION',
      'Package changed concurrently. Retry.',
    ],
    [
      4,
      'updateStatus',
      'P2025',
      404,
      'PACKAGE_NOT_FOUND',
      'Package not found.',
    ],
    [
      4,
      'updateStatus',
      'P2034',
      409,
      'PACKAGE_CONCURRENT_MODIFICATION',
      'Package changed concurrently. Retry.',
    ],
    [
      5,
      'deleteInactive',
      'P2003',
      409,
      'PACKAGE_IN_USE',
      'Package has a tenant registration.',
    ],
    [
      6,
      'deleteInactiveMany',
      'P2003',
      409,
      'PACKAGE_IN_USE',
      'Package has a tenant registration.',
    ],
  ] as const)(
    'preserves the mapped database error for route %i / %s / %s',
    async (route, method, prismaCode, status, code, message) => {
      repository[method].mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Internal database detail', {
          code: prismaCode,
          clientVersion: '7.10.1',
        }),
      );
      const call =
        method === 'updateStatus'
          ? authed()
              .patch(`/api/v1/packages/${id}/status`)
              .send({ status: 'ACTIVE' })
          : routes()[route]();
      const response = await call.set('x-test-session', '1').expect(status);
      expect(response.body).toEqual({
        success: false,
        data: null,
        message,
        code,
      });
      expect(redis.client.incr).not.toHaveBeenCalled();
    },
  );

  it('documents business error codes at the top level of Swagger examples', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    for (const [path, method, status, code] of [
      ['/api/v1/packages', 'post', '400', 'PACKAGE_PERMISSION_NOT_FOUND'],
      ['/api/v1/packages', 'post', '409', 'PACKAGE_CODE_ALREADY_EXISTS'],
      ['/api/v1/packages', 'get', '400', 'PACKAGE_INVALID_PAGINATION'],
      ['/api/v1/packages/{id}', 'get', '404', 'PACKAGE_NOT_FOUND'],
      ['/api/v1/packages/{id}', 'put', '400', 'PACKAGE_PERMISSION_NOT_FOUND'],
      ['/api/v1/packages/{id}', 'put', '404', 'PACKAGE_NOT_FOUND'],
      ['/api/v1/packages/{id}/status', 'patch', '404', 'PACKAGE_NOT_FOUND'],
      ['/api/v1/packages/bulk', 'delete', '409', 'PACKAGE_IN_USE'],
      ['/api/v1/packages/{id}', 'delete', '404', 'PACKAGE_NOT_FOUND'],
    ] as const) {
      expect(document.paths[path]?.[method]?.responses?.[status]).toMatchObject(
        {
          content: {
            'application/json': {
              schema: {
                example: {
                  success: false,
                  data: null,
                  message: expect.any(String),
                  code,
                },
              },
            },
          },
        },
      );
    }
    for (const [path, method, name, code] of [
      [
        '/api/v1/packages/{id}',
        'put',
        'updateNotAllowed',
        'PACKAGE_UPDATE_NOT_ALLOWED',
      ],
      [
        '/api/v1/packages/{id}',
        'put',
        'duplicateCode',
        'PACKAGE_CODE_ALREADY_EXISTS',
      ],
      [
        '/api/v1/packages/{id}',
        'put',
        'concurrentModification',
        'PACKAGE_CONCURRENT_MODIFICATION',
      ],
      ['/api/v1/packages/{id}/status', 'patch', 'inUse', 'PACKAGE_IN_USE'],
      [
        '/api/v1/packages/{id}/status',
        'patch',
        'concurrentModification',
        'PACKAGE_CONCURRENT_MODIFICATION',
      ],
      [
        '/api/v1/packages/{id}',
        'delete',
        'deleteNotAllowed',
        'PACKAGE_DELETE_NOT_ALLOWED',
      ],
      ['/api/v1/packages/{id}', 'delete', 'inUse', 'PACKAGE_IN_USE'],
    ] as const) {
      expect(document.paths[path]?.[method]?.responses?.['409']).toMatchObject({
        content: {
          'application/json': {
            examples: {
              [name]: {
                value: {
                  success: false,
                  data: null,
                  message: expect.any(String),
                  code,
                },
              },
            },
          },
        },
      });
    }
    expect(
      document.paths['/api/v1/packages']?.post?.responses?.['400'],
    ).toMatchObject({
      description: expect.stringContaining('data.errors'),
    });
  });

  it('requires an ACTIVE SUPERADMIN session on every route', async () => {
    for (const call of routes()) {
      const response = await call().expect(401);
      expect(response.body).toEqual({
        success: false,
        data: null,
        message: 'Session is invalid',
        code: 'AUTH_INVALID_SESSION',
      });
    }
    repository.findUserRole.mockResolvedValue(null);
    for (const call of routes()) {
      const response = await call().set('x-test-session', '1').expect(401);
      expect(response.body).toEqual({
        success: false,
        data: null,
        message: 'Session is invalid',
        code: 'AUTH_INVALID_SESSION',
      });
    }
    repository.findUserRole.mockResolvedValue({
      status: 'INACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    for (const call of routes()) {
      const response = await call().set('x-test-session', '1').expect(401);
      expect(response.body).toEqual({
        success: false,
        data: null,
        message: 'Session is invalid',
        code: 'AUTH_INVALID_SESSION',
      });
    }
    for (const role of [null, { code: 'ADMIN' }]) {
      repository.findUserRole.mockResolvedValue({
        status: 'ACTIVE',
        roles: role,
      });
      for (const call of routes()) {
        const response = await call().set('x-test-session', '1').expect(403);
        expect(response.body).toEqual({
          success: false,
          data: null,
          message: 'You do not have the role required for this action',
          code: 'AUTHZ_ROLE_REQUIRED',
        });
      }
    }
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.list).not.toHaveBeenCalled();
    expect(repository.deleteInactive).not.toHaveBeenCalled();
    expect(repository.deleteInactiveMany).not.toHaveBeenCalled();
    expect(repository.updateInactive).not.toHaveBeenCalled();
    repository.findUserRole.mockResolvedValue({
      status: 'ACTIVE',
      roles: { code: 'SUPERADMIN' },
    });
    for (const [index, call] of routes().entries())
      await call()
        .set('x-test-session', '1')
        .expect(index === 0 ? 201 : 200)
        .expect(({ body }) => expect(body).not.toHaveProperty('code'));
  });

  it.each([
    [
      'post',
      '/api/v1/packages',
      { ...validCreate, permissionCodes: ['article.create', 'article.create'] },
      'permissionCodes',
    ],
    [
      'put',
      `/api/v1/packages/${id}`,
      { ...validCreate, permissionCodes: ['article.create', 'article.create'] },
      'permissionCodes',
    ],
    ['post', '/api/v1/packages', { ...validCreate, maxUsers: 0 }, 'maxUsers'],
    [
      'patch',
      `/api/v1/packages/${id}/status`,
      { status: 'ACTIVE', name: 'Changed' },
      'name',
    ],
    [
      'delete',
      '/api/v1/packages/bulk',
      { selectedIds: ['invalid'] },
      'selectedIds',
    ],
    ['get', '/api/v1/packages?page=0', undefined, 'page'],
    ['get', '/api/v1/packages?status=DELETED', undefined, 'status'],
  ] as const)(
    'keeps field validation without a package code for %s %s',
    async (method, path, body, field) => {
      const response = await authed()
        [method](path)
        .set('x-test-session', '1')
        .send(body)
        .expect(400);
      expect(response.body).toEqual({
        success: false,
        message: 'Validation failed',
        data: {
          errors: expect.arrayContaining([
            { field, messages: expect.any(Array) },
          ]),
        },
      });
      for (const mock of [
        repository.create,
        repository.updateInactive,
        repository.updateStatus,
        repository.deactivateUnused,
        repository.deleteInactive,
        repository.deleteInactiveMany,
      ])
        expect(mock).not.toHaveBeenCalled();
    },
  );

  it('keeps UUID validation without a package code', async () => {
    const response = await authed()
      .get('/api/v1/packages/invalid')
      .set('x-test-session', '1')
      .expect(400);
    expect(response.body).toEqual({
      success: false,
      data: null,
      message: 'Validation failed (uuid is expected)',
    });
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it.each([
    new Error('Internal database detail'),
    new Prisma.PrismaClientKnownRequestError('Internal database detail', {
      code: 'P2034',
      clientVersion: '7.10.1',
    }),
    new HttpException(
      { code: 'INTERNAL_ONLY', message: 'Internal detail' },
      503,
    ),
  ])(
    'keeps server errors private without a package code: %s',
    async (error) => {
      const log = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      try {
        repository.create.mockRejectedValueOnce(error);
        const response = await routes()[0]()
          .set('x-test-session', '1')
          .expect(error instanceof HttpException ? 503 : 500);
        expect(response.body).toEqual({
          success: false,
          data: null,
          message: 'Internal server error',
        });
        expect(log).toHaveBeenCalled();
        expect(redis.client.incr).not.toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    },
  );

  it('creates a package with normalized code and selected permissions', async () => {
    const response = await authed()
      .post('/api/v1/packages')
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(201);
    expect(repository.create).toHaveBeenCalledWith({
      ...validCreate,
      code: 'PRO',
    });
    expect(response.body).toEqual({
      success: true,
      message: 'Package created successfully',
      data: {
        id,
        code: 'PRO',
        name: 'Pro',
        description: null,
        maxUsers: 15,
        status: 'ACTIVE',
        createdAt: '2026-11-16T00:00:00.000Z',
        updatedAt: '2026-11-16T00:00:00.000Z',
        permissionCodes: ['article.create'],
      },
    });
  });

  it('rejects invalid permissions, duplicate codes and invalid bodies without creating', async () => {
    await authed()
      .post('/api/v1/packages')
      .set('x-test-session', '1')
      .send({
        ...validCreate,
        permissionCodes: ['article.create', 'article.create'],
      })
      .expect(400);
    repository.findPermissionCodes.mockResolvedValue([]);
    await authed()
      .post('/api/v1/packages')
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(400);
    expect(repository.create).not.toHaveBeenCalled();
    repository.findPermissionCodes.mockResolvedValue([
      { code: 'article.create' },
    ]);
    repository.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );
    await authed()
      .post('/api/v1/packages')
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(409);
    for (const change of [
      { maxUsers: 0 },
      { name: '  ' },
      { code: 'bad-code' },
      { permissionCodes: undefined },
    ]) {
      await authed()
        .post('/api/v1/packages')
        .set('x-test-session', '1')
        .send({ ...validCreate, ...change })
        .expect(400);
    }
  });

  it('lists with combined filters, stable order request and pagination', async () => {
    const response = await authed()
      .get('/api/v1/packages?page=2&items_per_page=1&status=ACTIVE&search=pro')
      .set('x-test-session', '1')
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith(2, 1, 'ACTIVE', 'pro');
    expect(response.body.data).toEqual({
      items: [
        {
          id,
          code: 'PRO',
          name: 'Pro',
          description: null,
          maxUsers: 15,
          status: 'ACTIVE',
          createdAt: '2026-11-16T00:00:00.000Z',
          updatedAt: '2026-11-16T00:00:00.000Z',
        },
      ],
      pagination: {
        page: 2,
        limit: 1,
        total: 1,
        totalPages: 1,
        hasPrevious: true,
        hasNext: false,
      },
    });
    repository.list.mockResolvedValue([[row()], 3]);
    const first = await authed()
      .get('/api/v1/packages?page=1&items_per_page=1')
      .set('x-test-session', '1')
      .expect(200);
    expect(first.body.data.pagination).toMatchObject({
      totalPages: 3,
      hasPrevious: false,
      hasNext: true,
    });
    const middle = await authed()
      .get('/api/v1/packages?page=2&items_per_page=1')
      .set('x-test-session', '1')
      .expect(200);
    expect(middle.body.data.pagination).toMatchObject({
      hasPrevious: true,
      hasNext: true,
    });
    const last = await authed()
      .get('/api/v1/packages?page=3&items_per_page=1')
      .set('x-test-session', '1')
      .expect(200);
    expect(last.body.data.pagination).toMatchObject({
      hasPrevious: true,
      hasNext: false,
    });
    for (const query of [
      'page=0',
      'items_per_page=101',
      'status=DELETED',
      'page=abc',
      'items_per_page=0',
      'code=pro',
      'name=Pro',
    ])
      await authed()
        .get(`/api/v1/packages?${query}`)
        .set('x-test-session', '1')
        .expect(400);
    repository.list.mockResolvedValue([[], 0]);
    const empty = await authed()
      .get('/api/v1/packages')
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
  });

  it('caches list queries and package details for one hour', async () => {
    const service = app.get(PackagesService);
    const query = { page: '1', items_per_page: '10', search: 'pro' };
    await service.list(query);
    await service.list(query);
    expect(repository.list).toHaveBeenCalledOnce();
    await service.list({ ...query, search: 'premium' });
    expect(repository.list).toHaveBeenCalledTimes(2);

    await service.findOne(id);
    await service.findOne(id);
    expect(repository.findById).toHaveBeenCalledOnce();
    expect(redis.client.set).toHaveBeenCalledTimes(3);
    for (const [, , options] of redis.client.set.mock.calls)
      expect(options).toEqual({ EX: 3600 });
  });

  it('invalidates list and detail caches after every successful write', async () => {
    const service = app.get(PackagesService);
    const query = { search: 'pro' };
    await service.list(query);
    await service.findOne(id);

    const writes = [
      () => service.create(validCreate),
      () => service.update(id, validCreate),
      () => service.updateStatus(id, { status: 'INACTIVE' as const }),
      () => service.delete(id),
    ];
    for (const write of writes) {
      const listCalls = repository.list.mock.calls.length;
      const detailCalls = repository.findById.mock.calls.length;
      await write();
      await service.list(query);
      await service.findOne(id);
      expect(repository.list).toHaveBeenCalledTimes(listCalls + 1);
      expect(repository.findById).toHaveBeenCalledTimes(detailCalls + 1);
    }
    expect(redis.client.incr).toHaveBeenCalledTimes(4);
  });

  it('returns details or 404', async () => {
    const response = await authed()
      .get(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(response.body.data.permissionCodes).toEqual(['article.create']);
    repository.findById.mockResolvedValue(null);
    await authed()
      .get('/api/v1/packages/22222222-2222-4222-8222-222222222222')
      .set('x-test-session', '1')
      .expect(404);
  });

  it('changes only status and exposes no PATCH content route', async () => {
    const response = await authed()
      .patch(`/api/v1/packages/${id}/status`)
      .set('x-test-session', '1')
      .send({ status: 'INACTIVE' })
      .expect(200);
    expect(repository.deactivateUnused).toHaveBeenCalledWith(id);
    expect(response.body.data.status).toBe('INACTIVE');
    repository.updateStatus.mockResolvedValue(row({ status: 'ACTIVE' }));
    const active = await authed()
      .patch(`/api/v1/packages/${id}/status`)
      .set('x-test-session', '1')
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(active.body.data.status).toBe('ACTIVE');
    for (const body of [
      { status: 'DELETED' },
      { status: 'ACTIVE', name: 'Changed' },
      { status: 'ACTIVE', maxUsers: 1 },
      { status: 'ACTIVE', permissionCodes: [] },
    ])
      await authed()
        .patch(`/api/v1/packages/${id}/status`)
        .set('x-test-session', '1')
        .send(body)
        .expect(400);
    await authed()
      .patch(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send({ name: 'Changed' })
      .expect(404);
    repository.updateStatus.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('missing', {
        code: 'P2025',
        clientVersion: '7.10.1',
      }),
    );
    await authed()
      .patch(`/api/v1/packages/${id}/status`)
      .set('x-test-session', '1')
      .send({ status: 'ACTIVE' })
      .expect(404);
  });

  it('rejects deactivation when a tenant registration uses the package', async () => {
    repository.deactivateUnused.mockResolvedValueOnce({ kind: 'in_use' });
    const response = await authed()
      .patch(`/api/v1/packages/${id}/status`)
      .set('x-test-session', '1')
      .send({ status: 'INACTIVE' })
      .expect(409);
    expect(response.body.message).toBe(
      'Package is used by a tenant registration.',
    );
    expect(repository.updateStatus).not.toHaveBeenCalled();
    expect(redis.client.incr).not.toHaveBeenCalled();
  });

  it('replaces all fields and permissions on an inactive unused package', async () => {
    repository.updateInactive.mockResolvedValue({
      kind: 'updated',
      package: row({
        code: 'ULTRA',
        name: 'Ultra',
        description: null,
        max_users: 25,
        status: 'INACTIVE',
        package_permissions: [{ permission_code: 'article.create' }],
      }),
    });
    const response = await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send({
        code: ' ultra ',
        name: ' Ultra ',
        maxUsers: 25,
        permissionCodes: ['article.create'],
      })
      .expect(200);
    expect(repository.updateInactive).toHaveBeenCalledWith(id, {
      code: 'ULTRA',
      name: 'Ultra',
      description: undefined,
      maxUsers: 25,
      permissionCodes: ['article.create'],
    });
    expect(response.body).toMatchObject({
      success: true,
      message: 'Package updated successfully',
      data: {
        code: 'ULTRA',
        name: 'Ultra',
        description: null,
        maxUsers: 25,
        status: 'INACTIVE',
        permissionCodes: ['article.create'],
      },
    });
    repository.findPermissionCodes.mockResolvedValue([]);
    repository.updateInactive.mockResolvedValue({
      kind: 'updated',
      package: row({
        status: 'INACTIVE',
        description: null,
        package_permissions: [],
      }),
    });
    const cleared = await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send({
        code: 'PRO',
        name: 'Pro',
        description: null,
        maxUsers: 15,
        permissionCodes: [],
      })
      .expect(200);
    expect(cleared.body.data).toMatchObject({
      description: null,
      permissionCodes: [],
    });
    expect(repository.updateInactive).toHaveBeenCalledWith(
      id,
      expect.objectContaining({
        description: null,
        permissionCodes: [],
      }),
    );
  });

  it('rejects invalid updates without reaching the transaction', async () => {
    const invalid = [
      { name: undefined },
      { code: 'bad-code' },
      { maxUsers: 0 },
      { permissionCodes: undefined },
      { permissionCodes: ['article.create', 'article.create'] },
      { status: 'INACTIVE' },
      { extra: true },
    ];
    for (const change of invalid) {
      await authed()
        .put(`/api/v1/packages/${id}`)
        .set('x-test-session', '1')
        .send({ ...validCreate, ...change })
        .expect(400);
    }
    repository.findPermissionCodes.mockResolvedValue([]);
    await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(400);
    expect(repository.updateInactive).not.toHaveBeenCalled();
  });

  it('returns 404 or 409 for an unavailable update and maps database conflicts', async () => {
    repository.updateInactive.mockResolvedValueOnce({ kind: 'missing' });
    await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(404);
    repository.updateInactive.mockResolvedValueOnce({ kind: 'conflict' });
    const conflict = await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(409);
    expect(conflict.body.message).toBe(
      'Only inactive packages without registrations can be updated.',
    );
    repository.updateInactive.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.10.1',
      }),
    );
    await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(409);
    repository.updateInactive.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('missing permission', {
        code: 'P2003',
        clientVersion: '7.10.1',
      }),
    );
    await authed()
      .put(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .send(validCreate)
      .expect(400);
  });

  it('deletes only inactive unreferenced packages', async () => {
    const response = await authed()
      .delete(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .expect(200);
    expect(response.body.data).toEqual({ id });
    repository.deleteInactive.mockResolvedValue({ count: 0 });
    const blocked = await authed()
      .delete(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .expect(409);
    expect(blocked.body.message).toBe(
      'Only inactive packages without registrations can be deleted.',
    );
    repository.findById.mockResolvedValue(null);
    await authed()
      .delete(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .expect(404);
    repository.deleteInactive.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', {
        code: 'P2003',
        clientVersion: '7.10.1',
      }),
    );
    await authed()
      .delete(`/api/v1/packages/${id}`)
      .set('x-test-session', '1')
      .expect(409);
  });

  it('documents request DTOs and response examples in Swagger', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const create = document.paths['/api/v1/packages']?.post;
    const requestBody = create?.requestBody;
    expect(requestBody).toBeDefined();
    const requestSchema = document.components?.schemas?.CreatePackageDto;
    expect(requestSchema?.properties).toMatchObject({
      code: { example: 'PRO' },
      maxUsers: { example: 15 },
      permissionCodes: { example: ['article.create', 'article.read.all'] },
    });
    expect(create?.responses?.['201']).toMatchObject({
      content: {
        'application/json': {
          example: { data: { code: 'PRO', maxUsers: 15 } },
        },
      },
    });
    expect(
      document.paths['/api/v1/packages']?.get?.responses?.['200'],
    ).toMatchObject({
      content: {
        'application/json': {
          example: {
            data: {
              pagination: { hasPrevious: false, hasNext: false },
            },
          },
        },
      },
    });
    const put = document.paths['/api/v1/packages/{id}']?.put;
    expect(put?.requestBody).toMatchObject({
      content: {
        'application/json': {
          examples: {
            replace: {
              value: {
                code: 'PRO',
                name: 'Pro',
                maxUsers: 15,
                permissionCodes: ['article.create', 'article.read.all'],
              },
            },
          },
        },
      },
    });
    expect(document.components?.schemas?.UpdatePackageDto).toMatchObject({
      required: expect.arrayContaining([
        'code',
        'name',
        'maxUsers',
        'permissionCodes',
      ]),
      properties: { description: { nullable: true } },
    });
    expect(
      document.components?.schemas?.UpdatePackageDto?.properties,
    ).not.toHaveProperty('status');
    expect(put?.responses?.['200']).toMatchObject({
      content: {
        'application/json': {
          example: {
            success: true,
            data: {
              code: 'PRO',
              maxUsers: 15,
              status: 'INACTIVE',
              permissionCodes: ['article.create', 'article.read.all'],
            },
          },
        },
      },
    });
    expect(document.paths['/api/v1/packages/{id}']?.patch).toBeUndefined();
    expect(document.paths['/api/v1/packages/{id}']?.put?.description).toContain(
      'tenant registrations',
    );
    expect(document.paths['/api/v1/packages/{id}']?.delete?.summary).toContain(
      'registration references',
    );
    expect(
      document.paths['/api/v1/packages/bulk']?.delete?.requestBody,
    ).toBeDefined();
  });

  it('bulk deletes selected packages, invalidates cache, and validates IDs', async () => {
    const response = await authed()
      .delete('/api/v1/packages/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds: [id] })
      .expect(200);
    expect(response.body.data).toEqual({ count: 1 });
    expect(repository.deleteInactiveMany).toHaveBeenCalledExactlyOnceWith([id]);
    expect(redis.client.incr).toHaveBeenCalledWith('packages:cache:version');

    for (const body of [
      { selectedIds: [] },
      { selectedIds: [id, id] },
      { selectedIds: ['invalid'] },
      { selectedIds: [id], extra: true },
    ]) {
      await authed().delete('/api/v1/packages/bulk').send(body).set('x-test-session', '1').expect(400);
    }
    expect(repository.deleteInactiveMany).toHaveBeenCalledTimes(1);

    redis.client.incr.mockClear();
    repository.deleteInactiveMany.mockResolvedValueOnce({ count: 0 });
    const skipped = await authed()
      .delete('/api/v1/packages/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds: [id] })
      .expect(200);
    expect(skipped.body).toEqual({
      success: true,
      message: 'Packages deleted successfully',
      data: { count: 0 },
    });
    expect(redis.client.incr).not.toHaveBeenCalled();
  });

  it('accepts up to 100 selected package IDs', async () => {
    const selectedIds = Array.from(
      { length: 101 },
      (_, index) =>
        `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    );
    await authed()
      .delete('/api/v1/packages/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds: selectedIds.slice(0, 100) })
      .expect(200);
    expect(repository.deleteInactiveMany).toHaveBeenCalledExactlyOnceWith(
      selectedIds.slice(0, 100),
    );
    await authed()
      .delete('/api/v1/packages/bulk')
      .set('x-test-session', '1')
      .send({ selectedIds })
      .expect(400);
    expect(repository.deleteInactiveMany).toHaveBeenCalledTimes(1);
  });
});
