# database-access Specification

## Purpose

Defines how NestJS feature services obtain shared PostgreSQL access through Prisma Client and how that connection follows the application lifecycle.

## Requirements

### Requirement: Feature services can query PostgreSQL through Prisma
The backend MUST expose a shared Prisma Client through NestJS dependency injection so feature services can query the configured PostgreSQL database using generated model types.

#### Scenario: Feature service queries a model
- **WHEN** a feature service injects the shared database provider and runs a query for a generated model
- **THEN** the query is executed against the PostgreSQL database configured by `DATABASE_URL` and returns the database result

### Requirement: Database connection follows application lifecycle
The backend MUST establish the Prisma database connection during application startup and close it during graceful application shutdown.

#### Scenario: Application starts with a reachable database
- **WHEN** the NestJS application starts with a valid `DATABASE_URL` and a reachable PostgreSQL database
- **THEN** the shared database provider is connected and available to feature services

#### Scenario: Application shuts down gracefully
- **WHEN** the NestJS application receives a graceful shutdown
- **THEN** the shared database provider disconnects from PostgreSQL
