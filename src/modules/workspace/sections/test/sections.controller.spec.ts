import {
  BadRequestException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Prisma } from '../../../../generated/prisma/client.js';
import { PrismaService } from '../../../../infrastructure/database/prisma/prisma.service.js';
import {
  authorizationProviders,
  testIdentity,
} from '../../../auth/test/authorization-test.providers.js';
import { SectionErrorCode, sectionError } from '../errors/section-errors.js';
import { SectionsModule } from '../sections.module.js';
import { SectionsRepository } from '../sections.repository.js';

const id = '11111111-1111-4111-8111-111111111111';
const categoryId = '22222222-2222-4222-8222-222222222222';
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
const row = {
  id,
  name: 'Bắt đầu nhanh',
  slug: 'bat-dau-nhanh',
  description: null,
  status: 'PRIVATE',
  created_at: new Date(),
  updated_at: new Date(),
  category: { id: categoryId, name: 'Tổng quan', status: 'PUBLIC' },
  creator: { id: 'user-1', name: 'A' },
  updater: { id: 'user-1', name: 'A' },
  deleter: null,
};

describe('Sections HTTP', () => {
  let app: INestApplication;
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    move: vi.fn(),
    softDelete: vi.fn(),
    restore: vi.fn(),
    purgeMany: vi.fn(),
    purge: vi.fn(),
  };
  const resolveIdentity = vi.fn();
  const http = () => request(app.getHttpServer());
  const base = '/workspace/sections';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [SectionsModule],
      providers: authorizationProviders(resolveIdentity),
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(SectionsRepository)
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
    repository.create.mockResolvedValue(row);
    repository.update.mockResolvedValue(row);
    repository.move.mockResolvedValue(row);
    repository.softDelete.mockResolvedValue({ count: 2 });
    repository.restore.mockResolvedValue({ count: 1 });
    repository.purgeMany.mockResolvedValue({ count: 1 });
    repository.purge.mockResolvedValue({ count: 1 });
  });

  it('creates a PRIVATE section with cleaned values and the actor', async () => {
    const response = await http()
      .post(base)
      .send({
        categoryId,
        name: '  Bắt đầu   nhanh ',
        slug: '  Bắt đầu  nhanh!! ',
      })
      .expect(201);
    expect(response.body).toMatchObject({
      id,
      category: { id: categoryId, status: 'PUBLIC' },
    });
    expect(repository.create).toHaveBeenCalledWith(
      't',
      expect.objectContaining({
        category_id: categoryId,
        name: 'Bắt đầu nhanh',
        name_search: 'bat dau nhanh',
        slug: 'bat-dau-nhanh',
        status: 'PRIVATE',
        created_by: 'user-1',
        updated_by: 'user-1',
      }),
    );
  });

  it.each([
    { categoryId, name: 'A', slug: '!!!' },
    { categoryId, name: '   ', slug: 'a' },
    { categoryId, name: 'A', slug: 'a', status: 'PUBLIC' },
    { categoryId, name: 'A', slug: 'a', created_by: id },
    { categoryId, name: 'a'.repeat(151), slug: 'a' },
    { categoryId: 'x', name: 'A', slug: 'a' },
    { name: 'A', slug: 'a' },
  ])('rejects creating %o', async (body) => {
    await http().post(base).send(body).expect(400);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it.each([
    { status: 'DELETED' },
    { name: null },
    { slug: null },
    { categoryId },
    { updated_by: id },
  ])('rejects updating with %o', async (body) => {
    await http().patch(`${base}/${id}`).send(body).expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('passes the tenant and actor to the repository', async () => {
    await http().patch(`${base}/${id}`).send({ name: 'B' }).expect(200);
    expect(repository.update).toHaveBeenCalledWith(
      't',
      id,
      expect.objectContaining({ name: 'B', updated_by: 'user-1' }),
    );
    await http().post(`${base}/${id}/move`).send({ categoryId }).expect(200);
    expect(repository.move).toHaveBeenCalledWith(
      't',
      id,
      categoryId,
      'user-1',
      expect.any(Date),
    );
  });

  it.each([{}, { categoryId: 'x' }, { categoryId, status: 'PUBLIC' }])(
    'rejects moving with %o',
    async (body) => {
      await http().post(`${base}/${id}/move`).send(body).expect(400);
      expect(repository.move).not.toHaveBeenCalled();
    },
  );

  it('turns a unique index violation into a conflict', async () => {
    repository.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    const response = await http()
      .post(base)
      .send({ categoryId, name: 'A', slug: 'a' })
      .expect(409);
    expect(response.body.code).toBe('SECTION_NAME_OR_SLUG_ALREADY_EXISTS');
  });

  it('keeps business errors from the repository', async () => {
    repository.move.mockRejectedValue(
      sectionError(
        SectionErrorCode.CATEGORY_DELETED,
        'Category is deleted.',
        409,
      ),
    );
    const response = await http()
      .post(`${base}/${id}/move`)
      .send({ categoryId })
      .expect(409);
    expect(response.body.code).toBe('SECTION_CATEGORY_DELETED');
  });

  it('shows the detail of a live section only', async () => {
    await http().get(`${base}/${id}`).expect(200);
    repository.findById.mockResolvedValue({ ...row, status: 'DELETED' });
    await http().get(`${base}/${id}`).expect(404);
    repository.findById.mockResolvedValue(null);
    await http().get(`${base}/${id}`).expect(404);
    expect(repository.findById).toHaveBeenLastCalledWith('t', id);
    await http().get(`${base}/not-a-uuid`).expect(400);
  });

  it('paginates, filters and folds the search text', async () => {
    const response = await http()
      .get(
        `${base}?page=2&items_per_page=5&status=PUBLIC&categoryId=${categoryId}&search=${encodeURIComponent('Bắt')}`,
      )
      .expect(200);
    expect(repository.list).toHaveBeenCalledWith(
      't',
      2,
      5,
      'PUBLIC',
      'bat',
      categoryId,
    );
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
      undefined,
    );
  });

  it.each([
    '?status=DELETED',
    '?items_per_page=101',
    '?page=0',
    '?categoryId=x',
    '?sort=name',
    '/trash?status=PUBLIC',
  ])('rejects the query %s', async (query) => {
    await http().get(`${base}${query}`).expect(400);
    expect(repository.list).not.toHaveBeenCalled();
  });

  it('keeps the trash behind its own permission', async () => {
    resolveIdentity.mockResolvedValue(
      testIdentity('ADMIN', 't', ['section.read']),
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

  it('records who moved sections to the trash', async () => {
    const response = await http()
      .delete(`${base}/bulk`)
      .send({ selectedIds: [id, categoryId] })
      .expect(200);
    expect(response.body).toEqual({ count: 2 });
    expect(repository.softDelete).toHaveBeenCalledWith(
      't',
      [id, categoryId],
      'user-1',
      expect.any(Date),
    );
  });

  it('purges one section and reports a missing one', async () => {
    await http().delete(`${base}/${id}/purge`).expect(200);
    expect(repository.purge).toHaveBeenCalledWith('t', id);
    repository.purge.mockRejectedValue(
      sectionError(SectionErrorCode.NOT_FOUND, 'Section not found.', 404),
    );
    await http().delete(`${base}/${id}/purge`).expect(404);
  });
});
