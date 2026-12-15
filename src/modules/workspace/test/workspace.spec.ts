import { type INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import {
  authorizationProviders,
  testIdentity,
} from '../../auth/test/authorization-test.providers.js';
import { WorkspaceModule } from '../workspace.module.js';

type Method = 'get' | 'post' | 'patch' | 'delete';
const id = '11111111-1111-4111-8111-111111111111';

const endpoints: [Method, string, string, string[]][] = [
  ['post', '/workspace/articles', 'article.create', ['article.create']],
  [
    'get',
    '/workspace/articles',
    'article.read',
    ['article.read.own', 'article.read.all'],
  ],
  [
    'get',
    '/workspace/articles/:id',
    'article.read',
    ['article.read.own', 'article.read.all'],
  ],
  [
    'patch',
    '/workspace/articles/:id',
    'article.update',
    ['article.update.own', 'article.update.all'],
  ],
  [
    'delete',
    '/workspace/articles/:id',
    'article.delete',
    ['article.delete.own', 'article.delete.all'],
  ],
  [
    'post',
    '/workspace/articles/:id/restore',
    'article.restore',
    ['article.restore.own', 'article.restore.all'],
  ],
  [
    'post',
    '/workspace/articles/:id/publish',
    'article.publish',
    ['article.publish'],
  ],
  [
    'get',
    '/workspace/articles/:id/preview',
    'article.preview',
    ['article.preview.own', 'article.preview.all'],
  ],
  ['post', '/workspace/categories', 'category.create', ['category.create']],
  ['get', '/workspace/categories', 'category.read', ['category.read']],
  ['get', '/workspace/categories/:id', 'category.read', ['category.read']],
  [
    'patch',
    '/workspace/categories/:id',
    'category.update',
    ['category.update'],
  ],
  [
    'delete',
    '/workspace/categories/:id',
    'category.delete',
    ['category.delete'],
  ],
  [
    'post',
    '/workspace/categories/:id/restore',
    'category.restore',
    ['category.restore'],
  ],
  ['post', '/workspace/sections', 'section.create', ['section.create']],
  ['get', '/workspace/sections', 'section.read', ['section.read']],
  ['get', '/workspace/sections/:id', 'section.read', ['section.read']],
  ['patch', '/workspace/sections/:id', 'section.update', ['section.update']],
  ['delete', '/workspace/sections/:id', 'section.delete', ['section.delete']],
  [
    'post',
    '/workspace/sections/:id/restore',
    'section.restore',
    ['section.restore'],
  ],
  [
    'get',
    '/workspace/categories/trash',
    'category.trash',
    ['category.trash.read'],
  ],
  [
    'delete',
    '/workspace/categories/trash',
    'category.purge',
    ['category.purge'],
  ],
  [
    'patch',
    '/workspace/categories/reorder',
    'category.reorder',
    ['category.reorder'],
  ],
  [
    'delete',
    '/workspace/categories/:id/purge',
    'category.purge',
    ['category.purge'],
  ],
  ['get', '/workspace/sections/trash', 'section.trash', ['section.trash.read']],
  ['delete', '/workspace/sections/trash', 'section.purge', ['section.purge']],
  [
    'patch',
    '/workspace/sections/reorder',
    'section.reorder',
    ['section.reorder'],
  ],
  [
    'delete',
    '/workspace/sections/:id/purge',
    'section.purge',
    ['section.purge'],
  ],
  ['post', '/workspace/sections/:id/move', 'section.move', ['section.move']],
  [
    'get',
    '/workspace/articles/trash',
    'article.trash',
    ['article.trash.read.own', 'article.trash.read.all'],
  ],
  [
    'delete',
    '/workspace/articles/trash',
    'article.purge',
    ['article.purge.all'],
  ],
  [
    'patch',
    '/workspace/articles/reorder',
    'article.reorder',
    ['article.reorder'],
  ],
  [
    'delete',
    '/workspace/articles/:id/purge',
    'article.purge',
    ['article.purge.own', 'article.purge.all'],
  ],
  [
    'post',
    '/workspace/articles/:id/move',
    'article.move',
    ['article.move.own', 'article.move.all'],
  ],
  [
    'get',
    '/workspace/articles/:id/revisions',
    'article.revision.read',
    ['article.revision.read.own', 'article.revision.read.all'],
  ],
  [
    'post',
    '/workspace/articles/:id/revisions/:revisionId/restore',
    'article.revision.restore',
    ['article.revision.restore.own', 'article.revision.restore.all'],
  ],
  [
    'patch',
    '/workspace/articles/:id/owner',
    'article.change_owner',
    ['article.change_owner'],
  ],
  ['post', '/workspace/media', 'media.upload', ['media.upload']],
  ['get', '/workspace/media', 'media.read', ['media.read']],
  ['patch', '/workspace/media/:id', 'media.update', ['media.update']],
  [
    'delete',
    '/workspace/media/:id',
    'media.delete',
    ['media.delete.own', 'media.delete.all'],
  ],
  [
    'get',
    '/workspace/reviews/queue',
    'review.queue.read',
    ['review.queue.read'],
  ],
  [
    'post',
    '/workspace/reviews/articles/:id/submit',
    'review.submit',
    ['review.submit.own', 'review.submit.all'],
  ],
  [
    'post',
    '/workspace/reviews/:id/decision',
    'review.decide',
    ['review.decide'],
  ],
  [
    'get',
    '/workspace/chatbot/settings',
    'chatbot.settings.view',
    ['chatbot.settings.view'],
  ],
  [
    'patch',
    '/workspace/chatbot/settings',
    'chatbot.settings.update',
    ['chatbot.settings.update'],
  ],
  [
    'post',
    '/workspace/chatbot/knowledge',
    'chatbot.knowledge.manage',
    ['chatbot.knowledge.manage'],
  ],
  [
    'get',
    '/workspace/chatbot/conversations',
    'chatbot.conversation.read',
    ['chatbot.conversation.read'],
  ],
  [
    'delete',
    '/workspace/chatbot/conversations/:id',
    'chatbot.conversation.delete',
    ['chatbot.conversation.delete'],
  ],
  [
    'get',
    '/workspace/chatbot/analytics',
    'chatbot.analytics.read',
    ['chatbot.analytics.read'],
  ],
  [
    'get',
    '/workspace/tenant-settings',
    'tenant_settings.view',
    ['tenant_settings.view'],
  ],
  [
    'patch',
    '/workspace/tenant-settings',
    'tenant_settings.update',
    ['tenant_settings.update'],
  ],
];
const allCodes = [...new Set(endpoints.flatMap((endpoint) => endpoint[3]))];

describe('Workspace stub endpoints', () => {
  let app: INestApplication;
  const resolveIdentity = vi.fn();
  const call = (method: Method, path: string) =>
    request(app.getHttpServer())[method](
      path.replace(':id', id).replace(':revisionId', id),
    );
  const signedIn = (method: Method, path: string) =>
    call(method, path).set('x-session', '1');

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [WorkspaceModule],
      providers: authorizationProviders(resolveIdentity),
    }).compile();
    app = module.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      if (req.get('x-session'))
        req.session = { userId: 'user-1' } as Request['session'];
      next();
    });
    await app.init();
  });
  afterAll(async () => app.close());

  it.each(endpoints)(
    '%s %s requires its permission',
    async (method, path, action, codes) => {
      await call(method, path).expect(401);

      for (const code of codes) {
        resolveIdentity.mockResolvedValue(testIdentity('EDITOR', 't', [code]));
        const response = await signedIn(method, path).expect(200);
        expect(response.body).toEqual({
          action,
          requiredPermissions: codes,
          stub: true,
        });
      }

      const others = allCodes.filter((code) => !codes.includes(code));
      for (const identity of [
        testIdentity('EDITOR', 't', others),
        testIdentity('ADMIN', 't', others),
        testIdentity('SUPERADMIN'),
        testIdentity('SUPERADMIN', null, allCodes),
      ]) {
        resolveIdentity.mockResolvedValue(identity);
        const response = await signedIn(method, path).expect(403);
        expect(response.body.code).toBe('AUTHZ_PERMISSION_DENIED');
      }
    },
  );

  it('documents every stub with its tag and guard responses', () => {
    const { paths } = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const operations = Object.values(paths).flatMap((item) =>
      Object.values(item),
    );
    expect(operations).toHaveLength(endpoints.length);
    const labels: Record<string, string> = {
      articles: 'Articles',
      categories: 'Categories',
      sections: 'Sections',
      media: 'Media',
      reviews: 'Reviews',
      chatbot: 'Chatbot',
      'tenant-settings': 'Tenant settings',
    };
    for (const [path, item] of Object.entries(paths))
      for (const operation of Object.values(item))
        expect(operation).toMatchObject({
          tags: [`Workspace (stub) - ${labels[path.split('/')[2]]}`],
        });
    for (const operation of operations) {
      expect(
        Object.keys((operation as { responses: object }).responses),
      ).toEqual(expect.arrayContaining(['401', '403', '503']));
    }
  });
});
