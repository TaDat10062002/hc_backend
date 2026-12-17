import type { AvatarService } from '../../../auth/services/avatar.service.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import { RedisService } from '../../../../infrastructure/redis/redis.service.js';
import { TenantRbacModule } from '../tenant-rbac.module.js';
import { TenantRbacRepository } from '../tenant-rbac.repository.js';
import { TenantRbacService } from '../tenant-rbac.service.js';
import { AuthRepository } from '../../../auth/auth.repository.js';
import { AuthService } from '../../../auth/auth.service.js';
import { AuthorizationGuard } from '../../../auth/guards/authorization.guard.js';
import { APP_GUARD } from '@nestjs/core';
import { TenantRegistrationsRepository } from '../../tenant-registrations/tenant-registrations.repository.js';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
const url = process.env.RBAC_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
suite('Tenant RBAC PostgreSQL and HTTP integration', () => {
  let app: INestApplication,
    db: PrismaClient,
    client: pg.Client,
    rbac: TenantRbacService,
    auth: AuthRepository;
  const schema = `rbac_${randomUUID().replaceAll('-', '')}`;
  const t = randomUUID(),
    otherTenant = randomUUID(),
    admin = randomUUID(),
    superadmin = randomUUID(),
    editor = randomUUID(),
    plain = randomUUID();
  const ar = randomUUID(),
    sr = randomUUID(),
    er = randomUUID();
  const redis = {
    client: {
      del: vi.fn().mockResolvedValue(1),
      incr: vi.fn().mockResolvedValue(1),
      get: vi.fn(),
      set: vi.fn().mockResolvedValue('OK'),
    },
  };
  const api = () => request(app.getHttpServer());
  const actor = (r: request.Test, id = admin) => r.set('x-test-actor', id);
  const create = (
    code = `R_${randomUUID().replaceAll('-', '')}`,
    permissionCodes = ['A', 'B', 'C'],
  ) =>
    actor(api().post('/api/v1/tenant/roles')).send({
      code,
      name: code,
      permissionCodes,
    });
  beforeAll(async () => {
    if (process.env.DATABASE_URL) {
      const a = new URL(url!),
        b = new URL(process.env.DATABASE_URL);
      if (
        a.hostname === b.hostname &&
        (a.port || '5432') === (b.port || '5432') &&
        a.pathname === b.pathname
      )
        throw new Error('Use a separate RBAC test database.');
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query(`CREATE TYPE user_status AS ENUM ('ACTIVE','INACTIVE','DELETED','RETAINED'); CREATE TYPE tenant_status AS ENUM ('ACTIVE','INACTIVE','DELETED','EXCEEDED');
      CREATE TABLE tenants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email text NOT NULL, slug text NOT NULL, status tenant_status NOT NULL DEFAULT 'ACTIVE', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code text NOT NULL,name text NOT NULL,description text); CREATE UNIQUE INDEX roles_code_key ON roles(code);
      CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid REFERENCES tenants(id),role_id uuid REFERENCES roles(id) ON DELETE RESTRICT,status user_status NOT NULL DEFAULT 'ACTIVE', email text NOT NULL UNIQUE, name text NOT NULL,password_hash text NOT NULL, avatar_url text,email_verified_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE tenant_permissions(tenant_id uuid NOT NULL REFERENCES tenants(id),permission_code varchar(100) NOT NULL,name varchar(150) NOT NULL,description text NOT NULL,group_code varchar(40) NOT NULL,display_order int NOT NULL,PRIMARY KEY(tenant_id,permission_code));
      CREATE TYPE package_status AS ENUM ('ACTIVE','INACTIVE'); CREATE TYPE tenant_registration_status AS ENUM ('PENDING','ACTIVE');
      CREATE TABLE packages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),code varchar(100) NOT NULL UNIQUE,name varchar(150) NOT NULL,description text,max_users int NOT NULL,status package_status NOT NULL DEFAULT 'ACTIVE',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
      CREATE TABLE system_permissions(code varchar(100) PRIMARY KEY,name varchar(150),description text,group_code varchar(40),display_order int);
      CREATE TABLE package_permissions(package_id uuid REFERENCES packages(id),permission_code varchar(100) REFERENCES system_permissions(code),PRIMARY KEY(package_id,permission_code));
      CREATE TABLE tenant_registrations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid UNIQUE REFERENCES tenants(id),package_id uuid REFERENCES packages(id),status tenant_registration_status DEFAULT 'ACTIVE',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),started_at timestamptz,ended_at timestamptz,downgrade_failed_at timestamptz);`);
    await client.query(
      await readFile(
        'prisma/migrations/20261124050000_add_tenant_rbac/migration.sql',
        'utf8',
      ),
    );
    await client.query(
      "INSERT INTO tenants(id,name,email,slug) VALUES ($1,'A','a@test.invalid','a'),($2,'B','b@test.invalid','b')",
      [t, otherTenant],
    );
    await client.query(
      "INSERT INTO roles(id,code,name) VALUES ($1,'ADMIN','Admin'),($2,'SUPERADMIN','Root'),($3,'EDITOR','Editor')",
      [ar, sr, er],
    );
    for (const [id, role, tenant] of [
      [admin, ar, t],
      [superadmin, sr, null],
      [editor, er, t],
      [plain, null, t],
    ])
      await client.query(
        "INSERT INTO users(id,role_id,tenant_id,email,name,password_hash) VALUES ($1,$2,$3,$4,'Test','hash')",
        [id, role, tenant, `${id}@test.invalid`],
      );
    for (const [i, c] of ['A', 'B', 'C'].entries())
      await client.query(
        "INSERT INTO tenant_permissions VALUES ($1,$2,$2,'description','group',$3)",
        [t, c, i],
      );
    db = new PrismaClient({
      adapter: new PrismaPg(
        { connectionString: url, options: `-c search_path=${schema}` },
        { schema },
      ),
    });
    rbac = new TenantRbacService(
      new TenantRbacRepository(db as PrismaService),
      redis as unknown as RedisService,
    );
    auth = new AuthRepository(db as PrismaService);
    const module = await Test.createTestingModule({
      imports: [TenantRbacModule],
      providers: [
        { provide: APP_GUARD, useClass: AuthorizationGuard },
        {
          provide: AuthService,
          useValue: new AuthService(auth, redis as unknown as RedisService, { toUrl: (value: string | null) => value } as unknown as AvatarService),
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(RedisService)
      .useValue(redis)
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalInterceptors(new SuccessResponseInterceptor());
    app.use(
      (
        req: { headers: Record<string, string>; session?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        req.session = {
          userId: req.headers['x-test-actor'],
          role: 'SUPERADMIN',
          tenantId: otherTenant,
          permissions: { STALE: true },
        };
        next();
      },
    );
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    if (client) {
      await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await client.end();
    }
  });
  it('registers eighteen operations and tenant parameter only on SUPERADMIN routes', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().addCookieAuth('helpcenter.sid').build(),
    );
    const paths = Object.entries(doc.paths).filter(
      ([p]) => p.includes('/roles') || p.endsWith('/permissions'),
    );
    expect(
      paths.reduce((n, [, methods]) => n + Object.keys(methods).length, 0),
    ).toBe(18);
    for (const [path, methods] of paths)
      for (const operation of Object.values(methods)) {
        expect(operation?.security).toContainEqual({ 'helpcenter.sid': [] });
        expect(operation?.tags).toEqual([
          path.includes('{tenant_id}')
            ? 'Superadmin - Tenant RBAC'
            : 'Admin - Tenant RBAC',
        ]);
        const params = operation?.parameters ?? [];
        expect(params.some((p) => 'name' in p && p.name === 'tenant_id')).toBe(
          path.includes('{tenant_id}'),
        );
      }
  });
  it('runs actor matrix for all eight operations on both prefixes', async () => {
    const role = (await create()).body.data.id;
    const custom = randomUUID(),
      inactive = randomUUID(),
      deleted = randomUUID();
    for (const [id, status, roleId] of [
      [custom, 'ACTIVE', role],
      [inactive, 'INACTIVE', ar],
      [deleted, 'DELETED', ar],
    ])
      await client.query(
        "INSERT INTO users(id,tenant_id,role_id,status,email,name,password_hash) VALUES ($1,$2,$3,$4,$5,'Matrix','hash')",
        [id, t, roleId, status, `${id}@test.invalid`],
      );
    const operations: [string, string, unknown][] = [
      ['get', 'permissions', null],
      ['get', 'roles', null],
      [
        'post',
        'roles',
        { code: 'MATRIX', name: 'Matrix', permissionCodes: [] },
      ],
      ['delete', 'roles', { ids: [randomUUID()] }],
      ['get', `roles/${role}`, null],
      ['patch', `roles/${role}`, { name: 'Updated' }],
      ['post', 'roles/bulk-assign', { role_id: role, user_ids: [editor] }],
      ['post', 'roles/bulk-unassign', { role_id: role, user_ids: [editor] }],
    ];
    for (const prefix of ['/api/v1/tenant', `/api/v1/tenants/${t}`])
      for (const [method, suffix, body] of operations) {
        for (const id of [
          undefined,
          editor,
          plain,
          custom,
          inactive,
          deleted,
          prefix.includes('/tenants/') ? admin : superadmin,
        ]) {
          let req = api()[method as 'get'](`${prefix}/${suffix}`);
          if (id) req = actor(req, id);
          if (body) req = req.send(body);
          expect((await req).status).toBe(
            !id || [inactive, deleted].includes(id) ? 401 : 403,
          );
        }
      }
    await client.query("UPDATE users SET status='INACTIVE' WHERE id=$1", [
      plain,
    ]);
    expect((await actor(api().get('/api/v1/tenant/roles'), plain)).status).toBe(
      401,
    );
    await client.query(
      "UPDATE users SET status='ACTIVE',role_id=$2,tenant_id=null WHERE id=$1",
      [plain, ar],
    );
    expect((await actor(api().get('/api/v1/tenant/roles'), plain)).status).toBe(
      403,
    );
    await client.query(
      'UPDATE users SET role_id=null,tenant_id=$2 WHERE id=$1',
      [plain, t],
    );
    expect(
      (await actor(api().get(`/api/v1/tenants/${t}/roles`), superadmin)).status,
    ).toBe(200);
    expect((await actor(api().get('/api/v1/tenant/roles'))).status).toBe(200);
  });
  it('rejects a custom tenant role creating roles', async () => {
    const role = (await create()).body.data.id;
    await client.query('UPDATE users SET role_id=$2 WHERE id=$1', [
      plain,
      role,
    ]);
    const response = await actor(api().post('/api/v1/tenant/roles'), plain).send(
      { code: 'ESCALATE', name: 'x', permissionCodes: [] },
    );
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('AUTHZ_ROLE_REQUIRED');
    await client.query('UPDATE users SET role_id=null WHERE id=$1', [plain]);
  });
  it('validates input, rejects tenant selection, and isolates resources', async () => {
    for (const body of [
      { code: ' admin ', name: 'x', permissionCodes: [] },
      { code: 'OK', name: ' ', permissionCodes: [] },
      { code: 'OK', name: 'x', permissionCodes: null },
      { code: 'OK', name: 'x', permissionCodes: ['a'] },
      { code: 'OK', name: 'x', permissionCodes: ['A', 'A'] },
      { code: 'OK', name: 'x', permissionCodes: [], tenant_id: t },
    ])
      expect(
        (await actor(api().post('/api/v1/tenant/roles')).send(body)).status,
      ).toBe(400);
    expect(
      (await actor(api().get(`/api/v1/tenant/roles?tenant_id=${t}`))).status,
    ).toBe(400);
    for (const q of [
      'items_per_page=0',
      'items_per_page=101',
      'items_per_page=abc',
      'page=0',
      'cursor=bad',
      'unknown=1',
    ])
      expect((await actor(api().get(`/api/v1/tenant/roles?${q}`))).status).toBe(
        400,
      );
    for (const q of [
      'items_per_page=0',
      'items_per_page=101',
      'cursor=bad',
      'page=1',
      'unknown=1',
    ])
      expect(
        (await actor(api().get(`/api/v1/tenant/roles/cursor?${q}`))).status,
      ).toBe(400);
    const role = (await create()).body.data.id;
    expect(
      (await actor(api().patch(`/api/v1/tenant/roles/${role}`)).send({}))
        .status,
    ).toBe(400);
    expect(
      (
        await actor(api().patch(`/api/v1/tenant/roles/${role}`)).send({
          code: null,
        })
      ).status,
    ).toBe(400);
    expect((await actor(api().get(`/api/v1/tenant/roles/${er}`))).status).toBe(
      404,
    );
    expect(
      (
        await actor(
          api().get(`/api/v1/tenants/${otherTenant}/roles/${role}`),
          superadmin,
        )
      ).status,
    ).toBe(404);
    for (const ids of [
      [],
      [role, role.toUpperCase()],
      Array.from({ length: 101 }, () => randomUUID()),
    ])
      expect(
        (await actor(api().delete('/api/v1/tenant/roles')).send({ ids }))
          .status,
      ).toBe(400);
    expect(
      (
        await actor(api().delete('/api/v1/tenant/roles')).send({
          ids: [role, er],
        })
      ).status,
    ).toBe(404);
    expect(
      (await actor(api().get(`/api/v1/tenant/roles/${role}`))).status,
    ).toBe(200);
  });
  it('returns HTTP 409 for duplicate codes on create/update within a tenant', async () => {
    const first = await create('DUPLICATE_HTTP', []);
    expect(first.status).toBe(201);
    const duplicate = await create(' duplicate_http ', []);
    expect(duplicate.status).toBe(409);
    const second = await create('SECOND_HTTP', ['A']);
    expect(second.status).toBe(201);
    const conflictingUpdate = await actor(
      api().patch(`/api/v1/tenant/roles/${second.body.data.id}`),
    ).send({
      code: ' duplicate_http ',
      name: 'Should roll back',
      permissionCodes: [],
    });
    expect(conflictingUpdate.status).toBe(409);
    const unchanged = await actor(
      api().get(`/api/v1/tenant/roles/${second.body.data.id}`),
    );
    expect(unchanged.body.data).toMatchObject({
      code: 'SECOND_HTTP',
      name: 'SECOND_HTTP',
      permissionCodes: ['A'],
    });
    const ownCode = await actor(
      api().patch(`/api/v1/tenant/roles/${second.body.data.id}`),
    ).send({ code: ' second_http ', name: 'New name' });
    expect(ownCode.status).toBe(200);
    const other = await actor(
      api().post(`/api/v1/tenants/${otherTenant}/roles`),
      superadmin,
    ).send({ code: 'SECOND_HTTP', name: 'Other tenant', permissionCodes: [] });
    expect(other.status).toBe(201);
    expect(
      (
        await actor(
          api().patch(`/api/v1/tenant/roles/${second.body.data.id}`),
        ).send({ code: 'SECOND_HTTP' })
      ).status,
    ).toBe(200);
  });
  it('preserves configured permissions after snapshot downgrade and metadata edits', async () => {
    const result = await create();
    expect(result.status).toBe(201);
    const role = result.body.data.id;
    await actor(api().post('/api/v1/tenant/roles/bulk-assign')).send({
      role_id: role,
      user_ids: [editor],
    });
    expect((await auth.findIdentityById(editor))?.permissions).toEqual({
      A: true,
      B: true,
      C: true,
    });
    await client.query(
      "DELETE FROM tenant_permissions WHERE tenant_id=$1 AND permission_code='C'",
      [t],
    );
    const changed = await actor(
      api().patch(`/api/v1/tenant/roles/${role}`),
    ).send({ name: ' Renamed ' });
    expect(changed.body.data).toMatchObject({
      name: 'Renamed',
      permissionCodes: ['A', 'B', 'C'],
      effectivePermissionCodes: ['A', 'B'],
    });
    expect((await auth.findIdentityById(editor))?.permissions).toEqual({
      A: true,
      B: true,
    });
    for (const c of ['C', 'D'])
      await client.query(
        "INSERT INTO tenant_permissions VALUES ($1,$2,$2,'description','group',9)",
        [t, c],
      );
    expect((await auth.findIdentityById(editor))?.permissions).toEqual({
      A: true,
      B: true,
      C: true,
    });
    // ADMIN hệ thống nhận toàn bộ quyền của tenant.
    expect((await auth.findIdentityById(admin))?.permissions).toEqual({
      A: true,
      B: true,
      C: true,
      D: true,
    });
    for (const id of [superadmin, plain])
      expect((await auth.findIdentityById(id))?.permissions).toEqual({});
    await client.query(
      "DELETE FROM tenant_permissions WHERE tenant_id=$1 AND permission_code='D'",
      [t],
    );
  });
  it('assigns/unassigns atomically, preserves all statuses and handles no-op/count/cache failures', async () => {
    const role = (await create()).body.data.id;
    const users = [];
    for (const status of ['ACTIVE', 'INACTIVE', 'DELETED']) {
      const id = randomUUID();
      users.push(id);
      await client.query(
        "INSERT INTO users(id,tenant_id,status,name,email,password_hash) VALUES ($1,$2,$3,'Test',$4,'hash')",
        [id, t, status, `${id}@test.invalid`],
      );
    }
    const bulk = (unassign: boolean, ids = users) =>
      actor(
        api().post(
          `/api/v1/tenant/roles/bulk-${unassign ? 'unassign' : 'assign'}`,
        ),
      ).send({ role_id: role, user_ids: ids });
    expect((await bulk(false, [...users, admin])).status).toBe(404);
    expect(
      (await db.users.findMany({ where: { id: { in: users } } })).every(
        (u) => u.role_id === null,
      ),
    ).toBe(true);
    redis.client.del.mockRejectedValueOnce(new Error('Redis unavailable'));
    expect((await bulk(false)).body.data).toEqual({ assignedCount: 3 });
    expect(redis.client.del).toHaveBeenCalledWith(`auth:identity:${users[2]}`);
    expect((await bulk(false)).body.data.assignedCount).toBe(0);
    for (const status of ['ACTIVE', 'INACTIVE', 'DELETED']) {
      const id = users[['ACTIVE', 'INACTIVE', 'DELETED'].indexOf(status)];
      expect(
        (
          await actor(api().delete('/api/v1/tenant/roles')).send({
            ids: [role],
          })
        ).status,
      ).toBe(409);
      expect((await db.users.findUnique({ where: { id } }))?.status).toBe(
        status,
      );
    }
    const otherRole = (await create()).body.data.id;
    await db.users.update({
      where: { id: users[0] },
      data: { role_id: otherRole },
    });
    expect((await bulk(true)).status).toBe(409);
    expect(
      (await db.users.findUnique({ where: { id: users[1] } }))?.role_id,
    ).toBe(role);
    await db.users.update({ where: { id: users[0] }, data: { role_id: role } });
    expect((await bulk(true)).body.data.unassignedCount).toBe(3);
    expect((await bulk(true)).body.data.unassignedCount).toBe(0);
    expect(
      (
        await actor(api().delete('/api/v1/tenant/roles')).send({
          ids: [role, otherRole],
        })
      ).body.data,
    ).toEqual({ deletedCount: 2 });
    expect(await db.role_permissions.count({ where: { role_id: role } })).toBe(
      0,
    );
  });
  it('uses microsecond keysets even when the anchor is deleted', async () => {
    for (let i = 0; i < 5; i++)
      await client.query(
        "INSERT INTO roles(tenant_id,code,name,created_at) VALUES ($1,$2,'Page', $3::timestamptz)",
        [t, `PAGE_${i}`, `2026-01-01T00:00:00.00000${Math.floor(i / 2) + 1}Z`],
      );
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const response = await actor(
        api()
          .get('/api/v1/tenant/roles/cursor')
          .query({
            search: 'PAGE_',
            items_per_page: '2',
            ...(cursor ? { cursor } : {}),
          }),
      );
      expect(response.status).toBe(200);
      const data = response.body.data;
      seen.push(...data.items.map((r: { id: string }) => r.id));
      if (!cursor) {
        const invalid = await actor(
          api()
            .get('/api/v1/tenant/roles/cursor')
            .query({ search: 'other', cursor: data.nextCursor }),
        );
        expect(invalid.status).toBe(400);
        await db.roles.delete({ where: { id: data.items.at(-1).id } });
      }
      cursor = data.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });
  it('serializes duplicate create and delete/assign races on committed data', async () => {
    const code = `RACE_${randomUUID().replaceAll('-', '')}`;
    const results = await Promise.all([create(code), create(code)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    const role = results.find((r) => r.status === 201)!.body.data.id;
    await db.users.update({ where: { id: plain }, data: { role_id: null } });
    const [del, assign] = await Promise.all([
      actor(api().delete('/api/v1/tenant/roles')).send({ ids: [role] }),
      actor(api().post('/api/v1/tenant/roles/bulk-assign')).send({
        role_id: role,
        user_ids: [plain],
      }),
    ]);
    expect([
      [200, 404],
      [409, 200],
    ]).toContainEqual([del.status, assign.status]);
    expect(await db.users.count({ where: { id: plain, role_id: role } })).toBe(
      del.status === 200 ? 0 : 1,
    );
    expect(rbac).toBeDefined();
  });

  it('uses changePackage for downgrade/re-upgrade and serializes snapshot edits', async () => {
    const free = randomUUID(),
      pro = randomUUID(),
      registration = randomUUID();
    for (const [id, code] of [
      [free, 'HC_FREE'],
      [pro, 'HC_PRO'],
    ])
      await db.packages.create({
        data: { id, code, name: code, max_users: 1000 },
      });
    for (const [i, code] of ['A', 'B', 'C', 'D'].entries()) {
      await db.system_permissions.create({
        data: {
          code,
          name: code,
          description: 'Test',
          group_code: 'test',
          display_order: i,
        },
      });
      await db.package_permissions.create({
        data: { package_id: pro, permission_code: code },
      });
      if (i < 2)
        await db.package_permissions.create({
          data: { package_id: free, permission_code: code },
        });
    }
    await db.tenant_registrations.create({
      data: {
        id: registration,
        tenant_id: t,
        package_id: pro,
        status: 'ACTIVE',
      },
    });
    const role = (await create()).body.data.id;
    await db.users.update({ where: { id: editor }, data: { role_id: role } });
    const registrations = new TenantRegistrationsRepository(
      db as PrismaService,
    );
    await registrations.changePackage(registration, 'HC_FREE');
    expect((await auth.findIdentityById(editor))?.permissions).toEqual({
      A: true,
      B: true,
    });
    const period = {
      startedAt: new Date('2026-01-01'),
      endedAt: new Date('2027-01-01'),
    };
    await registrations.changePackage(registration, 'HC_PRO', period);
    expect((await auth.findIdentityById(editor))?.permissions).toEqual({
      A: true,
      B: true,
      C: true,
    });
    expect(
      (
        await db.tenant_registrations.findUnique({
          where: { id: registration },
        })
      )?.ended_at,
    ).toEqual(period.endedAt);
    const ctx = await rbac.resolve(admin, false);
    const results = await Promise.allSettled([
      registrations.changePackage(registration, 'HC_FREE'),
      rbac.update(ctx, role, { permissionCodes: ['C'] }),
    ]);
    expect(results[0].status).toBe('fulfilled');
    expect((await auth.findIdentityById(editor))?.permissions).toEqual(
      results[1].status === 'fulfilled' ? {} : { A: true, B: true },
    );
    expect(await db.role_permissions.count({ where: { role_id: role } })).toBe(
      results[1].status === 'fulfilled' ? 1 : 3,
    );
    const target = (await create(undefined, ['A'])).body.data.id;
    const a = await rbac.bulk(ctx, { role_id: role, user_ids: [plain] }, false);
    expect(a.assignedCount).toBeDefined();
    const concurrent = await Promise.allSettled([
      rbac.bulk(ctx, { role_id: target, user_ids: [plain] }, false),
      rbac.bulk(ctx, { role_id: role, user_ids: [plain] }, true),
    ]);
    expect(concurrent[0].status).toBe('fulfilled');
    expect((await db.users.findUnique({ where: { id: plain } }))?.role_id).toBe(
      target,
    );
    await db.users.update({
      where: { id: admin },
      data: { tenant_id: otherTenant },
    });
    await expect(
      rbac.create(ctx, {
        code: 'STALE',
        name: 'Stale',
        permissionCodes: [],
      }),
    ).rejects.toThrow('tenant changed');
    await db.users.update({ where: { id: admin }, data: { tenant_id: t } });
    await registrations.changePackage(registration, 'HC_PRO', period);
  });

  it('keeps snapshot source, checks metadata conflicts, and rolls back failed permission writes', async () => {
    const ctx = await rbac.resolve(admin, false);
    expect(
      (await actor(api().get('/api/v1/tenant/permissions'))).body.data.items.map(
        (p: { code: string }) => p.code,
      ),
    ).toEqual(['A', 'B', 'C', 'D']);
    expect(
      (
        await actor(
          api().get(`/api/v1/tenants/${otherTenant}/permissions`),
          superadmin,
        )
      ).body.data,
    ).toEqual({ items: [], totalPermissions: 0 });
    const first = await rbac.create(ctx, {
      code: 'UNIQUE_TEST',
      name: 'First',
      permissionCodes: [],
    });
    await expect(
      rbac.create(ctx, {
        code: 'UNIQUE_TEST',
        name: 'Duplicate',
        permissionCodes: [],
      }),
    ).rejects.toThrow('already exists');
    const otherCtx = await rbac.resolve(superadmin, true, otherTenant);
    await rbac.create(otherCtx, {
      code: 'UNIQUE_TEST',
      name: 'Other tenant',
      permissionCodes: [],
    });
    const second = await rbac.create(ctx, {
      code: 'SECOND_TEST',
      name: 'Second',
      permissionCodes: ['A'],
    });
    await expect(
      rbac.update(ctx, second.id, {
        code: first.code,
        name: 'Overwritten',
        permissionCodes: [],
      }),
    ).rejects.toThrow('already exists');
    expect((await rbac.findOne(ctx, second.id)).permissionCodes).toEqual(['A']);
    await rbac.update(ctx, second.id, {
      code: second.code,
      description: null,
    });
    await client.query(
      "INSERT INTO tenant_permissions VALUES ($1,'FAIL','Fail','Fail','test',99)",
      [t],
    );
    await client.query(`CREATE FUNCTION fail_permission() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.code='FAIL' THEN RAISE EXCEPTION 'test write failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fail_permission BEFORE INSERT ON role_permissions FOR EACH ROW EXECUTE FUNCTION fail_permission();`);
    await expect(
      rbac.create(ctx, {
        code: 'ROLLBACK_CREATE',
        name: 'Fail',
        permissionCodes: ['FAIL'],
      }),
    ).rejects.toThrow();
    expect(
      await db.roles.count({
        where: { tenant_id: t, code: 'ROLLBACK_CREATE' },
      }),
    ).toBe(0);
    await expect(
      rbac.update(ctx, second.id, {
        name: 'Fail',
        permissionCodes: ['FAIL'],
      }),
    ).rejects.toThrow();
    expect(await rbac.findOne(ctx, second.id)).toMatchObject({
      name: 'Second',
      permissionCodes: ['A'],
    });
    await client.query(
      'DROP TRIGGER fail_permission ON role_permissions; DROP FUNCTION fail_permission()',
    );
    await client.query(
      "DELETE FROM tenant_permissions WHERE permission_code='FAIL'",
    );
    await rbac.update(ctx, second.id, { permissionCodes: [] });
    expect((await rbac.findOne(ctx, second.id)).permissionCodes).toEqual([]);
    await db.users.update({
      where: { id: admin },
      data: { status: 'INACTIVE' },
    });
    await expect(
      rbac.create(ctx, {
        code: 'DISABLED_ACTOR',
        name: 'Disabled',
        permissionCodes: [],
      }),
    ).rejects.toThrow('Session');
    await db.users.update({ where: { id: admin }, data: { status: 'ACTIVE' } });
  });
  it('refreshes session after rename/unassign and preserves deletion batches on database write failure', async () => {
    const created = await create(undefined, ['A']);
    const role = created.body.data.id;
    await actor(api().post('/api/v1/tenant/roles/bulk-assign')).send({
      role_id: role,
      user_ids: [editor],
    });
    const service = new AuthService(auth, redis as unknown as RedisService, { toUrl: (value: string | null) => value } as unknown as AvatarService);
    const session = {
      userId: editor,
      role: 'STALE',
      tenantId: otherTenant,
      permissions: { OLD: true },
      save: (callback: (error?: Error) => void) => callback(),
    } as unknown as import('express-session').Session &
      Partial<import('express-session').SessionData>;
    expect((await service.currentSession({ session })).permissions).toEqual({
      A: true,
    });
    redis.client.del.mockRejectedValueOnce(new Error('cache failure'));
    const rename = await actor(
      api().patch(`/api/v1/tenant/roles/${role}`),
    ).send({ code: 'RENAMED_ROLE', permissionCodes: [] });
    expect(rename.status).toBe(200);
    expect(await service.currentSession({ session })).toMatchObject({
      role: 'RENAMED_ROLE',
      tenantId: t,
      permissions: {},
    });
    expect(redis.client.del).toHaveBeenCalledWith(`auth:identity:${editor}`);
    await actor(api().post('/api/v1/tenant/roles/bulk-unassign')).send({
      role_id: role,
      user_ids: [editor],
    });
    expect(await service.currentSession({ session })).toMatchObject({
      role: null,
      permissions: {},
    });
    const other = (await create(undefined, [])).body.data.id;
    await client.query(
      `CREATE FUNCTION fail_delete_role() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.code='RENAMED_ROLE' THEN RAISE EXCEPTION 'test delete failure'; END IF; RETURN OLD; END $$; CREATE TRIGGER fail_delete_role BEFORE DELETE ON roles FOR EACH ROW EXECUTE FUNCTION fail_delete_role();`,
    );
    const ctx = await rbac.resolve(admin, false);
    await expect(rbac.deleteMany(ctx, [role, other])).rejects.toThrow();
    expect(await db.roles.count({ where: { id: { in: [role, other] } } })).toBe(
      2,
    );
    await client.query(
      'DROP TRIGGER fail_delete_role ON roles; DROP FUNCTION fail_delete_role()',
    );
    expect(await rbac.deleteMany(ctx, [role, other])).toEqual({
      deletedCount: 2,
    });
  });
});
