import { AvatarService } from '../../../auth/services/avatar.service.js';
import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { verify } from 'argon2';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { authorizationFromUserRow } from '../../../auth/test/authorization-test.providers.js';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import { UsersRepository } from '../users.repository.js';
import { UsersService } from '../users.service.js';
import { UsersController } from '../users.controller.js';

// Real controller/service/repository, in-memory Prisma operations. This does not
// emulate PostgreSQL locks or validate database concurrency/migrations.
describe('Tenant user API lifecycle without database', () => {
  let app: INestApplication;
  type Stored = {
    id: string;
    name: string;
    email: string;
    tenant_id: string;
    role_id: string;
    status: string;
    password_hash: string;
    avatar_url: string | null;
    created_at: Date;
    updated_at: Date;
  };
  let stored = new Map<string, Stored>();
  const source = '22222222-2222-4222-8222-222222222222';
  const destination = '33333333-3333-4333-8333-333333333333';
  const noPackage = '44444444-4444-4444-8444-444444444444';
  const roles = new Map([
    ['ADMIN', '55555555-5555-4555-8555-555555555555'],
    ['EDITOR', '66666666-6666-4666-8666-666666666666'],
    ['SUPPORT', '77777777-7777-4777-8777-777777777777'],
    ['FOREIGN', '88888888-8888-4888-8888-888888888888'],
    ['SUPERADMIN', '99999999-9999-4999-8999-999999999999'],
  ]);
  const roleRows = new Map([
    [roles.get('ADMIN')!, { id: roles.get('ADMIN')!, code: 'ADMIN', tenant_id: null }],
    [roles.get('EDITOR')!, { id: roles.get('EDITOR')!, code: 'EDITOR', tenant_id: null }],
    [roles.get('SUPPORT')!, { id: roles.get('SUPPORT')!, code: 'SUPPORT', tenant_id: source }],
    [roles.get('FOREIGN')!, { id: roles.get('FOREIGN')!, code: 'SUPPORT', tenant_id: destination }],
    [roles.get('SUPERADMIN')!, { id: roles.get('SUPERADMIN')!, code: 'SUPERADMIN', tenant_id: null }],
  ]);
  let maxUsers = 10;
  const view = (u: Stored) => ({
    ...u,
    roles: { code: roleRows.get(u.role_id)!.code },
  });
  const tx = {
    $queryRaw: vi.fn(async () => []),
    users: {
      findFirst: vi.fn(async ({ where }) => {
        if (where.AND) {
          const u = stored.get(where.AND[1].id);
          return u ? view(u) : null;
        }
        const u = [...stored.values()].find(
          (u) =>
            u.tenant_id === where.tenant_id &&
            u.status === where.status &&
            u.role_id === roles.get('ADMIN') &&
            u.id !== where.id?.not,
        );
        return u ? { id: u.id } : null;
      }),
      count: vi.fn(
        async ({ where }) =>
          [...stored.values()].filter(
            (u) =>
              u.tenant_id === where.tenant_id &&
              where.status.in.includes(u.status),
          ).length,
      ),
      create: vi.fn(async ({ data }) => {
        if ([...stored.values()].some((u) => u.email === data.email && u.status !== 'DELETED'))
          throw new Prisma.PrismaClientKnownRequestError('duplicate', {
            code: 'P2002',
            clientVersion: '7',
            meta: { target: ['email'] },
          });
        const user: Stored = {
          id: randomUUID(),
          avatar_url: null,
          created_at: new Date(),
          updated_at: new Date(),
          ...data,
        };
        stored.set(user.id, user);
        return view(user);
      }),
      update: vi.fn(async ({ where, data }) => {
        const user = { ...stored.get(where.id)!, ...data };
        stored.set(user.id, user);
        return view(user);
      }),
    },
    tenants: {
      findUnique: vi.fn(async ({ where }) =>
        [source, destination, noPackage].includes(where.id)
          ? { id: where.id, status: 'ACTIVE' }
          : null,
      ),
    },
    tenant_registrations: {
      findUnique: vi.fn(async ({ where }) =>
        where.tenant_id === noPackage
          ? null
          : { package_id: 'package', status: 'ACTIVE' },
      ),
    },
    packages: { findUnique: vi.fn(async () => ({ max_users: maxUsers })) },
    roles: {
      findFirst: vi.fn(async ({ where }) => {
        const role = roleRows.get(where.id);
        return role && where.OR.some((scope: { tenant_id: string | null }) => scope.tenant_id === role.tenant_id)
          ? role : null;
      }),
    },
  };
  const prisma = {
    ...tx,
    users: {
      ...tx.users,
      findUnique: vi.fn(async () => ({
        status: 'ACTIVE',
        roles: { code: 'SUPERADMIN' },
      })),
    },
    $transaction: async (callback: (value: typeof tx) => Promise<unknown>) => {
      const before = new Map(stored);
      try {
        return await callback(tx);
      } catch (error) {
        stored = before;
        throw error;
      }
    },
  };
  const api = () => request(app.getHttpServer());
  const create = (email: string, tenant_id = source, role = 'EDITOR') =>
    api()
      .post('/api/v1/users')
      .send({
        name: 'An',
        email,
        tenant_id,
        role_id: roles.get(role),
        password: 'Initial-Pass-1!',
      });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        UsersService,
        {
          provide: AvatarService,
          useValue: { toUrl: (value: string | null) => value },
        },
        UsersRepository,
        ...authorizationFromUserRow(() => prisma.users.findUnique()),
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: { client: { del: async () => 1, get: async () => null, set: async () => {}, incr: async () => 1 } } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = { userId: 'superadmin', save: (done: () => void) => done() } as unknown as Request['session'];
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
    stored = new Map();
    maxUsers = 10;
  });

  it('accepts a selected tenant role and preserves it across status, password, delete and restore', async () => {
    const created = await create('support@example.com', source, 'SUPPORT').expect(201);
    const id = created.body.data.id;
    expect(created.body.data).toMatchObject({ tenant_id: source, role: 'SUPPORT', status: 'ACTIVE' });
    const detail = await api().get(`/api/v1/users/${id}`).expect(200);
    expect(detail.body.data.role).toBe('SUPPORT');
    await api().patch(`/api/v1/users/${id}/status`).send({ status: 'INACTIVE' }).expect(200);
    await api().patch(`/api/v1/users/${id}/password`).send({ newPassword: 'Changed-Pass-1!' }).expect(200);
    await api().delete(`/api/v1/users/${id}`).expect(200);
    await api().post(`/api/v1/users/${id}/restore`).expect(200);
    expect(stored.get(id)).toMatchObject({ tenant_id: source, role_id: roles.get('SUPPORT'), status: 'ACTIVE' });
    expect(JSON.stringify(detail.body)).not.toContain('password');
  });

  it('rejects missing, foreign and SUPERADMIN roles without writing', async () => {
    for (const [role_id, status] of [
      [randomUUID(), 404],
      [roles.get('FOREIGN')!, 404],
      [roles.get('SUPERADMIN')!, 400],
    ] as const) {
      await api().post('/api/v1/users').send({
        name: 'An', email: 'invalid-role@example.com', password: 'Initial-Pass-1!', tenant_id: source, role_id,
      }).expect(status);
      expect(stored.size).toBe(0);
    }
  });

  it('retains ADMIN uniqueness when the role is selected by ID across create, activation and restore', async () => {
    const created = await create('first-admin@example.com', source, 'ADMIN').expect(201);
    const firstId = created.body.data.id;
    await create('second-admin@example.com', source, 'ADMIN').expect(409);
    expect(stored.size).toBe(1);
    await api().patch(`/api/v1/users/${firstId}/status`).send({ status: 'INACTIVE' }).expect(200);
    const second = await create('second-admin@example.com', source, 'ADMIN').expect(201);
    await api().patch(`/api/v1/users/${firstId}/status`).send({ status: 'ACTIVE' }).expect(409);
    expect(stored.get(firstId)!.status).toBe('INACTIVE');
    await api().delete(`/api/v1/users/${firstId}`).expect(200);
    await api().post(`/api/v1/users/${firstId}/restore`).expect(409);
    expect(stored.get(firstId)!.status).toBe('DELETED');
    await api().delete(`/api/v1/users/${second.body.data.id}`).expect(200);
    await api().post(`/api/v1/users/${firstId}/restore`).expect(200);
    expect(stored.get(firstId)).toMatchObject({ role_id: roles.get('ADMIN'), tenant_id: source, status: 'ACTIVE' });
  });

  it('enforces tenant eligibility, roles, transfers, capacity, passwords and restore across routes', async () => {
    await create('nogroup@example.com', noPackage).expect(409);
    expect(stored.size).toBe(0);
    const first = await create('an@example.com').expect(201);
    const id = first.body.data.id;
    for (const body of [{ role: 'ADMIN' }, { tenant_id: destination }]) {
      await api().patch(`/api/v1/users/${id}`).send(body).expect(400);
    }
    expect(stored.get(id)).toMatchObject({ tenant_id: source, role_id: roles.get('EDITOR') });
    const admin = await create(
      'admin@example.com',
      source,
      'ADMIN',
    ).expect(201);
    await api()
      .patch(`/api/v1/users/${id}/status`)
      .send({ status: 'INACTIVE' })
      .expect(200);
    maxUsers = 2;
    await create('over-limit@example.com', source).expect(409); // Includes INACTIVE + ADMIN.
    await api()
      .patch(`/api/v1/users/${id}/password`)
      .send({ newPassword: 'Changed-Pass-1!' })
      .expect(200);
    expect(
      await verify(stored.get(id)!.password_hash, 'Changed-Pass-1!'),
    ).toBe(true);
    expect(
      await verify(stored.get(id)!.password_hash, 'Initial-Pass-1!'),
    ).toBe(false);
    await api().delete(`/api/v1/users/${id}`).expect(200);
    const reused = await create('an@example.com').expect(201); // DELETED email can be reused.
    await api().delete(`/api/v1/users/${reused.body.data.id}`).expect(200);
    await api()
      .patch(`/api/v1/users/${id}/password`)
      .send({ newPassword: 'Changed-Pass-1!' })
      .expect(409);
    maxUsers = 1;
    await api().post(`/api/v1/users/${id}/restore`).expect(409);
    expect(stored.get(id)!.status).toBe('DELETED');
    await api().delete(`/api/v1/users/${admin.body.data.id}`).expect(200);
    const restored = await api()
      .post(`/api/v1/users/${id}/restore`)
      .expect(200);
    expect(restored.body.data).toMatchObject({
      tenant_id: source,
      role: 'EDITOR',
      status: 'ACTIVE',
    });
    expect(JSON.stringify(restored.body)).not.toContain('password');
    await api().post(`/api/v1/users/${id}/restore`).expect(409);
  });
});
