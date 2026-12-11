# Design

## Context

The backend already has Prisma ORM 7 CLI/client, PostgreSQL adapter dependencies, `prisma.config.ts`, and introspected `tenants` and `users` models. The NestJS app has no database provider yet. Its build includes `src` only (`rootDir: ./src`), while Prisma Client currently generates into the repository-level `generated/prisma` directory. See proposal.md for the motivation and scope.

## Goals / Non-Goals

**Goals:**
- Make one shared Prisma Client injectable by NestJS feature services.
- Connect using the configured PostgreSQL `DATABASE_URL` and close the connection during graceful shutdown.
- Keep generated client code inside the NestJS build root.

**Non-Goals:**
- Add feature-specific controllers, CRUD operations, or business rules.
- Add or change database models or apply migrations to a database.
- Create a Prisma Client per request or per feature service.

## Decisions

- **Provide one shared client through a NestJS module.** A `PrismaService` owns the Prisma Client and PostgreSQL adapter; a `PrismaModule` provides and exports that service, and the root application module imports it. Feature modules can then inject the same provider.
- **Follow the NestJS lifecycle.** Connect during module initialization and disconnect during application shutdown. This makes an unavailable or misconfigured database visible when the application starts instead of when the first request happens.
- **Use NestJS configuration at runtime.** Register `ConfigModule.forRoot({ isGlobal: true })` in the root module and inject `ConfigService` into the Prisma provider and bootstrap. This keeps application configuration within Nest's module system.
- **Load Prisma CLI environment separately.** The pull and development-migration npm scripts use Node's built-in `--env-file` option to read local `.env`; deployment migration commands read `DATABASE_URL` from the deployment process environment. `prisma.config.ts` reads `process.env` and permits an empty URL for commands such as client generation that do not connect to a database.
- **Generate client code under `src/generated/prisma`.** This places generated imports inside the existing TypeScript `rootDir` and Nest `sourceRoot`. Exclude generated code from Git and linting while retaining it in the TypeScript build.
- **Use the already introspected models without adding example routes.** The generated client exposes those models to future feature services. The change establishes the access layer only; it does not choose a particular query or alter business behavior.

## Risks / Trade-offs

- [The app will require a reachable PostgreSQL database at startup] → Document the runtime `DATABASE_URL` requirement and test provider behavior without a live database where possible.
- [Generated sources can create noisy lint results or accidental commits] → Exclude the generated directory from linting and Git while including it in compilation.
- [Introspection did not represent the database's check constraints or row-level security] → Keep those database-owned constraints in mind when creating future migrations; this runtime provider does not change them.

## Migration Plan

1. Change the Prisma generator output to `src/generated/prisma` and update ignore/lint handling.
2. Add the shared Prisma service/module with PostgreSQL adapter and lifecycle hooks; load environment configuration before Nest bootstrap and register the module in the root application module.
3. Document provider injection and runtime environment setup.
4. Verify client generation, Nest build, and focused lifecycle/provider tests without applying database changes.

Rollback consists of removing the NestJS provider/module registration and restoring the previous generated output path. Existing Prisma CLI scripts and database schemas remain usable independently.

## References

- [Prisma ORM 7 with NestJS](https://www.prisma.io/docs/guides/v7/frameworks/nestjs)
- [Prisma ORM 7 PostgreSQL driver adapter](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/database-drivers)
