-- Đánh dấu đăng ký mà tác vụ tự động hạ gói đã thử hết số lần vẫn lỗi.
ALTER TABLE "tenant_registrations" ADD COLUMN "downgrade_failed_at" TIMESTAMPTZ(6);

-- Tìm đăng ký quá hạn mà không quét toàn bảng.
CREATE INDEX "tenant_registrations_expiry_idx"
ON "tenant_registrations" ("package_id", "ended_at")
WHERE "status" = 'ACTIVE' AND "downgrade_failed_at" IS NULL;
