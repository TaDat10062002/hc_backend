import { createClient } from 'redis';

const url = process.env.REDIS_URL;
if (!url) {
  console.error('Thiếu REDIS_URL trong .env');
  process.exit(1);
}

const client = createClient({ url, socket: { reconnectStrategy: false } });
client.on('error', () => {});

try {
  await client.connect();
  await client.flushAll();
  console.log('Đã xóa sạch Redis.');
  await client.close();
} catch (error) {
  console.error(`Không xóa được Redis: ${error.message}`);
  process.exit(1);
}
