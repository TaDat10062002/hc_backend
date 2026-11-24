import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify } from 'argon2';
import { createSuperadmin } from './create-superadmin.mjs';

const config = { databaseUrl: 'test', email: 'admin@example.com', name: 'Admin', password: 'secret' };

test('creates an active superadmin with an Argon2 password hash', async () => {
  let parameters;
  const client = {
    async connect() {},
    async query(sql, values) {
      assert.match(sql, /'SUPERADMIN'/);
      assert.match(sql, /tenant_id IS NULL/);
      assert.match(sql, /ON CONFLICT \(email\) DO NOTHING/);
      parameters = values;
      return { rowCount: 1, rows: [{ id: 'id-1' }] };
    },
    async end() {},
  };
  assert.equal(await createSuperadmin(config, client), 'id-1');
  assert.equal(parameters[0], config.email);
  assert.equal(await verify(parameters[2], config.password), true);
});

test('rejects missing data before connecting', async () => {
  await assert.rejects(createSuperadmin({ ...config, password: '' }, {
    async connect() { assert.fail('must not connect'); },
  }), /required/);
});

test('rejects duplicate email or missing role and closes connection', async () => {
  let closed = false;
  const client = {
    async connect() {},
    async query() { return { rowCount: 0, rows: [] }; },
    async end() { closed = true; },
  };
  await assert.rejects(createSuperadmin(config, client), /not created/);
  assert.equal(closed, true);
});
