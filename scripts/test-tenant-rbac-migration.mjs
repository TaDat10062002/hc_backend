import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const testUrl = process.env.RBAC_TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error(
    'Set RBAC_TEST_DATABASE_URL to a disposable PostgreSQL database.',
  );
}

function databaseKey(value) {
  const url = new URL(value);
  return `${url.hostname.toLowerCase()}:${url.port || '5432'}${url.pathname}`;
}

if (
  process.env.DATABASE_URL &&
  databaseKey(testUrl) === databaseKey(process.env.DATABASE_URL)
) {
  throw new Error(
    'RBAC_TEST_DATABASE_URL must use a different database from DATABASE_URL.',
  );
}

const schema = `rbac_test_${randomUUID().replaceAll('-', '')}`;
const client = new pg.Client({ connectionString: testUrl });
const adminId = randomUUID();
const editorId = randomUUID();
const superadminId = randomUUID();
const tenantA = randomUUID();
const tenantB = randomUUID();
const editorUser = randomUUID();
let connected = false;
let schemaCreated = false;

async function rejectsCode(sql, params, code) {
  await assert.rejects(client.query(sql, params), (error) =>
    [code, ...(code === '23503' ? ['23001'] : [])].includes(error.code),
  );
}

try {
  await client.connect();
  connected = true;
  await client.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await client.query(`SET search_path TO "${schema}", public`);
  await client.query(`CREATE TABLE tenants (id UUID PRIMARY KEY)`);
  await client.query(`CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT
  )`);
  await client.query(`CREATE UNIQUE INDEX roles_code_key ON roles(code)`);
  await client.query(`CREATE TABLE users (
    id UUID PRIMARY KEY,
    tenant_id UUID,
    role_id UUID REFERENCES roles(id) ON DELETE RESTRICT,
    status TEXT NOT NULL
  )`);
  await client.query(`INSERT INTO tenants(id) VALUES ($1), ($2)`, [
    tenantA,
    tenantB,
  ]);
  await client.query(
    `INSERT INTO roles(id, code, name) VALUES
    ($1, 'SUPERADMIN', 'Superadmin'),
    ($2, 'ADMIN', 'Admin'),
    ($3, 'EDITOR', 'Editor')`,
    [superadminId, adminId, editorId],
  );
  await client.query(
    `INSERT INTO users(id, tenant_id, role_id, status)
    VALUES ($1, $2, $3, 'DELETED')`,
    [editorUser, tenantA, editorId],
  );
  await client.query(`CREATE UNIQUE INDEX users_one_active_admin_per_tenant
    ON users(tenant_id) WHERE status = 'ACTIVE' AND role_id = '${adminId}'::uuid`);

  const migration = await readFile(
    new URL(
      '../prisma/migrations/20261124050000_add_tenant_rbac/migration.sql',
      import.meta.url,
    ),
    'utf8',
  );
  await client.query(migration);

  const preserved = await client.query(
    `SELECT id, tenant_id FROM roles WHERE code IN ('SUPERADMIN', 'ADMIN', 'EDITOR')`,
  );
  assert.equal(preserved.rowCount, 3);
  assert.ok(preserved.rows.every((row) => row.tenant_id === null));
  assert.deepEqual(
    new Set(preserved.rows.map((row) => row.id)),
    new Set([superadminId, adminId, editorId]),
  );
  assert.equal(
    (
      await client.query(`SELECT role_id FROM users WHERE id = $1`, [
        editorUser,
      ])
    ).rows[0].role_id,
    editorId,
  );

  const roleA = (
    await client.query(
      `INSERT INTO roles(tenant_id, code, name) VALUES ($1, 'EDITOR', 'Tenant editor') RETURNING id`,
      [tenantA],
    )
  ).rows[0].id;
  await client.query(
    `INSERT INTO roles(tenant_id, code, name) VALUES ($1, 'EDITOR', 'Other tenant editor')`,
    [tenantB],
  );
  await rejectsCode(
    `INSERT INTO roles(tenant_id, code, name) VALUES ($1, 'EDITOR', 'Duplicate')`,
    [tenantA],
    '23505',
  );
  await rejectsCode(
    `INSERT INTO roles(code, name) VALUES ('EDITOR', 'Duplicate system role')`,
    [],
    '23505',
  );
  await rejectsCode(
    `INSERT INTO roles(tenant_id, code, name) VALUES ($1, 'ADMIN', 'Forbidden')`,
    [tenantA],
    '23514',
  );

  await client.query(
    `INSERT INTO role_permissions(role_id, code) VALUES ($1, 'user.read')`,
    [roleA],
  );
  await client.query(`DELETE FROM roles WHERE id = $1`, [roleA]);
  assert.equal(
    (
      await client.query(
        `SELECT count(*)::int AS count FROM role_permissions WHERE role_id = $1`,
        [roleA],
      )
    ).rows[0].count,
    0,
  );
  await rejectsCode(`DELETE FROM roles WHERE id = $1`, [editorId], '23503');
  assert.equal(
    (
      await client.query(
        `SELECT count(*)::int AS count FROM users WHERE role_id = $1`,
        [editorId],
      )
    ).rows[0].count,
    1,
  );

  await client.query(
    `INSERT INTO users(id, tenant_id, role_id, status) VALUES ($1, $2, $3, 'ACTIVE')`,
    [randomUUID(), tenantA, adminId],
  );
  await rejectsCode(
    `INSERT INTO users(id, tenant_id, role_id, status) VALUES ($1, $2, $3, 'ACTIVE')`,
    [randomUUID(), tenantA, adminId],
    '23505',
  );
  console.log(
    'Tenant RBAC migration checks passed in isolated database schema.',
  );
} catch (error) {
  if (connected) await client.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  if (connected) {
    await client.query('SET search_path TO public').catch(() => {});
    if (schemaCreated)
      await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.end();
  }
}
