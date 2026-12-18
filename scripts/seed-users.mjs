import { hash } from 'argon2';
import pg from 'pg';

const TENANT_ID = '18ba90a5-ce2f-4d2a-9b13-5c0bd109531d';
const ROLE_ID = '113663c2-9132-4e12-94c5-55b69255cc78';
const PASSWORD = '123456789';
const COUNT = 1000;

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const LAST = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Võ', 'Đặng', 'Bùi'];
const FIRST = [
  'Minh Anh', 'Quốc Bảo', 'Thanh Hà', 'Đức Huy', 'Ngọc Lan', 'Gia Khánh',
  'Thùy Linh', 'Hoàng Long', 'Phương Thảo', 'Tuấn Kiệt', 'Bảo Ngọc', 'Văn Nam',
];

const names = Array.from(
  { length: COUNT },
  (_, i) => `${LAST[(i + Math.floor(i / 24)) % LAST.length]} ${FIRST[i % FIRST.length]}`,
);
// "Nguyễn Minh Anh" -> minhanh.nguyen0001@gmail.com
const emails = names.map((name, i) => {
  const [last, ...first] = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .split(' ');
  return `${first.join('')}.${last}${String(i + 1).padStart(4, '0')}@gmail.com`;
});

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const tenant = await client.query('SELECT 1 FROM tenants WHERE id = $1', [
    TENANT_ID,
  ]);
  if (tenant.rowCount !== 1) throw new Error(`Tenant ${TENANT_ID} not found`);

  const role = await client.query(
    'SELECT 1 FROM roles WHERE id = $1 AND (tenant_id = $2 OR tenant_id IS NULL)',
    [ROLE_ID, TENANT_ID],
  );
  if (role.rowCount !== 1) throw new Error(`Role ${ROLE_ID} not valid for tenant`);

  const passwordHash = await hash(PASSWORD);
  // Email trùng thì bỏ qua, nên chạy lại không tạo thêm user.
  const result = await client.query(
    `INSERT INTO users (email, name, password_hash, status, email_verified_at, tenant_id, role_id)
     SELECT email, name, $3, 'ACTIVE', now(), $4, $5
     FROM unnest($1::text[], $2::text[]) AS seed(email, name)
     ON CONFLICT (email) DO NOTHING`,
    [emails, names, passwordHash, TENANT_ID, ROLE_ID],
  );
  console.log(
    `Created ${result.rowCount} users, skipped ${COUNT - result.rowCount}`,
  );
} finally {
  await client.end();
}
