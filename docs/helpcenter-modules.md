# Help Center: Tài liệu nghiệp vụ theo module

> Phạm vi: hệ thống Help Center chỉ quản lý bài viết (knowledge base), không có ticket/chat.
> Vai trò quản trị: **SUPERADMIN (SA)**, **ADMIN (AD)**, **EDITOR (ED)**. Khách đọc bài là người dùng public, không cần tài khoản.
> Nguồn: tổng hợp theo mô hình chung của các Help Center phổ biến (Intercom, HelpCrunch...), cần đối chiếu lại yêu cầu thực tế.

---

## 0. Quy ước

**Ký hiệu vai trò:** SA = Superadmin, AD = Admin, ED = Editor, PUB = khách đọc (public).

**Giai đoạn phát triển:**

| Ký hiệu | Ý nghĩa |
|---|---|
| P1 | Bản cơ bản (MVP), bắt buộc có |
| P2 | Bản tiếp theo, nên có |
| P3 | Bản nâng cao, làm sau |

**Quy ước mã chức năng:** `Mxx-yy` (xx là số module, yy là số thứ tự chức năng).

---

## 1. Tổng quan vai trò

| Vai trò | Mục đích | Phạm vi chính |
|---|---|---|
| SUPERADMIN | Toàn quyền hệ thống | Quản lý Admin, tên miền, tích hợp, API, gói dịch vụ, xóa dữ liệu hệ thống |
| ADMIN | Quản trị vận hành nội dung | Duyệt/xuất bản bài, quản lý danh mục, giao diện, quản lý Editor, xem thống kê |
| EDITOR | Biên soạn nội dung | Soạn, sửa bài của mình; gửi duyệt; dùng thư viện media |

### Ma trận quyền tổng hợp

| Chức năng | SA | AD | ED |
|---|:-:|:-:|:-:|
| Soạn, sửa bài của mình | ✅ | ✅ | ✅ |
| Sửa bài của người khác | ✅ | ✅ | ❌ |
| Xuất bản trực tiếp | ✅ | ✅ | ❌ (cần duyệt, có thể cấu hình) |
| Duyệt / từ chối bài | ✅ | ✅ | ❌ |
| Xóa bài | ✅ | ✅ | Chỉ bài nháp của mình |
| Khôi phục phiên bản cũ | ✅ | ✅ | Chỉ bài của mình |
| Quản lý danh mục | ✅ | ✅ | Chỉ xem |
| Thư viện media | ✅ | ✅ | ✅ |
| Giao diện, thương hiệu | ✅ | ✅ | ❌ |
| Xem thống kê | ✅ | ✅ | Chỉ bài của mình |
| Quản lý Editor | ✅ | ✅ | ❌ |
| Quản lý Admin | ✅ | ❌ | ❌ |
| Tên miền, tích hợp, API, webhook | ✅ | ❌ | ❌ |
| Audit log | ✅ toàn bộ | Xem một phần | ❌ |
| Gói dịch vụ, xóa toàn bộ hệ thống | ✅ | ❌ | ❌ |

---

## 2. Danh sách module

| Mã | Module | Nhóm | Giai đoạn chính |
|---|---|---|---|
| M01 | Xác thực | Nền tảng | P1 |
| M02 | Người dùng và phân quyền | Nền tảng | P1 |
| M03 | Bài viết | Lõi nội dung | P1 |
| M04 | Danh mục và Tag | Lõi nội dung | P1 |
| M05 | Quy trình duyệt bài | Lõi nội dung | P2 |
| M06 | Thư viện media | Lõi nội dung | P1 |
| M07 | Trang public (người đọc) | Trải nghiệm | P1 |
| M08 | Tìm kiếm | Trải nghiệm | P1 |
| M09 | Phản hồi của người đọc | Trải nghiệm | P2 |
| M10 | Giao diện và thương hiệu | Tùy biến | P1 / P2 |
| M11 | Đa ngôn ngữ | Tùy biến | P3 |
| M12 | SEO | Tăng trưởng | P2 |
| M13 | Thống kê và báo cáo | Tăng trưởng | P2 |
| M14 | Audit log và thông báo | Vận hành | P2 / P3 |
| M15 | Cấu hình và tích hợp | Vận hành | P1 / P3 |
| M16 | Import / Export | Vận hành | P3 |

---

## M01. Xác thực (Authentication)

**Mục tiêu:** Cho phép SA, AD, ED đăng nhập an toàn vào trang quản trị.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M01-01 | Đăng nhập | Email + mật khẩu | SA, AD, ED | P1 |
| M01-02 | Đăng xuất | Hủy phiên làm việc | SA, AD, ED | P1 |
| M01-03 | Quên / đặt lại mật khẩu | Gửi link đặt lại qua email, có hạn dùng | SA, AD, ED | P1 |
| M01-04 | Đổi mật khẩu | Yêu cầu nhập mật khẩu cũ | SA, AD, ED | P1 |
| M01-05 | Kích hoạt tài khoản từ lời mời | Người được mời tự đặt mật khẩu lần đầu | AD, ED | P1 |
| M01-06 | Xác thực 2 bước (2FA) | OTP qua app authenticator | SA, AD, ED | P3 |
| M01-07 | Đăng nhập SSO | Google / Microsoft / SAML | SA, AD, ED | P3 |
| M01-08 | Giới hạn đăng nhập sai | Khóa tạm thời khi sai nhiều lần | Hệ thống | P2 |

**Thực thể dữ liệu gợi ý:** `sessions`, `password_reset_tokens`, `invitations`.

---

## M02. Người dùng và phân quyền (User & RBAC)

**Mục tiêu:** Quản lý tài khoản quản trị và gán vai trò.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M02-01 | Danh sách người dùng | Tìm kiếm, lọc theo vai trò, trạng thái | SA, AD | P1 |
| M02-02 | Mời người dùng | Gửi email mời kèm vai trò | SA (mời AD, ED), AD (mời ED) | P1 |
| M02-03 | Đổi vai trò | Nâng / hạ quyền | SA (mọi vai trò), AD (chỉ ED) | P1 |
| M02-04 | Vô hiệu hóa / kích hoạt lại | Không xóa cứng để giữ lịch sử bài viết | SA, AD (chỉ ED) | P1 |
| M02-05 | Hồ sơ cá nhân | Tên, ảnh đại diện, chữ ký tác giả | SA, AD, ED | P1 |
| M02-06 | Kiểm tra quyền (middleware) | Chặn truy cập API/màn hình ngoài quyền | Hệ thống | P1 |
| M02-07 | Chuyển quyền sở hữu bài viết | Khi vô hiệu hóa Editor, chuyển bài cho người khác | SA, AD | P2 |
| M02-08 | Phân quyền theo danh mục | Editor chỉ được sửa bài trong danh mục được giao | SA, AD | P3 |

**Quy tắc nghiệp vụ:**
- Luôn có ít nhất 1 Superadmin hoạt động; không cho xóa hoặc hạ quyền Superadmin cuối cùng.
- Admin không được quản lý Admin khác hoặc Superadmin.

**Thực thể dữ liệu gợi ý:** `users`, `roles`, `permissions`, `user_categories` (nếu có M02-08).

---

## M03. Bài viết (Article)

**Mục tiêu:** Lõi của hệ thống: tạo, quản lý và xuất bản bài viết.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M03-01 | Tạo bài viết | Tiêu đề, nội dung, danh mục, tag, ảnh đại diện | SA, AD, ED | P1 |
| M03-02 | Trình soạn thảo rich text | Heading, danh sách, ảnh, video nhúng, bảng, code, link, file đính kèm | SA, AD, ED | P1 |
| M03-03 | Lưu nháp tự động | Tự lưu định kỳ, tránh mất dữ liệu | SA, AD, ED | P1 |
| M03-04 | Sửa bài viết | ED chỉ sửa bài của mình | SA, AD, ED | P1 |
| M03-05 | Xóa bài viết | Xóa mềm (thùng rác), có thể khôi phục | SA, AD, ED (bài nháp của mình) | P1 |
| M03-06 | Xuất bản / gỡ xuất bản | Chuyển trạng thái công khai | SA, AD (ED nếu được cấp quyền) | P1 |
| M03-07 | Danh sách bài viết | Lọc theo trạng thái, danh mục, tác giả; sắp xếp; tìm kiếm | SA, AD, ED | P1 |
| M03-08 | Xem trước (preview) | Xem giao diện thật trước khi xuất bản | SA, AD, ED | P1 |
| M03-09 | Lịch sử phiên bản | Xem, so sánh, khôi phục bản cũ | SA, AD, ED (bài của mình) | P2 |
| M03-10 | Hẹn giờ xuất bản | Tự xuất bản / gỡ bài theo thời điểm | SA, AD | P2 |
| M03-11 | Nhân bản bài viết | Tạo bản sao làm nháp | SA, AD, ED | P2 |
| M03-12 | Bài viết liên quan | Chọn thủ công hoặc gợi ý tự động theo tag | SA, AD, ED | P2 |
| M03-13 | Ghim / nổi bật | Đưa bài lên trang chủ hoặc đầu danh mục | SA, AD | P2 |
| M03-14 | Lưu trữ (archive) | Ẩn khỏi public nhưng vẫn giữ dữ liệu | SA, AD | P2 |
| M03-15 | Khóa chỉnh sửa đồng thời | Cảnh báo khi 2 người cùng sửa một bài | Hệ thống | P3 |

**Vòng đời trạng thái:**

```
Nháp → Chờ duyệt → Đã xuất bản → Lưu trữ
  ↑        ↓
  └─ Bị từ chối
```

**Thực thể dữ liệu gợi ý:** `articles`, `article_versions`, `article_tags`, `article_related`.

---

## M04. Danh mục và Tag

**Mục tiêu:** Tổ chức bài viết để người đọc dễ tìm.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M04-01 | Tạo / sửa / xóa danh mục | Tên, mô tả, icon, slug | SA, AD | P1 |
| M04-02 | Danh mục phân cấp | Danh mục cha, con (nên giới hạn 2 đến 3 cấp) | SA, AD | P1 |
| M04-03 | Sắp xếp danh mục và bài | Kéo thả thứ tự hiển thị | SA, AD | P1 |
| M04-04 | Xem danh mục | ED chọn danh mục khi soạn bài | ED | P1 |
| M04-05 | Quản lý tag | Tạo, đổi tên, gộp, xóa tag | SA, AD | P2 |
| M04-06 | Gán tag cho bài | Gán khi soạn bài, có gợi ý | SA, AD, ED | P2 |
| M04-07 | Ẩn danh mục | Ẩn khỏi public mà không xóa | SA, AD | P2 |
| M04-08 | Chuyển bài giữa danh mục | Thao tác hàng loạt | SA, AD | P2 |

**Quy tắc nghiệp vụ:** Không xóa danh mục còn bài; phải chuyển bài sang danh mục khác trước.

**Thực thể dữ liệu gợi ý:** `categories` (parent_id, sort_order), `tags`.

---

## M05. Quy trình duyệt bài (Workflow)

**Mục tiêu:** Kiểm soát chất lượng trước khi xuất bản, dành cho Editor.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M05-01 | Gửi duyệt | ED chuyển bài từ Nháp sang Chờ duyệt | ED | P2 |
| M05-02 | Hàng đợi chờ duyệt | Danh sách bài cần duyệt | SA, AD | P2 |
| M05-03 | Duyệt và xuất bản | Một thao tác duyệt + xuất bản | SA, AD | P2 |
| M05-04 | Từ chối kèm lý do | Ghi chú gửi lại cho Editor | SA, AD | P2 |
| M05-05 | Bình luận nội bộ trên bài | Trao đổi giữa Editor và Admin, public không thấy | SA, AD, ED | P3 |
| M05-06 | Cấu hình chế độ duyệt | Bật/tắt bắt buộc duyệt, hoặc cho phép Editor tự xuất bản | SA | P2 |

**Thực thể dữ liệu gợi ý:** `article_reviews` (article_id, reviewer_id, status, note, created_at).

---

## M06. Thư viện media

**Mục tiêu:** Quản lý ảnh, video, file dùng trong bài viết.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M06-01 | Tải lên | Kéo thả, giới hạn dung lượng và định dạng | SA, AD, ED | P1 |
| M06-02 | Danh sách và tìm kiếm | Xem lưới, lọc theo loại, ngày | SA, AD, ED | P1 |
| M06-03 | Chèn vào bài | Chọn từ thư viện trong trình soạn thảo | SA, AD, ED | P1 |
| M06-04 | Xóa file | Cảnh báo nếu file đang được bài viết sử dụng | SA, AD (ED chỉ file của mình) | P1 |
| M06-05 | Alt text và chú thích | Hỗ trợ SEO và khả năng truy cập | SA, AD, ED | P2 |
| M06-06 | Nén và tạo nhiều kích thước ảnh | Tối ưu tốc độ tải | Hệ thống | P2 |
| M06-07 | Lưu trữ đám mây / CDN | S3, Cloud Storage | Hệ thống | P3 |

**Thực thể dữ liệu gợi ý:** `media` (url, mime, size, alt, uploaded_by).

---

## M07. Trang public (người đọc)

**Mục tiêu:** Giao diện khách truy cập đọc bài. Đây là phần website hiển thị ra bên ngoài.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M07-01 | Trang chủ | Ô tìm kiếm, danh sách danh mục, bài nổi bật | PUB | P1 |
| M07-02 | Trang danh mục | Danh sách bài, danh mục con | PUB | P1 |
| M07-03 | Trang chi tiết bài | Nội dung, ngày cập nhật, tác giả | PUB | P1 |
| M07-04 | Breadcrumb | Đường dẫn điều hướng | PUB | P1 |
| M07-05 | Mục lục bài viết | Tự tạo từ các heading | PUB | P2 |
| M07-06 | Bài viết liên quan | Cuối bài | PUB | P2 |
| M07-07 | Responsive | Hiển thị tốt trên điện thoại | PUB | P1 |
| M07-08 | Trang 404 và chuyển hướng | Gợi ý bài khi không tìm thấy | PUB | P2 |
| M07-09 | Nút liên hệ / kênh hỗ trợ | Dẫn sang chat, email, hotline (hệ thống ngoài) | PUB | P2 |
| M07-10 | Truy cập có điều kiện | Công khai, đăng nhập mới xem, hoặc nội bộ | PUB | P3 |

---

## M08. Tìm kiếm

**Mục tiêu:** Giúp người đọc tìm đúng bài nhanh nhất.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M08-01 | Tìm theo từ khóa | Trên tiêu đề và nội dung | PUB | P1 |
| M08-02 | Gợi ý khi gõ (autocomplete) | Hiển thị bài khớp ngay khi nhập | PUB | P2 |
| M08-03 | Lọc theo danh mục | Thu hẹp kết quả | PUB | P2 |
| M08-04 | Hỗ trợ tiếng Việt có dấu / không dấu | Quan trọng với người dùng Việt Nam | Hệ thống | P1 |
| M08-05 | Làm nổi từ khóa trong kết quả | Highlight | PUB | P2 |
| M08-06 | Ghi log từ khóa tìm kiếm | Phục vụ thống kê ở M13 | Hệ thống | P2 |
| M08-07 | Engine tìm kiếm chuyên dụng | Elasticsearch, Meilisearch, Algolia | Hệ thống | P3 |

---

## M09. Phản hồi của người đọc

**Mục tiêu:** Thu thập ý kiến để cải thiện chất lượng bài.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M09-01 | Đánh giá "có hữu ích không" | Nút thích / không thích cuối bài | PUB | P2 |
| M09-02 | Góp ý bằng văn bản | Ô nhập lý do khi chọn "không hữu ích" | PUB | P2 |
| M09-03 | Xem danh sách phản hồi | Lọc theo bài, theo mức đánh giá | SA, AD, ED (bài của mình) | P2 |
| M09-04 | Chống spam | Giới hạn theo IP / phiên, captcha | Hệ thống | P2 |
| M09-05 | Báo lỗi nội dung | Người đọc báo bài sai, lỗi thời | PUB | P3 |

**Thực thể dữ liệu gợi ý:** `article_feedback` (article_id, helpful, comment, created_at, fingerprint).

---

## M10. Giao diện và thương hiệu

**Mục tiêu:** Cho phép tùy biến diện mạo Help Center theo thương hiệu.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M10-01 | Logo, favicon, tên site | Cài đặt cơ bản | SA, AD | P1 |
| M10-02 | Màu sắc, font | Chọn màu chủ đạo, font chữ | SA, AD | P2 |
| M10-03 | Bố cục trang chủ | Banner, thứ tự khối nội dung | SA, AD | P2 |
| M10-04 | Header, footer, menu | Link điều hướng tùy chỉnh | SA, AD | P2 |
| M10-05 | CSS / HTML tùy chỉnh | Dành cho người có kỹ thuật | SA | P3 |
| M10-06 | Chế độ sáng / tối | Cho người đọc | PUB | P3 |

---

## M11. Đa ngôn ngữ

**Mục tiêu:** Phục vụ người đọc ở nhiều ngôn ngữ. Có thể bỏ qua nếu chỉ dùng tiếng Việt.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M11-01 | Quản lý ngôn ngữ | Bật/tắt ngôn ngữ, chọn ngôn ngữ mặc định | SA, AD | P3 |
| M11-02 | Bản dịch bài viết | Mỗi bài có nhiều phiên bản ngôn ngữ, liên kết với nhau | SA, AD, ED | P3 |
| M11-03 | Dịch danh mục và giao diện | Tên danh mục, nhãn hệ thống | SA, AD | P3 |
| M11-04 | Chuyển đổi ngôn ngữ | Bộ chọn ngôn ngữ ở trang public | PUB | P3 |
| M11-05 | Theo dõi trạng thái dịch | Bài nào còn thiếu bản dịch | SA, AD | P3 |

**Lưu ý thiết kế:** Nếu có thể mở rộng đa ngôn ngữ sau này, nên tách `article` và `article_translation` ngay từ đầu để đỡ phải đổi cấu trúc dữ liệu.

---

## M12. SEO

**Mục tiêu:** Giúp bài viết được tìm thấy trên Google.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M12-01 | Slug (URL) tùy chỉnh | Tự sinh từ tiêu đề, cho phép sửa | SA, AD, ED | P1 |
| M12-02 | Meta title, description | Theo từng bài và danh mục | SA, AD, ED | P2 |
| M12-03 | Ảnh chia sẻ (Open Graph) | Hiển thị khi chia sẻ mạng xã hội | SA, AD, ED | P2 |
| M12-04 | Sitemap tự động | `sitemap.xml` cập nhật khi có bài mới | Hệ thống | P2 |
| M12-05 | Robots và canonical | Kiểm soát việc lập chỉ mục | SA, AD | P2 |
| M12-06 | Redirect khi đổi slug | Giữ link cũ không bị lỗi 404 | Hệ thống | P2 |
| M12-07 | Structured data (FAQ schema) | Tăng khả năng hiển thị trên Google | Hệ thống | P3 |

---

## M13. Thống kê và báo cáo

**Mục tiêu:** Đo hiệu quả nội dung để biết cần viết gì tiếp.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M13-01 | Lượt xem theo bài | Theo ngày, tuần, tháng | SA, AD, ED (bài của mình) | P2 |
| M13-02 | Bài xem nhiều nhất | Bảng xếp hạng | SA, AD | P2 |
| M13-03 | Từ khóa tìm kiếm phổ biến | Từ log ở M08 | SA, AD | P2 |
| M13-04 | Từ khóa không có kết quả | Gợi ý nội dung cần bổ sung | SA, AD | P2 |
| M13-05 | Tỷ lệ bài hữu ích | Từ dữ liệu M09 | SA, AD, ED (bài của mình) | P2 |
| M13-06 | Thống kê theo Editor | Số bài, số lần cập nhật | SA, AD | P3 |
| M13-07 | Bài lỗi thời | Bài lâu chưa cập nhật | SA, AD | P3 |
| M13-08 | Xuất báo cáo | CSV / Excel | SA, AD | P3 |

**Thực thể dữ liệu gợi ý:** `article_views`, `search_logs`. Nên lưu số liệu tổng hợp theo ngày để truy vấn nhanh.

---

## M14. Audit log và thông báo

**Mục tiêu:** Truy vết thay đổi và thông báo đúng người, đúng lúc.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M14-01 | Ghi audit log | Ai, làm gì, trên đối tượng nào, lúc nào, giá trị trước/sau | Hệ thống | P2 |
| M14-02 | Xem audit log | Lọc theo người, hành động, thời gian | SA (toàn bộ), AD (một phần) | P2 |
| M14-03 | Thông báo trong hệ thống | Chuông thông báo | SA, AD, ED | P2 |
| M14-04 | Thông báo qua email | Bài chờ duyệt, được duyệt, bị từ chối, lời mời | SA, AD, ED | P2 |
| M14-05 | Cấu hình thông báo | Bật/tắt từng loại | SA, AD, ED | P3 |
| M14-06 | Thông báo qua Slack / webhook | Gửi sự kiện ra hệ thống khác | SA | P3 |

**Các hành động nên ghi log tối thiểu:** đăng nhập, đổi vai trò, tạo/sửa/xóa/xuất bản bài, duyệt/từ chối, đổi cấu hình, xóa media.

---

## M15. Cấu hình và tích hợp

**Mục tiêu:** Thiết lập chung và kết nối với hệ thống bên ngoài.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M15-01 | Cài đặt chung | Tên site, múi giờ, ngôn ngữ mặc định | SA | P1 |
| M15-02 | Tên miền riêng và SSL | Gắn domain, tự cấp chứng chỉ | SA | P3 |
| M15-03 | Tích hợp analytics | Google Analytics, Meta Pixel | SA | P2 |
| M15-04 | Nhúng widget gợi ý bài viết | Gắn vào website hoặc chat widget của hệ thống khác | SA | P3 |
| M15-05 | API công khai | Lấy bài viết, danh mục cho hệ thống khác | SA | P3 |
| M15-06 | API key | Tạo, thu hồi, giới hạn tốc độ | SA | P3 |
| M15-07 | Webhook | Gửi sự kiện khi bài được xuất bản, cập nhật | SA | P3 |
| M15-08 | Gói dịch vụ / thanh toán | Nếu hệ thống bán dạng SaaS | SA | P3 |
| M15-09 | Xóa toàn bộ dữ liệu hệ thống | Cần xác nhận nhiều bước | SA | P3 |

---

## M16. Import / Export

**Mục tiêu:** Di chuyển và sao lưu nội dung.

| Mã | Chức năng | Mô tả | Vai trò | Phase |
|---|---|---|---|---|
| M16-01 | Export bài viết | JSON / Markdown / CSV | SA, AD | P3 |
| M16-02 | Import bài viết hàng loạt | Từ file, hoặc từ Help Center khác (Zendesk, Intercom...) | SA, AD | P3 |
| M16-03 | Báo cáo lỗi khi import | Danh sách dòng lỗi và lý do | SA, AD | P3 |
| M16-04 | Sao lưu và khôi phục | Backup định kỳ toàn bộ dữ liệu | SA / hạ tầng | P2 |

---

## 3. Yêu cầu phi chức năng

| Nhóm | Yêu cầu |
|---|---|
| Bảo mật | Băm mật khẩu (bcrypt/argon2), chống XSS khi lưu nội dung rich text, chống CSRF, kiểm tra quyền ở phía server (không chỉ ẩn nút) |
| Hiệu năng | Trang public tải nhanh (cache, CDN); tìm kiếm phản hồi dưới 1 giây |
| Khả năng mở rộng | Phân trang, đánh index cho bài viết, thiết kế để thêm ngôn ngữ về sau |
| Sao lưu | Backup định kỳ, thử khôi phục thường xuyên |
| Khả năng truy cập | Alt text cho ảnh, tương phản màu, điều hướng bàn phím |
| Ghi nhật ký | Log lỗi hệ thống tách biệt với audit log nghiệp vụ |

---

## 4. Lộ trình gợi ý

| Giai đoạn | Module và nội dung |
|---|---|
| **P1: MVP** | M01 (đăng nhập), M02 (3 vai trò), M03 (CRUD bài, nháp, xuất bản), M04 (danh mục), M06 (media cơ bản), M07 (trang public), M08 (tìm kiếm cơ bản), M10-01, M12-01, M15-01 |
| **P2: Hoàn thiện** | M05 (duyệt bài), M03-09/10 (phiên bản, hẹn giờ), M09 (phản hồi), M12 (SEO), M13 (thống kê), M14 (audit log, thông báo), M16-04 (sao lưu) |
| **P3: Nâng cao** | M11 (đa ngôn ngữ), M15 (domain, API, webhook), M16 (import/export), M01-06/07 (2FA, SSO), M02-08 (phân quyền theo danh mục) |

---

## 5. Câu hỏi cần chốt trước khi phát triển

1. Editor có được **tự xuất bản** hay bắt buộc qua duyệt? (ảnh hưởng M05, M03-06)
2. Có cần **đa ngôn ngữ** không? (ảnh hưởng thiết kế dữ liệu từ đầu)
3. Help Center là **công khai hoàn toàn** hay có nội dung chỉ dành cho người đăng nhập?
4. Hệ thống chạy **một site** hay **nhiều site/workspace** (multi-tenant)?
5. Có cần **API** để hệ thống chat/hỗ trợ khách hàng bên ngoài lấy bài viết không?
6. Giới hạn số cấp danh mục và dung lượng file media là bao nhiêu?
7. Admin có được xóa vĩnh viễn bài viết, hay chỉ Superadmin?
