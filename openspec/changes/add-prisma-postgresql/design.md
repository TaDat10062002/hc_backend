# Design

## Context

The backend is a NestJS TypeScript starter with no data access layer or database configuration. Its `.gitignore` already excludes `.env`, and the TypeScript build is scoped to `src`. See proposal.md for motivation and scope.

## Goals / Non-Goals

**Goals:**
- Provide a PostgreSQL Prisma CLI setup for introspection and schema migrations.
- Make the database URL configurable without committing credentials.
- Keep schema and migration tooling usable independently of NestJS runtime code.

**Non-Goals:**
- Define application data models before the existing database is inspected.
- Add a NestJS Prisma service or change request handling.
- Apply migrations to a real database as part of setup.

## Decisions

- **Use Prisma ORM 7.x.** Its established CLI supports both `db pull` and Prisma Migrate workflows. Prisma ORM 8 is currently a release candidate and changes the schema and migration workflow; adopting it would not match the requested familiar pull/migrate commands. Keep the CLI and client on the same major version.
- **Use the PostgreSQL driver adapter.** Add `@prisma/adapter-pg` and `pg` alongside `@prisma/client`; Prisma ORM 7's recommended PostgreSQL runtime uses the adapter. Add `dotenv` and load `DATABASE_URL` from `prisma.config.ts`, since Node does not load `.env` files automatically.
- **Keep the Prisma schema under `prisma/`.** Set the datasource provider to `postgresql`, configure the URL in `prisma.config.ts`, and store migrations in `prisma/migrations/`. Generate the client into a dedicated generated directory; do not add application imports yet.
- **Expose distinct npm scripts.** Include `prisma:validate`, `prisma:generate`, `prisma:pull`, `prisma:migrate:dev`, and `prisma:migrate:deploy` so schema checks, local introspection, development migration creation/application, and deployment migration application are explicit operations.
- **Document the existing-database path carefully.** `db pull` introspects the live schema into Prisma models. Before Prisma Migrate manages a populated database, it must be baselined; a developer must review the baseline rather than blindly applying an initial migration. For a new or disposable development database, create models and use `migrate dev` to create and apply migrations.
- **Provide placeholders only.** `.env.example` contains a PostgreSQL URL template. Developers copy it to `.env` and fill in their own credentials; the existing ignore rule keeps `.env` out of version control.

## Risks / Trade-offs

- [Existing database is not yet known to Prisma Migrate] → Document introspection and baseline as separate steps; do not include commands that automatically mutate a live database.
- [Generated client can become stale after schema changes] → Document running `prisma:generate` after `db pull` or schema edits.
- [Prisma 7 is not the newest major] → Choose it for the requested `db pull` and migration CLI behavior, and keep the major version explicit so a future Prisma 8 upgrade is deliberate.

## Migration Plan

1. Install the Prisma 7 CLI, client, PostgreSQL adapter/driver, and dotenv; add the schema/config, npm scripts, `.env.example`, and usage documentation.
2. Copy `.env.example` to `.env` and set a PostgreSQL connection URL.
3. For an existing database, run introspection and generate the client. Review the resulting models, then baseline the database before using Migrate for future schema changes.
4. For a new database, author models, create a development migration with `migrate dev`, review it, and apply committed migrations in deployment with `migrate deploy`.

Rollback is limited to reverting the configuration and dependency changes. This setup does not automatically roll back SQL already applied to a database.

## References

- [Prisma ORM 7: add to an existing PostgreSQL project](https://www.prisma.io/docs/v7/prisma-orm/add-to-existing-project/postgresql)
- [Prisma ORM 7 config reference](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference)
- [Prisma ORM release status](https://www.prisma.io/docs/orm/release-status)
