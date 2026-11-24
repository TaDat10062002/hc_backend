import { hash } from 'argon2';
import pg from 'pg';
import { pathToFileURL } from 'node:url';

export async function createSuperadmin(config, client) {
  const { databaseUrl, email, name, password } = config;
  if (
    ![databaseUrl, email, name, password].every(
      (value) => typeof value === 'string' && value.trim(),
    )
  ) {
    throw new Error(
      'DATABASE_URL, SUPERADMIN_EMAIL, SUPERADMIN_NAME and SUPERADMIN_PASSWORD are required',
    );
  }
  const passwordHash = await hash(password);
  await client.connect();
  try {
    const result = await client.query(
      `INSERT INTO users (email, name, password_hash, status, tenant_id, role_id)
       SELECT $1, $2, $3, 'ACTIVE', NULL, id FROM roles WHERE code = 'SUPERADMIN' AND tenant_id IS NULL
       ON CONFLICT (email) DO NOTHING RETURNING id`,
      [email.trim().toLowerCase(), name.trim(), passwordHash],
    );
    if (result.rowCount !== 1) {
      throw new Error(
        'Account was not created: email already exists or SUPERADMIN role is missing',
      );
    }
    return result.rows[0].id;
  } finally {
    await client.end();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = {
    databaseUrl: process.env.DATABASE_URL,
    email: process.env.SUPERADMIN_EMAIL,
    name: process.env.SUPERADMIN_NAME,
    password: process.env.SUPERADMIN_PASSWORD,
  };
  if (
    ![config.databaseUrl, config.email, config.name, config.password].every(
      (value) => value?.trim(),
    )
  ) {
    console.error(
      'DATABASE_URL, SUPERADMIN_EMAIL, SUPERADMIN_NAME and SUPERADMIN_PASSWORD are required',
    );
    process.exitCode = 1;
  } else {
    const client = new pg.Client({ connectionString: config.databaseUrl });
    createSuperadmin(config, client)
      .then((id) => console.log(`Superadmin created: ${id}`))
      .catch(() => {
        console.error(
          'Superadmin creation failed. Check the database, role, account details and permissions.',
        );
        process.exitCode = 1;
      });
  }
}
