# database-schema-management Specification

## Purpose

Defines how backend developers configure Prisma for PostgreSQL, inspect an existing database, and manage schema migrations safely across development and deployment.

## Requirements

### Requirement: PostgreSQL connection configuration
Prisma tooling MUST obtain its PostgreSQL connection URL from `DATABASE_URL`, and the repository MUST provide an example URL without real credentials.

#### Scenario: Developer configures a local database
- **WHEN** a developer copies `.env.example` to `.env` and sets a valid PostgreSQL `DATABASE_URL`
- **THEN** Prisma CLI commands that need a database connection use that URL

#### Scenario: Repository shares environment setup
- **WHEN** a developer checks out the backend and follows the documented setup
- **THEN** they can construct a PostgreSQL connection URL without needing credentials committed to the repository

### Requirement: Existing database introspection
Backend developers MUST be able to introspect an existing PostgreSQL database into the Prisma schema without applying schema changes to that database.

#### Scenario: Pull the existing schema
- **WHEN** a developer runs the documented Prisma pull command with a valid `DATABASE_URL`
- **THEN** Prisma updates the local schema to represent the database structure and does not modify the database

### Requirement: Migration lifecycle
Backend developers MUST be able to create and apply development migrations and apply committed migrations in deployment through distinct Prisma commands.

#### Scenario: Create a development migration
- **WHEN** a developer changes Prisma models and runs the documented development migration command against a development database
- **THEN** Prisma creates a migration and applies it to that development database

#### Scenario: Apply migrations during deployment
- **WHEN** deployment runs the documented deploy migration command
- **THEN** Prisma applies pending committed migrations without creating new migrations

#### Scenario: Baseline an existing database
- **WHEN** Prisma Migrate is introduced to a database that already contains tables
- **THEN** the database is baselined and the generated baseline is reviewed before future migrations are applied
