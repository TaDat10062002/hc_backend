import {
  BadRequestException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import {
  authorizationProviders,
  testIdentity,
} from '../../../auth/test/authorization-test.providers.js';
import { CategoriesModule } from '../categories.module.js';
import { CategoriesRepository } from '../categories.repository.js';

const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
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
const row = {
  id,
  name: 'Hướng dẫn',
  slug: 'huong-dan',
  description: null,
  icon: null,
  status: 'PRIVATE',
  position: 1,
  created_at: new Date(),
  updated_at: new Date(),
  creator: { id: 'user-1', name: 'A' },
  updater: { id: 'user-1', name: 'A' },
  deleter: null,
};

describe('Categories HTTP', () => {
  let app: INestApplication;
  const repository = {
    transaction: vi.fn((work: (tx: object) => unknown) => work({})),
    lockTenant: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    isNameTaken: vi.fn(),
    isSlugTaken: vi.fn(),
    nextPosition: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findDeleted: vi.fn(),
    findRestoreConflicts: vi.fn(),
    restore: vi.fn(),
    purge: vi.fn(),
    findPositions: vi.fn(),
    setPositions: vi.fn(),
  };
  const resolveIdentity = vi.fn();
  const http = () => request(app.getHttpServer());
  const base = '/workspace/categories';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [CategoriesModule],
      providers: authorizationProviders(resolveIdentity),
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CategoriesRepository)
      .useValue(repository)
      .compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.session = { userId: 'user-1' } as Request['session'];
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
  });
  afterAll(async () => app.close());

  beforeEach(() => {
    vi.clearAllMocks();
    resolveIdentity.mockResolvedValue(testIdentity('EDITOR', 't', codes));
    repository.findById.mockResolvedValue(row);
    repository.list.mockResolvedValue([[row], 1]);
    repository.isNameTaken.mockResolvedValue(false);
    repository.isSlugTaken.mockResolvedValue(false);
    repository.nextPosition.mockResolvedValue(4);
    repository.create.mockResolvedValue(row);
    repository.update.mockResolvedValue(row);
    repository.softDelete.mockResolvedValue({ count: 2 });
    repository.findDeleted.mockResolvedValue([{ id }]);
    repository.findRestoreConflicts.mockResolvedValue({
      name: false,
      slug: false,
    });
    repository.restore.mockResolvedValue(1);
    repository.purge.mockResolvedValue({ count: 1 });
  });

  it('creates a PRIVATE category with cleaned values and the actor', async () => {
    await http()
      .post(base)
      .send({
        name: '  Thông tin   tổng quan ',
        slug: '  Thông tin  tổng quan!! ',
        icon: 'book-open',
      })
      .expect(201);
    expect(repository.create).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        tenant_id: 't',
        name: 'Thông tin tổng quan',
        name_search: 'thong tin tong quan',
        slug: 'thong-tin-tong-quan',
        icon: 'book-open',
        status: 'PRIVATE',
        position: 4,
        created_by: 'user-1',
        updated_by: 'user-1',
      }),
    );
  });

  it.each([
    { name: 'A', slug: '!!!' },
    { name: '   ', slug: 'a' },
    { name: 'A', slug: 'a', status: 'PUBLIC' },
    { name: 'A', slug: 'a', created_by: id },
    { name: 'A', slug: 'a', icon: '<svg>' },
    { name: 'a'.repeat(151), slug: 'a' },
    { name: 'A' },
  ])('rejects creating %o', async (body) => {
    await http().post(base).send(body).expect(400);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it.each([
    ['isNameTaken', 'CATEGORY_NAME_ALREADY_EXISTS'],
    ['isSlugTaken', 'CATEGORY_SLUG_ALREADY_EXISTS'],
  ] as const)('reports %s as a conflict', async (check, code) => {
    repository[check].mockResolvedValue(true);
    const response = await http()
      .post(base)
      .send({ name: 'A', slug: 'a' })
      .expect(409);
    expect(response.body.code).toBe(code);
  });

  it.each([
    { status: 'DELETED' },
    { name: null },
    { slug: null },
    { updated_by: id },
  ])('rejects updating with %o', async (body) => {
    await http().patch(`${base}/${id}`).send(body).expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('refuses to update a deleted category and hides it from detail', async () => {
    repository.findById.mockResolvedValue({ ...row, status: 'DELETED' });
    await http().patch(`${base}/${id}`).send({ name: 'B' }).expect(409);
    await http().get(`${base}/${id}`).expect(404);
  });

  it('answers 404 for a category outside the tenant', async () => {
    repository.findById.mockResolvedValue(null);
    await http().patch(`${base}/${id}`).send({ name: 'B' }).expect(404);
    await http().get(`${base}/${id}`).expect(404);
    expect(repository.findById).toHaveBeenLastCalledWith('t', id);
  });

  it('paginates, filters by status and folds the search text', async () => {
    const response = await http()
      .get(
        `${base}?page=2&items_per_page=5&status=PUBLIC&search=${encodeURIComponent('Hướng')}`,
      )
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith('t', 2, 5, 'PUBLIC', 'huong');
    expect(response.body.pagination).toEqual({
      page: 2,
      limit: 5,
      total: 1,
      totalPages: 1,
      hasPrevious: true,
      hasNext: false,
    });
    await http().get(`${base}/trash`).expect(200);
    expect(repository.list).toHaveBeenLastCalledWith(
      't',
      1,
      10,
      'DELETED',
      undefined,
    );
  });

  it.each([
    '?status=DELETED',
    '?items_per_page=101',
    '?page=0',
    '?sort=position',
    '/trash?status=PUBLIC',
  ])('rejects the query %s', async (query) => {
    await http().get(`${base}${query}`).expect(400);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('keeps the trash behind its own permission', async () => {
    resolveIdentity.mockResolvedValue(
      testIdentity('ADMIN', 't', ['category.read']),
    );
    await http().get(`${base}/trash`).expect(403);
  });

  it.each([
    ['delete', 'bulk'],
    ['post', 'bulk-restore'],
    ['delete', 'bulk-purge'],
  ] as const)('%s /%s limits selectedIds', async (method, path) => {
    const tooMany = Array.from(
      { length: 101 },
      (_, index) =>
        `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`,
    );
    for (const selectedIds of [[], tooMany, [id, id], ['x']])
      await http()[method](`${base}/${path}`).send({ selectedIds }).expect(400);
    await http()
      [method](`${base}/${path}`)
      .send({ selectedIds: [id] })
      .expect(200);
  });

  it('records who moved categories to the trash', async () => {
    const response = await http()
      .delete(`${base}/bulk`)
      .send({ selectedIds: [id, other] })
      .expect(200);
    expect(response.body).toEqual({ count: 2 });
    expect(repository.softDelete).toHaveBeenCalledWith(
      't',
      [id, other],
      'user-1',
      expect.any(Date),
    );
  });

  it.each([
    [{ name: true, slug: false }, 'CATEGORY_NAME_ALREADY_EXISTS'],
    [{ name: false, slug: true }, 'CATEGORY_SLUG_ALREADY_EXISTS'],
  ])('restores nothing on a duplicate %o', async (conflicts, code) => {
    repository.findRestoreConflicts.mockResolvedValue(conflicts);
    const response = await http()
      .post(`${base}/bulk-restore`)
      .send({ selectedIds: [id] })
      .expect(409);
    expect(response.body.code).toBe(code);
    expect(repository.restore).not.toHaveBeenCalled();
  });

  it('gives the existing slots to categories in the requested order', async () => {
    repository.findPositions.mockResolvedValue([
      { id, position: 7 },
      { id: other, position: 2 },
    ]);
    repository.setPositions.mockResolvedValue(2);
    await http()
      .patch(`${base}/reorder`)
      .send({ orderedIds: [id, other] })
      .expect(200);
    expect(repository.setPositions).toHaveBeenCalledWith(
      {},
      't',
      [
        { id, position: 2 },
        { id: other, position: 7 },
      ],
      'user-1',
      expect.any(Date),
    );
  });

  it('reorders nothing when an ID is unknown', async () => {
    repository.findPositions.mockResolvedValue([{ id, position: 1 }]);
    await http()
      .patch(`${base}/reorder`)
      .send({ orderedIds: [id, other] })
      .expect(404);
    expect(repository.setPositions).not.toHaveBeenCalled();
  });
});
