import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { SessionService } from './modules/auth/services/session.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.setGlobalPrefix('api/v1');
  const configService = app.get(ConfigService);

  if (configService.get<string>('NODE_ENV') === 'development') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Helpcenter API')
      .setDescription('Tài liệu API cho backend Helpcenter.')
      .setVersion('1.0')
      .addCookieAuth('helpcenter.sid')
      .build();
    const swaggerDocument = () =>
      SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, swaggerDocument, {
      useGlobalPrefix: true,
      customSiteTitle: 'Helpcenter API Docs',
      swaggerOptions: { tagsSorter: 'alpha' },
    });
  }

  const sessionService = app.get(SessionService);

  if (configService.get<string>('SESSION_TRUST_PROXY') === 'true') {
    app.set('trust proxy', 1);
  }

  const frontendOrigin = configService.get<string>('FRONTEND_ORIGIN');
  if (frontendOrigin) {
    app.enableCors({ origin: frontendOrigin, credentials: true });
  }
  if (sessionService.sameSite === 'none') {
    if (!frontendOrigin) {
      throw new Error('FRONTEND_ORIGIN is required for cross-site sessions');
    }
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (
        !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
        req.get('origin') !== frontendOrigin
      ) {
        res.status(403).json({
          success: false,
          data: null,
          message: 'Invalid request origin',
        });
        return;
      }
      next();
    });
  }

  app.use(sessionService.middleware);

  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,

      exceptionFactory: (errors) => {
        return new BadRequestException({
          message: 'Validation failed',
          errors: errors.map((error) => ({
            field: error.property,
            messages: Object.values(error.constraints ?? {}),
          })),
        });
      },
    }),
  );

  await app.listen(configService.get<number>('PORT') ?? 3000);
}
await bootstrap();
