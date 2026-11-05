# Proposal

## Why

The NestJS backend has no database tooling, so developers cannot introspect the existing PostgreSQL schema or manage schema changes through Prisma. Add a repeatable Prisma setup with example connection configuration so either workflow can be run locally and in deployment.

## What Changes

- Add Prisma ORM 7 CLI and client dependencies, with PostgreSQL driver support.
- Add Prisma configuration and a PostgreSQL schema location that reads `DATABASE_URL` from the environment.
- Add npm scripts for schema validation, client generation, database introspection (`db pull`), development migrations, and applying migrations in deployment.
- Add `.env.example` with a safe PostgreSQL connection URL placeholder and document setup and command usage.
- Keep this change limited to Prisma tooling; it does not add application database models, connect Prisma to NestJS request handling, or change runtime behavior.

## Capabilities

### New Capabilities

- `database-schema-management`: developer workflows for introspecting a PostgreSQL database and managing schema migrations with Prisma.

### Modified Capabilities

None.

## Impact

- Backend package dependencies and npm scripts.
- New Prisma configuration/schema and migration directory.
- Backend environment example and README setup instructions.
- PostgreSQL database connection through `DATABASE_URL`; actual credentials remain outside version control.
