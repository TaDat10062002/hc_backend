CREATE TABLE "system_permissions" (
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL,
    "group_code" VARCHAR(40) NOT NULL,
    "display_order" INTEGER NOT NULL,
    CONSTRAINT "system_permissions_pkey" PRIMARY KEY ("code")
);

CREATE UNIQUE INDEX "system_permissions_display_order_key"
    ON "system_permissions"("display_order");

INSERT INTO "system_permissions" ("code", "name", "description", "group_code", "display_order") VALUES
    ('user.read', 'Xem người dùng', 'Xem danh sách người dùng Helpcenter', 'user', 10),
    ('user.invite', 'Mời người dùng', 'Mời người dùng tham gia Helpcenter', 'user', 20),
    ('user.change_role', 'Đổi vai trò người dùng', 'Thay đổi vai trò của người dùng', 'user', 30),
    ('user.change_status', 'Đổi trạng thái người dùng', 'Kích hoạt hoặc vô hiệu hóa người dùng', 'user', 40),
    ('category.read', 'Xem category', 'Xem danh sách category', 'category', 50),
    ('category.create', 'Tạo category', 'Tạo category mới', 'category', 60),
    ('category.update', 'Sửa category', 'Cập nhật category', 'category', 70),
    ('category.delete', 'Xóa mềm category', 'Mục quyền xóa mềm category', 'category', 80),
    ('category.restore', 'Khôi phục category', 'Mục quyền khôi phục category', 'category', 90),
    ('section.read', 'Xem section', 'Xem danh sách section trong category', 'section', 100),
    ('section.create', 'Tạo section', 'Tạo section trong category', 'section', 110),
    ('section.update', 'Sửa section', 'Cập nhật section', 'section', 120),
    ('section.delete', 'Xóa mềm section', 'Mục quyền xóa mềm section', 'section', 130),
    ('section.restore', 'Khôi phục section', 'Mục quyền khôi phục section', 'section', 140),
    ('article.create', 'Tạo bài viết', 'Tạo bài viết trong section', 'article', 150),
    ('article.read.own', 'Xem bài viết của mình', 'Xem bài viết do mình sở hữu', 'article', 160),
    ('article.read.all', 'Xem mọi bài viết', 'Xem tất cả bài viết của Helpcenter', 'article', 170),
    ('article.update.own', 'Sửa bài viết của mình', 'Cập nhật bài viết do mình sở hữu', 'article', 180),
    ('article.update.all', 'Sửa mọi bài viết', 'Cập nhật tất cả bài viết của Helpcenter', 'article', 190),
    ('article.preview.own', 'Xem trước bài viết của mình', 'Xem trước bài viết do mình sở hữu', 'article', 200),
    ('article.preview.all', 'Xem trước mọi bài viết', 'Xem trước tất cả bài viết của Helpcenter', 'article', 210),
    ('article.delete.own', 'Xóa mềm bài viết của mình', 'Mục quyền xóa mềm bài viết do mình sở hữu', 'article', 220),
    ('article.delete.all', 'Xóa mềm mọi bài viết', 'Mục quyền xóa mềm tất cả bài viết', 'article', 230),
    ('article.restore', 'Khôi phục bài viết', 'Mục quyền khôi phục bài viết đã xóa mềm', 'article', 240),
    ('article.publish', 'Xuất bản hoặc gỡ xuất bản bài viết', 'Thay đổi trạng thái xuất bản bài viết', 'article', 250),
    ('review.submit.own', 'Gửi hoặc rút duyệt bài viết của mình', 'Gửi hoặc rút duyệt bài viết do mình sở hữu', 'review', 260),
    ('review.submit.all', 'Gửi hoặc rút duyệt mọi bài viết', 'Gửi hoặc rút duyệt bất kỳ bài viết nào', 'review', 270),
    ('review.queue.read', 'Xem hàng đợi duyệt bài', 'Xem danh sách bài viết chờ duyệt', 'review', 280),
    ('review.decide', 'Duyệt hoặc từ chối bài viết', 'Quyết định duyệt hoặc từ chối bài viết', 'review', 290),
    ('media.upload', 'Tải media lên', 'Tải tệp media lên Helpcenter', 'media', 300),
    ('media.read', 'Xem và sử dụng media', 'Xem và chọn tệp trong thư viện media', 'media', 310),
    ('media.delete.own', 'Xóa media của mình', 'Xóa tệp media do mình tải lên', 'media', 320),
    ('media.delete.all', 'Xóa mọi media', 'Xóa bất kỳ tệp media nào', 'media', 330),
    ('tenant_settings.update', 'Cập nhật cài đặt Helpcenter', 'Thay đổi cài đặt của Helpcenter', 'settings', 340),
    ('child_tenant.permissions.read', 'Xem phân quyền tenant con', 'Xem danh mục phân quyền của tenant con', 'child_tenant', 350),
    ('child_tenant.permissions.manage', 'Quản lý phân quyền tenant con', 'Quản lý phân quyền của tenant con', 'child_tenant', 360);
