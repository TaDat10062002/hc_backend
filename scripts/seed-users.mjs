import { hash } from 'argon2';
import pg from 'pg';

const TENANT_ID = '2629c2d0-d187-4d54-a9fe-0abbbdc2dcf0';
const PASSWORD = '123456789';
const COUNT = 48;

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
// "Nguyễn Minh Anh" -> minhanh.nguyen01@gmail.com
const emails = names.map((name, i) => {
  const [last, ...first] = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .split(' ');
  return `${first.join('')}.${last}${String(i + 1).padStart(2, '0')}@gmail.com`;
});

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const tenant = await client.query('SELECT 1 FROM tenants WHERE id = $1', [
    TENANT_ID,
  ]);
  if (tenant.rowCount !== 1) throw new Error(`Tenant ${TENANT_ID} not found`);

  const passwordHash = await hash(PASSWORD);
  // Email trùng thì bỏ qua, nên chạy lại không tạo thêm user.
  const result = await client.query(
    `INSERT INTO users (email, name, password_hash, status, email_verified_at, tenant_id, role_id)
     SELECT email, name, $3, 'ACTIVE', now(), $4, NULL
     FROM unnest($1::text[], $2::text[]) AS seed(email, name)
     ON CONFLICT (email) DO NOTHING`,
    [emails, names, passwordHash, TENANT_ID],
  );
  console.log(
    `Created ${result.rowCount} users, skipped ${COUNT - result.rowCount}`,
  );
} finally {
  await client.end();
}
