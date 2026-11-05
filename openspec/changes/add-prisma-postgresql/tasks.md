# Tasks

## 1. Add Prisma PostgreSQL tooling

- [x] 1.1 Add Prisma ORM 7 CLI/client, PostgreSQL driver adapter, `pg`, and `dotenv`; verify `npm install` completes and the lockfile matches `package.json`.
- [x] 1.2 Add Prisma configuration, PostgreSQL schema/generator configuration, and npm scripts for validate, generate, pull, development migrations, and deployment migrations; verify the schema validates and client generation succeeds with a local `DATABASE_URL`.
- [x] 1.3 Add `.env.example` with a PostgreSQL URL placeholder and confirm `.env` remains ignored by Git.

## 2. Document database workflows

- [x] 2.1 Update the backend README with environment setup and exact commands for introspection, client generation, development migrations, and deployment migrations; verify every documented command maps to an npm script or Prisma CLI command.
- [x] 2.2 Document that an existing database must be reviewed and baselined before Prisma Migrate manages it; verify the README distinguishes introspection from applying migrations.

## 3. Verify integration

- [x] 3.1 Run Prisma schema validation, client generation, and the backend build; confirm all complete without requiring a database mutation.
