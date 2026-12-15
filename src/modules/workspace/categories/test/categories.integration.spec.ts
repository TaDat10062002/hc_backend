import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { HttpExceptionFilter } from '../../../../common/filters/indext.js';
import { SuccessResponseInterceptor } from '../../../../common/response/success-response.interceptor.js';
import {
  PrismaClient,
  type Prisma,
} from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import {
  authorizationProviders,
  testIdentity,
} from '../../../auth/test/authorization-test.providers.js';
import { CategoriesModule } from '../categories.module.js';

// Needs a migrated database. Everything runs in one transaction that is rolled back.
const url = process.env.CATEGORY_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('Categories against PostgreSQL', () => {
  let app: INestApplication;
  let client: PrismaClient;
  let tx: Prisma.TransactionClient;
  let rollback: (reason: Error) => void;
  let finished: Promise<unknown>;
  const tenantId = randomUUID();
  const otherTenantId = randomUUID();
  const alice = randomUUID();
  const bob = randomUUID();
  const carol = randomUUID();
  const codes = [
    'category.create',
    'category.read',
    'category.update',
    'category.delete',
    'category.restore',
    'category.purge',
    'category.reorder',
    'category.trash.read',
  ];
  let actor: string = alice;
  let tenant: string = tenantId;
  const base = '/workspace/categories';
  const http = () => request(app.getHttpServer());
  const as = (userId: string, inTenant: string = tenantId) => {
    actor = userId;
    tenant = inTenant;
  };
  const create = async (name: string, slug: string) =>
    (await http().post(base).send({ name, slug }).expect(201)).body.data;
  const list = async (query = '') =>
    (await http().get(`${base}${query}`).expect(200)).body.data;
  const names = async (query = '') =>
    (await list(query)).items.map((item: { name: string }) => item.name);
  const bulk = (method: 'delete' | 'post', path: string, ids: string[]) =>
    http()[method](`${base}/${path}`).send({ selectedIds: ids });
  // Keeps updated_at values apart.
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  beforeAll(async () => {
    client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    await new Promise<void>((ready, failed) => {
      finished = client
        .$transaction(
          async (transaction) => {
            tx = transaction;
            ready();
            await new Promise((_resolve, reject) => (rollback = reject));
          },
          { timeout: 180_000, maxWait: 20_000 },
        )
        .catch(failed);
    });

    for (const [id, label] of [
      [tenantId, 'one'],
      [otherTenantId, 'two'],
    ])
      await tx.tenants.create({
        data: {
          id,
          name: label,
          slug: `category-test-${id}`,
          email: `${id}@category.test`,
        },
      });
    for (const [id, name, tenant_id] of [
      [alice, 'Alice', tenantId],
      [bob, 'Bob', tenantId],
      [carol, 'Carol', otherTenantId],
    ])
      await tx.users.create({
        data: {
          id,
          name,
          tenant_id,
          email: `${id}@category.test`,
          password_hash: 'unused',
        },
      });

    const module = await Test.createTestingModule({
      imports: [CategoriesModule],
      providers: [
        ...authorizationProviders(async () => ({
          ...testIdentity('EDITOR', tenant, codes),
          id: actor,
        })),
        { provide: APP_FILTER, useClass: HttpExceptionFilter },
        { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
      ],
    })
      .overrideProvider(PrismaService)
      .useFactory({
        factory: () => ({
          categories: tx.categories,
          $transaction: async (work: unknown) => {
            if (typeof work === 'function') return work(tx);
            // One connection, so the queries run one after another.
            const results: unknown[] = [];
            for (const query of work as Promise<unknown>[])
              results.push(await query);
            return results;
          },
        }),
      })
      .compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = { userId: actor } as Request['session'];
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: () => new BadRequestException('Validation failed'),
      }),
    );
    await app.init();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    rollback?.(new Error('rollback'));
    await finished;
    await client?.$disconnect();
  });

  it('runs the whole category lifecycle', async () => {
    as(alice);
    const a = await create('Hướng dẫn sử dụng', 'Hướng dẫn sử dụng');
    await tick();
    const b = await create('Bàn làm việc', 'ban-lam-viec');
    await tick();
    const c = await create('Câu hỏi thường gặp', 'faq');
    expect(a).toMatchObject({
      slug: 'huong-dan-su-dung',
      status: 'PRIVATE',
      position: 1,
      createdBy: { id: alice, name: 'Alice' },
      deletedBy: null,
    });
    expect([b.position, c.position]).toEqual([2, 3]);
    expect(await names()).toEqual([c.name, b.name, a.name]);
    expect(await names('?search=huong%20dan')).toEqual([a.name]);
    expect(await names('?search=%25')).toEqual([]);

    // Names ignore case but not accents; slugs are unique too.
    const taken = async (name: string, slug: string) =>
      (await http().post(base).send({ name, slug }).expect(409)).body.code;
    expect(await taken('HƯỚNG DẪN SỬ DỤNG', 'x')).toBe(
      'CATEGORY_NAME_ALREADY_EXISTS',
    );
    expect(await taken('x', 'faq')).toBe('CATEGORY_SLUG_ALREADY_EXISTS');

    as(bob);
    await tick();
    await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'PUBLIC', name: a.name })
      .expect(200);
    expect((await list()).items[0]).toMatchObject({
      id: a.id,
      status: 'PUBLIC',
      createdBy: { id: alice },
      updatedBy: { id: bob, name: 'Bob' },
    });
    expect(await names('?status=PUBLIC')).toEqual([a.name]);

    // Reorder to C, A, B and see them on top of the list in that order.
    await tick();
    await http()
      .patch(`${base}/reorder`)
      .send({ orderedIds: [c.id, a.id, b.id] })
      .expect(200);
    const reordered = (await list()).items;
    expect(
      reordered.map((item: { id: string; position: number }) => [
        item.id,
        item.position,
      ]),
    ).toEqual([
      [c.id, 1],
      [a.id, 2],
      [b.id, 3],
    ]);
    expect(reordered[1].updatedBy.id).toBe(bob);

    // Another tenant sees nothing and may reuse the name.
    as(carol, otherTenantId);
    expect(await names()).toEqual([]);
    await http().get(`${base}/${a.id}`).expect(404);
    await http().patch(`${base}/${a.id}`).send({ name: 'z' }).expect(404);
    await create(a.name, a.slug);
    await bulk('delete', 'bulk', [a.id]).expect(200, {
      success: true,
      data: { count: 0 },
      message: 'Categories deleted successfully',
    });
    await http()
      .patch(`${base}/reorder`)
      .send({ orderedIds: [a.id] })
      .expect(404);

    // Trash.
    as(bob);
    await tick();
    const removed = await bulk('delete', 'bulk', [a.id, b.id]).expect(200);
    expect(removed.body.data).toEqual({ count: 2 });
    expect(await names()).toEqual([c.name]);
    const trash = (await list('/trash')).items;
    expect(trash).toHaveLength(2);
    expect(trash[0].deletedBy).toEqual({ id: bob, name: 'Bob' });
    await http().get(`${base}/${a.id}`).expect(404);
    await http().patch(`${base}/${a.id}`).send({ name: 'z' }).expect(409);

    // Trashed names and slugs are free again, which then blocks restoring.
    const replacement = await create(a.name, a.slug);
    const blocked = await bulk('post', 'bulk-restore', [a.id, b.id]).expect(
      409,
    );
    expect(blocked.body.code).toBe('CATEGORY_NAME_ALREADY_EXISTS');
    expect((await list('/trash')).pagination.total).toBe(2);

    // Two trashed rows with one name cannot come back together.
    await bulk('delete', 'bulk', [replacement.id]).expect(200);
    await bulk('post', 'bulk-restore', [a.id, replacement.id]).expect(409);

    as(alice);
    await tick();
    const restored = await bulk('post', 'bulk-restore', [a.id, b.id, c.id]);
    expect(restored.body.data).toEqual({ count: 2 });
    const live = (await list()).items;
    expect(live.map((item: { id: string }) => item.id)).toEqual([
      a.id,
      b.id,
      c.id,
    ]);
    expect(live[0]).toMatchObject({
      status: 'PRIVATE',
      deletedBy: null,
      updatedBy: { id: alice },
    });
    expect(live.map((item: { position: number }) => item.position)).toEqual([
      2, 3, 1,
    ]);

    // Purge only removes what is in the trash.
    const purged = await bulk('delete', 'bulk-purge', [replacement.id, c.id]);
    expect(purged.body.data).toEqual({ count: 1 });
    expect((await list('/trash')).items).toEqual([]);
    expect((await list()).pagination.total).toBe(3);
  }, 120_000);
  it('moves the sections of a category along with it', async () => {
    as(alice);
    const target = await create('Có section', 'co-section');
    const bystander = await create('Không liên quan', 'khong-lien-quan');
    const section = (categoryId: string, name: string, status: string) =>
      tx.sections.create({
        data: {
          tenant_id: tenantId,
          category_id: categoryId,
          name,
          name_search: name.toLowerCase(),
          slug: name.toLowerCase(),
          status: status as 'PUBLIC' | 'PRIVATE' | 'DELETED',
          created_by: alice,
          updated_by: alice,
          deleted_by: status === 'DELETED' ? alice : null,
          updated_at: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    const live = await section(target.id, 'live', 'PUBLIC');
    const hidden = await section(target.id, 'hidden', 'PRIVATE');
    const old = await section(target.id, 'old', 'DELETED');
    const other = await section(bystander.id, 'other', 'PUBLIC');
    const state = (id: string) =>
      tx.sections.findUniqueOrThrow({ where: { id } });

    // Soft delete cascades to live sections only.
    as(bob);
    await tick();
    const removed = await bulk('delete', 'bulk', [target.id]).expect(200);
    expect(removed.body.data).toEqual({ count: 1 });
    for (const id of [live.id, hidden.id])
      expect(await state(id)).toMatchObject({
        status: 'DELETED',
        deleted_by: bob,
        updated_by: bob,
      });
    expect(await state(old.id)).toMatchObject({
      status: 'DELETED',
      deleted_by: alice,
      updated_by: alice,
      updated_at: old.updated_at,
    });
    expect(await state(other.id)).toMatchObject({ status: 'PUBLIC' });

    // Restoring the category leaves its sections in the trash.
    await bulk('post', 'bulk-restore', [target.id]).expect(200);
    for (const id of [live.id, hidden.id, old.id])
      expect((await state(id)).status).toBe('DELETED');

    // Purge removes the category together with all its sections.
    await bulk('delete', 'bulk', [target.id]).expect(200);
    const purged = await bulk('delete', 'bulk-purge', [target.id]).expect(200);
    expect(purged.body.data).toEqual({ count: 1 });
    expect(await tx.sections.count({ where: { category_id: target.id } })).toBe(
      0,
    );
    expect(await state(other.id)).toMatchObject({ status: 'PUBLIC' });
  }, 120_000);
});
