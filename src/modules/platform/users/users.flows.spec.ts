import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { verify } from 'argon2';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../infrastructure/redis/redis.service.js';
import { SuperadminAuthService } from '../../../common/auth/superadmin-auth.service.js';
import { SuccessResponseInterceptor } from '../../../common/response/success-response.interceptor.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';
import { UsersController } from './users.controller.js';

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
    ['ADMIN', 'admin-role'],
    ['EDITOR', 'editor-role'],
  ]);
  let maxUsers = 10;
  const view = (u: Stored) => ({
    ...u,
    roles: { code: u.role_id === roles.get('ADMIN') ? 'ADMIN' : 'EDITOR' },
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
        if ([...stored.values()].some((u) => u.email === data.email))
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
      findUnique: vi.fn(async ({ where }) => ({ id: roles.get(where.code) })),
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
        role,
        password: 'initial-password',
      });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        UsersService,
        UsersRepository,
        SuperadminAuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: { client: { del: async () => 1 } } },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = { userId: 'superadmin' } as Request['session'];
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

  it('enforces tenant eligibility, roles, transfers, capacity, passwords and restore across routes', async () => {
    await create('nogroup@example.com', noPackage).expect(409);
    expect(stored.size).toBe(0);
    const first = await create('an@example.com').expect(201);
    const id = first.body.data.id;
    await api()
      .patch(`/api/v1/users/${id}`)
      .send({ role: 'ADMIN' })
      .expect(200);
    await create('second-admin@example.com', source, 'ADMIN').expect(409);
    await api()
      .patch(`/api/v1/users/${id}`)
      .send({ role: 'EDITOR', tenant_id: destination })
      .expect(409);
    expect(stored.get(id)).toMatchObject({
      tenant_id: source,
      role_id: 'admin-role',
    });
    await api()
      .patch(`/api/v1/users/${id}`)
      .send({ role: 'EDITOR' })
      .expect(200);
    await api()
      .patch(`/api/v1/users/${id}`)
      .send({ tenant_id: destination })
      .expect(200);
    const admin = await create(
      'admin@example.com',
      destination,
      'ADMIN',
    ).expect(201);
    await api()
      .patch(`/api/v1/users/${id}/status`)
      .send({ status: 'INACTIVE' })
      .expect(200);
    maxUsers = 2;
    await create('over-limit@example.com', destination).expect(409); // Includes INACTIVE + ADMIN.
    await api()
      .patch(`/api/v1/users/${id}/password`)
      .send({ newPassword: 'changed-password' })
      .expect(200);
    expect(
      await verify(stored.get(id)!.password_hash, 'changed-password'),
    ).toBe(true);
    expect(
      await verify(stored.get(id)!.password_hash, 'initial-password'),
    ).toBe(false);
    await api().delete(`/api/v1/users/${id}`).expect(200);
    await create('an@example.com').expect(409); // DELETED email remains reserved.
    await api()
      .patch(`/api/v1/users/${id}/password`)
      .send({ newPassword: 'changed-password' })
      .expect(409);
    maxUsers = 1;
    await api().post(`/api/v1/users/${id}/restore`).expect(409);
    expect(stored.get(id)!.status).toBe('DELETED');
    await api().delete(`/api/v1/users/${admin.body.data.id}`).expect(200);
    const restored = await api()
      .post(`/api/v1/users/${id}/restore`)
      .expect(200);
    expect(restored.body.data).toMatchObject({
      tenant_id: destination,
      role: 'EDITOR',
      status: 'ACTIVE',
    });
    expect(JSON.stringify(restored.body)).not.toContain('password');
    await api().post(`/api/v1/users/${id}/restore`).expect(409);
  });
});
