# Proposal

## Why

The backend can now introspect and migrate PostgreSQL with Prisma, but NestJS providers cannot yet use Prisma Client to query the database. Extend the setup with an injectable, lifecycle-managed PostgreSQL client so future feature services can access the existing models.

## What Changes

- Add Prisma ORM 7 CLI and client dependencies, with PostgreSQL driver support.
- Add Prisma configuration and a PostgreSQL schema location that reads `DATABASE_URL` from the environment.
- Add npm scripts for schema validation, client generation, database introspection (`db pull`), development migrations, and applying migrations in deployment.
- Add `.env.example` with a safe PostgreSQL connection URL placeholder and document setup and command usage.
- Add a shared Prisma provider and module to NestJS, initialized with the PostgreSQL driver adapter and closed during application shutdown.
- Put generated Prisma Client output under the NestJS source tree so the current build can compile it, and document how feature services can inject the shared provider.
- Do not add feature-specific CRUD endpoints, new database models, or business logic.

## Capabilities

### New Capabilities

- `database-schema-management`: developer workflows for introspecting a PostgreSQL database and managing schema migrations with Prisma.
- `database-access`: shared Prisma Client access for NestJS feature services.

### Modified Capabilities

None.

## Impact

- Backend package dependencies and npm scripts.
- Prisma configuration/schema, migration directory, generated client, and NestJS database provider/module.
- NestJS application bootstrap and module registration.
- Backend environment example and README setup instructions.
- PostgreSQL database connection through `DATABASE_URL`; actual credentials remain outside version control.
