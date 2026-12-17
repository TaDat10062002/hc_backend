// Tạo (hoặc cập nhật) bucket public `avatars` trên Supabase Storage.
// Chạy: npm run storage:create-avatar-bucket  (cần SUPABASE_URL và SUPABASE_SECRET_KEY trong .env)
import { createClient } from '@supabase/supabase-js';

const BUCKET = process.env.AVATARS_BUCKET || 'avatars';
const options = {
  public: true,
  fileSizeLimit: 1024 * 1024, // 1MB, khớp giới hạn của API
  allowedMimeTypes: ['image/jpeg', 'image/png'],
};

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error('Thiếu SUPABASE_URL hoặc SUPABASE_SECRET_KEY trong .env');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { error } = await supabase.storage.createBucket(BUCKET, options);
if (!error) {
  console.log(`Đã tạo bucket "${BUCKET}".`);
} else if (/already exists|duplicate/i.test(error.message)) {
  const { error: updateError } = await supabase.storage.updateBucket(BUCKET, options);
  if (updateError) {
    console.error(`Không cập nhật được bucket: ${updateError.message}`);
    process.exit(1);
  }
  console.log(`Bucket "${BUCKET}" đã tồn tại, đã cập nhật cấu hình.`);
} else {
  console.error(`Không tạo được bucket: ${error.message}`);
  process.exit(1);
}
