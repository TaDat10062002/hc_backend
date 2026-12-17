import { Test } from '@nestjs/testing';
import { SwaggerModule } from '@nestjs/swagger';
import { AuthController } from '../auth.controller.js';
import { AuthService } from '../auth.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';
import { SessionService } from '../services/session.service.js';

describe('Auth Swagger bodies', () => {
  it('documents required and optional fields for every auth request body', async () => {
    const module = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: {} },
        { provide: PasswordResetService, useValue: {} },
        { provide: SessionService, useValue: {} },
      ],
    }).compile();
    const app = module.createNestApplication();
    await app.init();
    try {
      const document = SwaggerModule.createDocument(app, {
        openapi: '3.0.0',
        info: { title: 'Auth', version: '1' },
      });
      const expected = [
        ['login', ['email', 'password']],
        ['forgot-password', ['email']],
        ['reset-password', ['token', 'newPassword']],
        ['update-password', ['currentPassword', 'newPassword']],
      ] as const;
      for (const [path, required] of expected) {
        const operation = document.paths[`/auth/${path}`];
        const method = path.startsWith('update-') ? 'patch' : 'post';
        const schema =
          operation?.[method]?.requestBody?.content?.['application/json']
            ?.schema;
        expect(schema?.$ref).toBeDefined();
        const name = schema?.$ref
          ?.split('/')
          .pop() as keyof typeof document.components.schemas;
        const body = document.components.schemas[name];
        expect(body?.required ?? []).toEqual(required);
        expect(Object.keys(body?.properties ?? {})).not.toHaveLength(0);
        for (const property of Object.values(body?.properties ?? {})) {
          expect(property.description).toBeTruthy();
        }
      }
      const profile =
        document.paths['/auth/update-profile']?.patch?.requestBody?.content?.[
          'multipart/form-data'
        ]?.schema;
      expect(Object.keys(profile?.properties ?? {}).sort()).toEqual([
        'avatar',
        'name',
        'remove_avatar',
      ]);
      expect(profile?.properties?.avatar?.format).toBe('binary');
      expect(document.paths['/auth/avatar']).toBeUndefined();
    } finally {
      await app.close();
    }
  });
});
