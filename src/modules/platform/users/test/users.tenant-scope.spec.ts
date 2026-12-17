import { AvatarService } from '../../../auth/services/avatar.service.js';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { authorizationProviders } from '../../../auth/test/authorization-test.providers.js';
import { TenantUsersController, UsersController } from '../users.controller.js';
import { UsersRepository } from '../users.repository.js';
import { UsersService } from '../users.service.js';

type Row = Record<string, any>;

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [tenantA, tenantB] = [uuid(1), uuid(2)];
const [adminA, memberA, deletedA, memberB] = [
  uuid(11),
  uuid(12),
  uuid(13),
  uuid(21),
];
const [adminRole, supportA, supportB] = [uuid(31), uuid(32), uuid(33)];
const roles: Row[] = [
  { id: adminRole, code: 'ADMIN', tenant_id: null },
  { id: supportA, code: 'SUPPORT', tenant_id: tenantA },
  { id: supportB, code: 'SUPPORT', tenant_id: tenantB },
];

// Enough of Prisma's `where` to prove which rows each query can reach.
const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return value.every((part: Row) => matches(row, part));
    if (key === 'OR') return value.some((part: Row) => matches(row, part));
    if (key === 'roles') {
      if ('is' in value && value.is === null) return !row.roles;
      return !!row.roles && matches(row.roles, value.is ?? value);
    }
    if (value === null || typeof value !== 'object') return row[key] === value;
    if ('in' in value) return value.in.includes(row[key]);
    if ('not' in value) return row[key] !== value.not;
    return String(row[key]).toLowerCase().includes(value.contains);
  });

describe('Tenant scope of /tenant/users (in-memory database)', () => {
  let app: INestApplication;
  let users: Row[];
  const cache = new Map<string, string>();
  const redis = {
    client: {
      get: async (key: string) => cache.get(key) ?? null,
      set: async (key: string, value: string) => void cache.set(key, value),
      del: async (key: string) => void cache.delete(key),
      incr: async (key: string) =>
        void cache.set(key, String(Number(cache.get(key) ?? 0) + 1)),
    },
  };
  const find = (where: Row) => users.filter((row) => matches(row, where));
  const insert = (data: Row) => {
    const row: Row = {
      avatar_url: null,
      created_at: new Date(),
      updated_at: new Date(),
      ...data,
      roles: roles.find((role) => role.id === data.role_id) ?? null,
    };
    users.push(row);
    return row;
  };
  const db: Row = {
    $queryRaw: async () => [],
    $transaction: async (work: any) =>
      Array.isArray(work) ? Promise.all(work) : work(db),
    users: {
      findFirst: async ({ where }: Row) => find(where)[0] ?? null,
      findMany: async ({ where }: Row) => find(where),
      count: async ({ where }: Row) => find(where).length,
      create: async ({ data }: Row) => insert({ id: uuid(99), ...data }),
      update: async ({ where, data }: Row) =>
        Object.assign(find(where)[0], data),
      updateMany: async ({ where, data }: Row) => ({
        count: find(where).map((row) => Object.assign(row, data)).length,
      }),
    },
    roles: {
      findFirst: async ({ where }: Row) =>
        roles.find((role) => matches(role, where)) ?? null,
      findUnique: async ({ where }: Row) =>
        roles.find((role) => role.id === where.id) ?? null,
    },
    tenants: { findUnique: async () => ({ status: 'ACTIVE' }) },
    tenant_registrations: {
      findUnique: async () => ({ status: 'ACTIVE', package_id: uuid(41) }),
    },
    packages: { findUnique: async () => ({ max_users: 10 }) },
  };
  const identities: Row = {
    [adminA]: { id: adminA, role: 'ADMIN', tenantId: tenantA, permissions: {} },
    root: { id: 'root', role: 'SUPERADMIN', tenantId: null, permissions: {} },
  };

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const call = (method: Method, path: string, actor = adminA) =>
    request(app.getHttpServer())[method](path).set('x-actor', actor);
  const tenant = (method: Method, path = '') =>
    call(method, `/tenant/users${path}`);
  const snapshot = () => JSON.stringify(users);

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController, TenantUsersController],
      providers: [
        UsersService,
        {
          provide: AvatarService,
          useValue: { toUrl: (value: string | null) => value },
        },
        UsersRepository,
        { provide: PrismaService, useValue: db },
        { provide: RedisService, useValue: redis },
        ...authorizationProviders(async (id: string) => identities[id]),
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = { userId: req.get('x-actor') } as Request['session'];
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
    await app.init();
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    cache.clear();
    users = [];
    for (const [id, tenant_id, role_id, status] of [
      [adminA, tenantA, adminRole, 'ACTIVE'],
      [memberA, tenantA, supportA, 'ACTIVE'],
      [deletedA, tenantA, supportA, 'DELETED'],
      [memberB, tenantB, supportB, 'ACTIVE'],
    ])
      insert({
        id,
        tenant_id,
        role_id,
        status,
        name: id,
        email: `${id}@example.com`,
      });
  });

  it('lists only the tenant of the admin and refuses tenant_id', async () => {
    const { body } = await tenant('get').expect(200);
    expect(body.data.pagination.total).toBe(1);
    expect(body.data.items.map((row: Row) => row.id)).toEqual([memberA]);
    await tenant('get', `?tenant_id=${tenantB}`).expect(400);
    await tenant('get', `?tenant_id=${tenantA}`).expect(400);
  });

  it('hides ADMIN accounts from tenant reads but not from SUPERADMIN', async () => {
    await call('get', `/users/${adminA}`, 'root').expect(200);
    await tenant('get', `/${adminA}`).expect(404);
    for (const query of ['?status=ACTIVE', `?search=${adminA}`]) {
      const { body } = await tenant('get', query).expect(200);
      expect(body.data.items.map((row: Row) => row.id)).not.toContain(adminA);
    }
    const { body } = await call('get', '/users', 'root').expect(200);
    expect(body.data.items.map((row: Row) => row.id)).toContain(adminA);
  });

  it('treats another ADMIN of the tenant as missing on every write', async () => {
    const oldAdmin = uuid(14);
    for (const status of ['INACTIVE', 'DELETED']) {
      users = users.filter((row) => row.id !== oldAdmin);
      insert({
        id: oldAdmin,
        tenant_id: tenantA,
        role_id: adminRole,
        status,
        name: 'Old admin',
        email: 'old-admin@example.com',
      });
      const before = snapshot();
      await tenant('patch', `/${oldAdmin}/status`)
        .send({ status: 'ACTIVE' })
        .expect(404);
      await tenant('delete', `/${oldAdmin}`).expect(404);
      await tenant('post', `/${oldAdmin}/restore`).expect(404);
      await tenant('patch', `/${oldAdmin}/password`)
        .send({ newPassword: 'New-Password-1!' })
        .expect(404);
      for (const action of ['bulk-delete', 'bulk-restore'])
        await tenant('post', `/${action}`)
          .send({ ids: [deletedA, oldAdmin] })
          .expect(404);
      expect(snapshot()).toBe(before);
    }
    // SUPERADMIN still manages the account.
    users.find((row) => row.id === oldAdmin)!.status = 'INACTIVE';
    await call('delete', `/users/${oldAdmin}`, 'root').expect(200);
  });

  it('lets only an ADMIN choose retained users and validates the body', async () => {
    const put = (body: Row, actor = adminA) =>
      request(app.getHttpServer())
        .put('/tenant/users/retained')
        .set('x-actor', actor)
        .send(body);
    await put({ user_ids: [] }, 'root').expect(403);
    await put({}).expect(400);
    await put({ user_ids: ['nope'] }).expect(400);
    await put({ user_ids: [], tenant_id: tenantB }).expect(400);
    // The harness tenant is not EXCEEDED.
    const { body } = await put({ user_ids: [memberA] }).expect(409);
    expect(body.code ?? body.message).toBeDefined();
    expect(users.every((row) => row.status !== 'RETAINED')).toBe(true);
  });

  it('never serves a cached platform read to a tenant admin', async () => {
    await call('get', `/users/${memberB}`, 'root').expect(200);
    await call('get', '/users', 'root').expect(200);
    await tenant('get', `/${memberB}`).expect(404);
    const { body } = await tenant('get').expect(200);
    expect(body.data.pagination.total).toBe(1);
  });

  it('treats users of other tenants as missing on every write', async () => {
    const before = snapshot();
    await tenant('patch', `/${memberB}/status`)
      .send({ status: 'INACTIVE' })
      .expect(404);
    await tenant('delete', `/${memberB}`).expect(404);
    await tenant('post', `/${memberB}/restore`).expect(404);
    await tenant('patch', `/${memberB}/password`)
      .send({ newPassword: 'New-Password-1!' })
      .expect(404);
    for (const action of ['bulk-delete', 'bulk-restore'])
      await tenant('post', `/${action}`)
        .send({ ids: [memberA, memberB] })
        .expect(404);
    expect(snapshot()).toBe(before);
  });

  it('manages other users of its own tenant', async () => {
    await tenant('patch', `/${memberA}/password`)
      .send({ newPassword: 'New-Password-1!' })
      .expect(200);
    await tenant('patch', `/${memberA}/status`)
      .send({ status: 'INACTIVE' })
      .expect(200);
    await tenant('post', '/bulk-delete')
      .send({ ids: [memberA] })
      .expect(200);
    await tenant('post', '/bulk-restore')
      .send({ ids: [memberA, deletedA] })
      .expect(200);
    await tenant('delete', `/${memberA}`).expect(200);
    await tenant('post', `/${memberA}/restore`).expect(200);
  });

  it('refuses to lock, delete or reset its own account', async () => {
    const before = snapshot();
    const responses = [
      await tenant('patch', `/${adminA}/status`).send({ status: 'INACTIVE' }),
      await tenant('delete', `/${adminA}`),
      await tenant('post', '/bulk-delete').send({ ids: [memberA, adminA] }),
      await tenant('patch', `/${adminA}/password`).send({
        newPassword: 'New-Password-1!',
      }),
    ];
    for (const { status, body } of responses)
      expect([status, body.message]).toEqual([
        409,
        'You cannot perform this action on your own account.',
      ]);
    expect(snapshot()).toBe(before);
  });

  it('creates inside its tenant with its own roles only', async () => {
    const body = {
      name: 'New',
      email: 'new@example.com',
      password: 'Initial-Pass-1!',
      role_id: supportA,
    };
    await tenant('post')
      .send({ ...body, tenant_id: tenantA })
      .expect(400);
    await tenant('post')
      .send({ ...body, role_id: supportB })
      .expect(404);
    await tenant('post')
      .send({ ...body, role_id: adminRole })
      .expect(400);
    const created = await tenant('post').send(body).expect(201);
    expect(created.body.data.tenant_id).toBe(tenantA);
  });

  it('has no profile update route and keeps both audiences apart', async () => {
    await tenant('patch', `/${memberA}`).send({ name: 'x' }).expect(404);
    await call('get', '/tenant/users', 'root').expect(403);
    await call('get', '/users').expect(403);
    await call('patch', `/users/${memberA}/password`)
      .send({ newPassword: 'New-Password-1!' })
      .expect(403);
  });
});
