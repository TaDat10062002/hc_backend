# Công việc triển khai

## 1. Nền tảng hàng đợi và tiến trình worker

- [ ] 1.1 Thêm dependency trực tiếp bullmq tương thích Node/Nest hiện có và cập nhật lockfile; kiểm chứng cài đặt và build backend thành công, không thay redis/connect-redis đang dùng cho session.
- [ ] 1.2 Tạo provider queue theo thiết kế, đọc URL/prefix và thông số có kiểm tra hợp lệ; kiểm chứng cấu hình sai được báo rõ và queue test có prefix riêng không dùng key session.
- [ ] 1.3 Tạo entrypoint Nest application context cho worker và script chạy riêng, tách provider nghiệp vụ cần thiết khỏi controller HTTP; kiểm chứng worker chạy không mở HTTP port và API vẫn khởi động như cũ.
- [ ] 1.4 Đăng ký Worker, event log và graceful shutdown; kiểm chứng dừng tiến trình không đóng Prisma/Redis trước job đang hoàn tất và không để connection treo sau shutdown.
- [ ] 1.5 Bổ sung hướng dẫn chạy worker, biến môi trường, queue Redis noeviction/persistence và cờ bật/tắt trong docs; kiểm chứng lệnh staging chạy theo tài liệu và không in credential.

## 2. Quét hết hạn, lịch và tạo công việc

- [ ] 2.1 Thêm truy vấn candidate ACTIVE/HC_PRO/ended_at < scanNow lấy thời gian từ PostgreSQL; kiểm chứng các ca null, bằng/chưa tới hạn, PENDING, Free và offset timezone khác nhau với PostgreSQL test.
- [ ] 2.2 Thêm cursor ID tăng dần và batch mặc định 100; kiểm chứng nhiều hơn một lô vẫn phát hiện đủ candidate khi các đăng ký trước cursor đang được chuyển Free, không dùng offset.
- [ ] 2.3 Tạo payload registrationId/tenantId/expectedEndedAt/expectedUpdatedAt, giữ microsecond và job ID hash bằng crypto; kiểm chứng hai lần quét cùng snapshot không nhân bản job còn lưu, snapshot khác tạo ID khác và không có dấu hai chấm trong ID.
- [ ] 2.4 Tạo handler scan enqueue theo lô, xử lý lỗi giữa lô; kiểm chứng retry scan tìm lại phần chưa enqueue và không nhân bản các job cùng snapshot còn lưu.
- [ ] 2.5 Upsert scheduler cố định 60 giây và quét khởi động khi bật cờ; kiểm chứng restart/nhiều replica không tạo nhiều lịch khác ID, cờ tắt không khởi tạo xử lý nền và backlog được tìm lại sau downtime.
- [ ] 2.6 Ghi log tổng kết scan và cập nhật tài liệu về chu kỳ, độ trễ, phân trang và job ID; kiểm chứng log có số candidate/kết quả và tài liệu không cam kết hoàn tất đúng 60 giây khi queue bận.

## 3. Transaction hạ tự động và bảo toàn nghiệp vụ hiện có

- [ ] 3.1 Thêm phương thức nội bộ hạ do hết hạn, khóa cùng hàng đăng ký và đọc lại snapshot trong transaction; kiểm chứng stale snapshot, thiếu đăng ký, sai tenant, không ACTIVE/Pro và chưa hết hạn không bị ghi.
- [ ] 3.2 Tái sử dụng đoạn thay quyền trong transaction mà không bỏ kiểm tra hạn mức của API thủ công; kiểm chứng tự động hạ tenant 5 user/Free max 3 thành công còn API thủ công vẫn trả 409.
- [ ] 3.3 Thực hiện thay toàn bộ quyền và cập nhật package_id/started_at/ended_at/updated_at nguyên tử; kiểm chứng tập Free có quyền/rỗng quyền, giữ ACTIVE, không thay user/role, không tạo ADMIN và started_at bằng updated_at.
- [ ] 3.4 Thêm kiểm thử PostgreSQL thật cho lỗi ghi quyền, thiếu HC_FREE và rollback; kiểm chứng database giữ nguyên gói, ngày và quyền cũ khi lỗi.
- [ ] 3.5 Kiểm thử cạnh tranh bằng các transaction/kết nối thật: hai lần hạ, manual hạ với worker, cập nhật thời hạn và Free rồi Pro mới; kiểm chứng chỉ một lần chuyển cùng kỳ và job cũ không ghi đè kỳ mới.
- [ ] 3.6 Cập nhật docs vòng đời đăng ký, nêu ngoại lệ hạn mức riêng cho hết hạn và việc chưa chặn thêm user; kiểm chứng ví dụ trong tài liệu khớp kết quả các kiểm thử tự động/thủ công.

## 4. Dọn cache và retry sau commit

- [ ] 4.1 Thêm helper lấy user ID theo tenant theo lô và xóa auth:identity:<userId> bằng RedisService hiện có; kiểm chứng chỉ cache identity của tenant đích bị xóa, không xóa session hay cache tenant khác.
- [ ] 4.2 Điều phối dọn cache sau changed/skipped hợp lệ, throw khi cache lỗi; kiểm chứng completed chỉ sau khi dọn cache thành công và không dùng snapshot quyền trong payload.
- [ ] 4.3 Cấu hình 5 attempts và exponential backoff khởi điểm 5 giây, tham số hóa theo thiết kế; kiểm chứng lỗi tạm được retry, hết lượt thành failed và một tenant lỗi không ngăn tenant khác hoàn tất.
- [ ] 4.4 Kiểm thử database commit rồi crash/cache lỗi trước completed; kiểm chứng retry không thay ngày/gói/quyền lần nữa nhưng vẫn dọn cache, kể cả khi tenant đã nâng lại Pro.
- [ ] 4.5 Kiểm thử completed job được xóa, failed job còn được nhận diện và không tự enqueue lại cùng ID mỗi phút; kiểm chứng có thể retry failed job bằng công cụ nội bộ sau khi sửa nguyên nhân.
- [ ] 4.6 Ghi tài liệu về giới hạn auth hiện trả permissions rỗng, TTL identity 60 giây, session refresh và race cache; kiểm chứng tài liệu không tuyên bố đã triển khai thực thi quyền hoặc thu hồi quyền tức thời.

## 5. Quan sát, vận hành và phục hồi

- [ ] 5.1 Bổ sung log cấu trúc cho scan/job gồm ID, tenant, kết quả, lý do, attempt và thời gian; kiểm chứng trường hợp changed/skipped/failed đọc được và log không chứa mật khẩu/cookie/URL kết nối.
- [ ] 5.2 Cung cấp script nội bộ xem trạng thái queue và retry một failed job theo ID, không mở endpoint public; kiểm chứng thao tác từ tài liệu chạy được trên queue test riêng.
- [ ] 5.3 Tài liệu hóa kiểm tra scan thành công gần nhất, queue failed/backlog, độ trễ hạ gói và quy trình xử lý; kiểm chứng vận hành xác định được job thiếu Free, sửa cấu hình rồi retry thành công trên staging.
- [ ] 5.4 Kiểm chứng recovery staging khi dừng worker, Redis tạm mất kết nối và Redis test mất dữ liệu; xác nhận startup upsert scheduler/quét bù, đăng ký còn Pro hết hạn được xử lý, và giới hạn mất lịch sử job được ghi rõ.
- [ ] 5.5 Ghi kế hoạch bật/tắt, migration prerequisite và quay lui giữ dữ liệu đã chuyển; kiểm chứng dừng toàn bộ worker ngăn công việc mới, bật lại quét backlog và không tự hoàn nguyên tenant sang Pro.

## 6. Kiểm tra tích hợp cuối

- [ ] 6.1 Chạy xuyên suốt scheduler -> scan -> Redis -> worker -> PostgreSQL -> cache trên hạ tầng test riêng với nhiều tenant; kiểm chứng đủ kết quả theo spec và đối chiếu DB/user/queue sau xử lý.
- [ ] 6.2 Chạy build, lint và kiểm thử backend liên quan đăng ký/auth/session; kiểm chứng không hồi quy kích hoạt, upgrade, downgrade thủ công và không đổi hợp đồng HTTP/FE.
- [ ] 6.3 Chạy EXPLAIN truy vấn scan trên dữ liệu đại diện, ghi kết quả và chỉ thêm migration chỉ mục nếu cần; kiểm chứng quyết định tối ưu không đổi kết quả lọc hoặc bỏ sót candidate.

## Theo dõi sau quy trình

- Review kết quả implementation và bằng chứng kiểm thử trước khi archive change.
- Việc cấp quyền theo role/tenant và bảo vệ API bằng tenant_permissions cần một change riêng nếu được yêu cầu.
