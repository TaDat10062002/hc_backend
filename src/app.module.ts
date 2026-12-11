import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './infrastructure/database/prisma/prisma.module.js';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { HttpExceptionFilter } from './common/filters/indext.js';
import { SuccessResponseInterceptor } from './common/response/success-response.interceptor.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SystemPermissionsModule } from './modules/platform/system-permissions/system-permissions.module.js';
import { PackagesModule } from './modules/platform/packages/packages.module.js';
import { TenantsModule } from './modules/platform/tenants/tenants.module.js';
import { TenantRegistrationsModule } from './modules/platform/tenant-registrations/tenant-registrations.module.js';
import { UsersModule } from './modules/platform/users/users.module.js';
import { TenantRbacModule } from './modules/platform/tenant-rbac/tenant-rbac.module.js';
import { WorkspaceModule } from './modules/workspace/workspace.module.js';
import { QueueModule } from './infrastructure/queue/queue.module.js';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    QueueModule,
    AuthModule,
    SystemPermissionsModule,
    PackagesModule,
    TenantsModule,
    TenantRegistrationsModule,
    UsersModule,
    TenantRbacModule,
    WorkspaceModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: SuccessResponseInterceptor },
    AppService,
  ],
})
export class AppModule {}
