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
import { SectionsModule } from '../sections.module.js';

// Needs a migrated database. Everything runs in one transaction that is rolled back.
const url = process.env.CATEGORY_TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('Sections against PostgreSQL', () => {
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
    'section.create',
    'section.read',
    'section.update',
    'section.delete',
    'section.restore',
    'section.move',
    'section.purge',
    'section.trash.read',
  ];
  let actor: string = alice;
  let tenant: string = tenantId;
  const base = '/workspace/sections';
  const http = () => request(app.getHttpServer());
  const as = (userId: string, inTenant: string = tenantId) => {
    actor = userId;
    tenant = inTenant;
  };
  let position = 0;
  const category = async (name: string, inTenant: string = tenantId) =>
    (
      await tx.categories.create({
        data: {
          tenant_id: inTenant,
          name,
          name_search: name.toLowerCase(),
          slug: `${name.toLowerCase()}-${randomUUID()}`,
          position: ++position,
          created_by: alice,
          updated_by: alice,
        },
      })
    ).id;
  const create = (categoryId: string, name: string, slug: string) =>
    http().post(base).send({ categoryId, name, slug });
  const made = async (categoryId: string, name: string, slug: string) =>
    (await create(categoryId, name, slug).expect(201)).body.data;
  const list = async (query = '') =>
    (await http().get(`${base}${query}`).expect(200)).body.data;
  const names = async (query = '') =>
    (await list(query)).items.map((item: { name: string }) => item.name);
  const bulk = (method: 'delete' | 'post', path: string, ids: string[]) =>
    http()[method](`${base}/${path}`).send({ selectedIds: ids });
  const move = (id: string, categoryId: string) =>
    http().post(`${base}/${id}/move`).send({ categoryId });
  const codeOf = (response: { body: { code: string } }) => response.body.code;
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
          slug: `section-test-${id}`,
          email: `${id}@section.test`,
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
          email: `${id}@section.test`,
          password_hash: 'unused',
        },
      });

    const module = await Test.createTestingModule({
      imports: [SectionsModule],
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
          sections: tx.sections,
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

  it('keeps names and slugs unique inside one category', async () => {
    as(alice);
    const guide = await category('Hướng dẫn');
    const faq = await category('Hỏi đáp');

    const a = await made(guide, 'Bắt đầu nhanh', 'Bắt đầu nhanh');
    expect(a).toMatchObject({
      slug: 'bat-dau-nhanh',
      status: 'PRIVATE',
      category: { id: guide, name: 'Hướng dẫn', status: 'PRIVATE' },
      createdBy: { id: alice, name: 'Alice' },
      updatedBy: { id: alice },
      deletedBy: null,
    });

    // Name ignores case but not accents; slug is unique too.
    expect(codeOf(await create(guide, 'BẮT ĐẦU NHANH', 'x').expect(409))).toBe(
      'SECTION_NAME_ALREADY_EXISTS',
    );
    expect(codeOf(await create(guide, 'x', 'bat-dau-nhanh').expect(409))).toBe(
      'SECTION_SLUG_ALREADY_EXISTS',
    );
    await create(guide, 'Bat dau nhanh', 'x').expect(201);

    // Another category may reuse both.
    await made(faq, 'Bắt đầu nhanh', 'bat-dau-nhanh');

    // Updating checks the section's own category, and not against itself.
    const b = await made(guide, 'Cài đặt', 'cai-dat');
    expect(
      codeOf(
        await http()
          .patch(`${base}/${b.id}`)
          .send({ name: 'bắt đầu nhanh' })
          .expect(409),
      ),
    ).toBe('SECTION_NAME_ALREADY_EXISTS');
    await http()
      .patch(`${base}/${b.id}`)
      .send({ name: 'CÀI ĐẶT', description: 'Mô tả' })
      .expect(200);

    // A deleted section frees its name and slug.
    await bulk('delete', 'bulk', [b.id]).expect(200);
    await made(guide, 'Cài đặt', 'cai-dat');
  }, 120_000);

  it('records the actor and hides sections from other tenants', async () => {
    as(alice);
    const guide = await category('Ghi nhận');
    const a = await made(guide, 'Một', 'mot');

    as(bob);
    await tick();
    const updated = await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'PUBLIC' })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      status: 'PUBLIC',
      createdBy: { id: alice },
      updatedBy: { id: bob, name: 'Bob' },
    });
    await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'DELETED' })
      .expect(400);
    await http()
      .patch(`${base}/${a.id}`)
      .send({ categoryId: guide })
      .expect(400);
    await http().get(`${base}/${a.id}`).expect(200);

    as(carol, otherTenantId);
    const foreign = await category('Khác', otherTenantId);
    expect(await names(`?categoryId=${guide}`)).toEqual([]);
    await http().get(`${base}/${a.id}`).expect(404);
    await http().patch(`${base}/${a.id}`).send({ name: 'z' }).expect(404);
    await move(a.id, foreign).expect(404);
    await http().delete(`${base}/${a.id}/purge`).expect(404);
    expect(codeOf(await create(guide, 'z', 'z').expect(404))).toBe(
      'SECTION_CATEGORY_NOT_FOUND',
    );
    await bulk('delete', 'bulk', [a.id]).expect(200, {
      success: true,
      data: { count: 0 },
      message: 'Sections deleted successfully',
    });
    as(alice);
    await http().get(`${base}/${a.id}`).expect(200);
  }, 120_000);

  it('lists, filters and searches', async () => {
    as(alice);
    const one = await category('Lọc một');
    const two = await category('Lọc hai');
    const a = await made(one, 'Hướng dẫn sử dụng', 'huong-dan-su-dung');
    await tick();
    const b = await made(one, 'Bàn làm việc', 'ban-lam-viec');
    await tick();
    const c = await made(two, 'Câu hỏi', 'cau-hoi');
    await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'PUBLIC' })
      .expect(200);

    expect(await names(`?categoryId=${one}`)).toEqual([a.name, b.name]);
    expect(await names(`?categoryId=${two}`)).toEqual([c.name]);
    expect(await names(`?categoryId=${one}&status=PUBLIC`)).toEqual([a.name]);
    expect(await names(`?categoryId=${one}&search=huong%20dan`)).toEqual([
      a.name,
    ]);
    expect(await names(`?categoryId=${one}&search=%25`)).toEqual([]);
    const page = await list(`?categoryId=${one}&items_per_page=1&page=2`);
    expect(page.items.map((item: { id: string }) => item.id)).toEqual([b.id]);
    expect(page.pagination).toMatchObject({
      total: 2,
      totalPages: 2,
      hasPrevious: true,
      hasNext: false,
    });
    await http().get(`${base}?status=DELETED`).expect(400);
  }, 120_000);

  it('runs trash, restore and purge', async () => {
    as(alice);
    const guide = await category('Thùng rác');
    const other = await category('Thùng rác hai');
    const a = await made(guide, 'Alpha', 'alpha');
    const b = await made(guide, 'Beta', 'beta');
    const c = await made(other, 'Alpha', 'alpha');
    await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'PUBLIC' })
      .expect(200);

    as(bob);
    await tick();
    const removed = await bulk('delete', 'bulk', [a.id, b.id, c.id]).expect(
      200,
    );
    expect(removed.body.data).toEqual({ count: 3 });
    expect(
      (await bulk('delete', 'bulk', [a.id]).expect(200)).body.data,
    ).toEqual({ count: 0 });
    expect(await names(`?categoryId=${guide}`)).toEqual([]);
    const trash = (await list(`/trash?categoryId=${guide}`)).items;
    expect(trash).toHaveLength(2);
    expect(trash[0]).toMatchObject({
      status: 'DELETED',
      deletedBy: { id: bob, name: 'Bob' },
      updatedBy: { id: bob },
      category: { id: guide, status: 'PRIVATE' },
    });
    await http().get(`${base}/${a.id}`).expect(404);
    await http().patch(`${base}/${a.id}`).send({ name: 'z' }).expect(409);
    await move(a.id, other).expect(409);

    // Freed names are reusable, which then blocks the restore.
    const replacement = await made(guide, 'Alpha', 'alpha');
    expect(
      codeOf(await bulk('post', 'bulk-restore', [a.id, b.id]).expect(409)),
    ).toBe('SECTION_NAME_ALREADY_EXISTS');
    expect((await list(`/trash?categoryId=${guide}`)).pagination.total).toBe(2);

    // Same name in different categories restores together; in one category it does not.
    await bulk('delete', 'bulk', [replacement.id]).expect(200);
    expect(
      codeOf(
        await bulk('post', 'bulk-restore', [a.id, replacement.id]).expect(409),
      ),
    ).toBe('SECTION_NAME_ALREADY_EXISTS');

    // A deleted parent category blocks the whole batch.
    await tx.categories.update({
      where: { id: other },
      data: { status: 'DELETED' },
    });
    expect(
      codeOf(await bulk('post', 'bulk-restore', [a.id, c.id]).expect(409)),
    ).toBe('SECTION_CATEGORY_DELETED');
    expect(
      (await list(`/trash?categoryId=${other}`)).items[0].category.status,
    ).toBe('DELETED');
    await tx.categories.update({
      where: { id: other },
      data: { status: 'PRIVATE' },
    });

    as(alice);
    await tick();
    const restored = await bulk('post', 'bulk-restore', [a.id, b.id, c.id]);
    expect(restored.body.data).toEqual({ count: 3 });
    const live = (await list(`?categoryId=${guide}`)).items;
    // One restore shares one updated_at, so the order inside the batch is by id.
    expect(
      live
        .map((item: { id: string }) => item.id)
        .sort((x: string, y: string) => x.localeCompare(y)),
    ).toEqual([a.id, b.id].sort((x, y) => x.localeCompare(y)));
    expect(live.find((item: { id: string }) => item.id === a.id)).toMatchObject(
      { status: 'PRIVATE', deletedBy: null, updatedBy: { id: alice } },
    );

    // Purge only removes what is in the trash.
    await bulk('delete', 'bulk', [b.id, replacement.id]).expect(200);
    await http().delete(`${base}/${a.id}/purge`).expect(404);
    await http().delete(`${base}/${b.id}/purge`).expect(200);
    const purged = await bulk('delete', 'bulk-purge', [
      replacement.id,
      a.id,
      b.id,
    ]);
    expect(purged.body.data).toEqual({ count: 1 });
    expect((await list(`/trash?categoryId=${guide}`)).items).toEqual([]);
    expect(await names(`?categoryId=${guide}`)).toEqual(['Alpha']);
  }, 120_000);

  it('moves a section after checking the destination', async () => {
    as(alice);
    const from = await category('Nguồn');
    const to = await category('Đích');
    const a = await made(from, 'Chuyển', 'chuyen');
    await http()
      .patch(`${base}/${a.id}`)
      .send({ status: 'PUBLIC' })
      .expect(200);
    const nameClash = await made(to, 'Chuyển', 'khac');
    await made(to, 'Khác', 'chuyen');

    expect(codeOf(await move(a.id, to).expect(409))).toBe(
      'SECTION_NAME_ALREADY_EXISTS',
    );
    await http()
      .patch(`${base}/${nameClash.id}`)
      .send({ name: 'Khác hai' })
      .expect(200);
    expect(codeOf(await move(a.id, to).expect(409))).toBe(
      'SECTION_SLUG_ALREADY_EXISTS',
    );
    expect((await list(`?categoryId=${from}`)).items[0].id).toBe(a.id);

    // Same category and unknown destinations.
    expect(codeOf(await move(a.id, from).expect(400))).toBe(
      'SECTION_SAME_CATEGORY',
    );
    expect(codeOf(await move(a.id, randomUUID()).expect(404))).toBe(
      'SECTION_CATEGORY_NOT_FOUND',
    );

    const free = await category('Đích trống');
    as(bob);
    await tick();
    const moved = await move(a.id, free).expect(200);
    expect(moved.body.data).toMatchObject({
      status: 'PUBLIC',
      category: { id: free },
      createdBy: { id: alice },
      updatedBy: { id: bob },
    });
    expect((await list(`?categoryId=${free}`)).items[0].id).toBe(a.id);

    // A deleted destination refuses both moves and new sections.
    const gone = await category('Đã xóa');
    await tx.categories.update({
      where: { id: gone },
      data: { status: 'DELETED' },
    });
    expect(codeOf(await move(a.id, gone).expect(409))).toBe(
      'SECTION_CATEGORY_DELETED',
    );
    expect(codeOf(await create(gone, 'Mới', 'moi').expect(409))).toBe(
      'SECTION_CATEGORY_DELETED',
    );
  }, 120_000);
});
