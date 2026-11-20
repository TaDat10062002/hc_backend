# Thiết kế

## Bối cảnh

Xem `proposal.md` về mục tiêu nghiệp vụ và `specs/tenant-registration-expiration/spec.md` về hành vi cần bảo đảm.

Các điểm đã kiểm tra trong source:

- NestJS tổ chức theo controller/service/repository. `TenantRegistrationsRepository.changePackage()` đã khóa đăng ký, thay quyền và cập nhật gói trong transaction.
- Tên bảng thực tế là `tenant_registrations` và `tenant_permissions`. Mỗi tenant có tối đa một đăng ký; hai ngày dùng PostgreSQL `timestamptz(6)`.
- Hạ thủ công đếm user ACTIVE và INACTIVE, từ chối khi vượt hạn mức. Không thể gọi nguyên hàm này để thực hiện yêu cầu hạ tự động đã xác nhận.
- Redis hiện dùng package `redis` và `connect-redis`; chưa có BullMQ hoặc thư viện scheduler trong `package.json`.
- `AuthService` cache identity theo khóa `auth:identity:<userId>` trong 60 giây, `/me` cập nhật identity vào session. `AuthRepository` hiện trả `permissions: {}`, chưa ánh xạ quyền tenant.
- Các kiểm thử repository có kiểm tra hạn mức, thay quyền, lỗi ghi và tuần tự hóa; cần kiểm thử tích hợp thật cho khóa/rollback thay vì chỉ dựa vào mock.

## Mục tiêu / Ngoài phạm vi

**Mục tiêu:** Một chuỗi xử lý nền có thể chạy lại, dùng PostgreSQL quyết định dữ liệu, có log để vận hành và không phụ thuộc request người dùng. Mỗi đăng ký lỗi được cô lập khỏi các đăng ký còn lại.

**Ngoài phạm vi:** Gia hạn Pro qua API mới; quản lý user vượt hạn mức; chặn tạo user; thay đổi role; xây dựng bộ kiểm tra quyền cho mọi API; bảo đảm thu hồi quyền đúng từng mili giây tại ended_at; lịch sử thanh toán, email, dashboard và outbox.

Ngoại lệ đã chốt chỉ dành cho hạ tự động do hết hạn: tenant vẫn hạ Free dù vượt max_users. Hạ thủ công giữ điều kiện hiện có. Việc tenant Free tạm có nhiều user hơn hạn mức là kết quả được chấp nhận trong phạm vi này.

## Quyết định

### 1. Vai trò từng thành phần

| Thành phần | Nhận đầu vào | Thực hiện | Kết quả / nơi lưu |
| --- | --- | --- | --- |
| Backend API | Request kích hoạt hoặc nâng/hạ thủ công | Giữ các kiểm tra và transaction đang có | PostgreSQL |
| BullMQ Job Scheduler | Cấu hình chu kỳ 60 giây | Duy trì lịch tạo job quét | Metadata lịch và job trong Redis |
| Queue `tenant-registration-expiration` | Job quét hoặc job xử lý đăng ký | Lưu/điều phối trạng thái và retry thông qua BullMQ | Redis |
| Worker | Job lấy từ queue | Phân nhánh theo tên job, gọi service | Kết quả completed/failed và log |
| Service xử lý hết hạn | Registration ID và dấu nhận diện phiên bản đã quét | Điều phối repository và dọn cache | Kết quả changed/skipped hoặc lỗi |
| Repository đăng ký | Dữ liệu định danh và transaction | Đọc/khóa, kiểm tra, thay gói và quyền | PostgreSQL là nguồn sự thật |
| RedisService hiện có | Danh sách user ID lấy từ database | Xóa cache identity theo khóa cụ thể | Không sửa session hoặc dữ liệu nghiệp vụ |

BullMQ quản lý cách công việc được đưa vào hàng đợi và thực thi. Redis lưu cấu trúc hàng đợi; Redis không tự truy vấn database hoặc chạy nghiệp vụ. Worker là code Node.js thực sự thực hiện công việc.

```text
API ----------------------------------------> PostgreSQL
                                                  ^
                                                  |
Job Scheduler --> Redis Queue --> Worker --> Service/Repository
                       ^             |             |
                       |             |             +--> Cache identity
                       +-- jobs -----+                  trong Redis
```

### 2. Một queue, hai tên job, một loại tiến trình worker

- Queue: `tenant-registration-expiration`.
- Scheduler ID cố định theo môi trường: `scan-expired-pro-v1`.
- Job `scan-expired-pro`: không có tenant cụ thể; tìm danh sách cần xử lý.
- Job `downgrade-expired-registration`: xử lý đúng một đăng ký.
- Worker phân nhánh theo tên job; từ chối tên/payload không hợp lệ, không mở endpoint public để enqueue tùy ý.

Chọn BullMQ trực tiếp trong NestJS, chỉ thêm dependency trực tiếp `bullmq`. Không đồng thời thêm `@nestjs/schedule`. Lợi ích là một cơ chế lịch/retry; đánh đổi là cần tự bọc lifecycle bằng provider NestJS.

Chọn tiến trình worker riêng ngay từ thiết kế: một entrypoint Nest application context chỉ nạp cấu hình, Prisma, Redis, queue và module nghiệp vụ cần thiết; không mở HTTP port hoặc session middleware. Backend API và worker dùng chung source nghiệp vụ. Có thể chạy hai tiến trình trên cùng máy khi triển khai nhỏ. Không import root AppModule vào worker nếu kéo theo controller/session ngoài nhu cầu.

### 3. Luồng A - khởi động và dừng worker

1. Đọc cấu hình; kiểm tra thông số hợp lệ, kết nối PostgreSQL và Redis.
2. Tạo Queue và Worker dùng cùng tên queue, prefix môi trường và cấu hình kết nối.
3. Upsert scheduler bằng ID cố định, chu kỳ mặc định 60.000 ms. Restart không tạo thêm lịch có ID khác.
4. Đưa một job quét khởi động vào queue để tìm backlog; dùng cùng cách chống trùng khi chạy nhiều replica.
5. Bắt đầu nhận job. Có nhiều replica thì chúng cùng tiêu thụ queue, không có giả định chỉ một worker sẽ xử lý mãi một tenant.
6. Khi nhận SIGTERM/SIGINT, ngừng nhận job, chờ công việc đang chạy theo khả năng graceful shutdown, đóng Worker/Queue rồi đóng Prisma và Redis client tương ứng.

Scheduler không tạo bảo đảm hoàn tất đúng mỗi phút khi worker dừng hoặc queue bận. Giám sát độ trễ từ thời điểm ended_at đến thời điểm chuyển gói, không chỉ kiểm tra tiến trình còn sống.

### 4. Luồng B - kích hoạt, nâng gói và cập nhật thời hạn

1. API kích hoạt hoặc nâng Pro tiếp tục xác thực và lưu thời hạn như hiện tại.
2. Không tạo job delayed đến ended_at cho từng tenant; lần quét sau tìm từ PostgreSQL.
3. Nếu thời hạn thay đổi trước khi worker xử lý, job phải kiểm tra phiên bản hiện hành và bỏ qua snapshot cũ.
4. Source hiện chưa có API gia hạn Pro sang Pro; thiết kế xử lý thay đổi thời hạn an toàn nhưng không tự bổ sung API đó.

Đã cân nhắc delayed job cho từng tenant: có thể giảm độ trễ quét nhưng phải cập nhật/hủy job mỗi lần thay thời hạn và vẫn cần quét bù khi enqueue lỗi. Quét định kỳ phù hợp hơn với luồng hiện tại.

### 5. Luồng C - quét và phân trang

1. Worker nhận `scan-expired-pro`, ghi scan ID và thời điểm bắt đầu.
2. Lấy một `scanNow` từ database làm mốc cố định của lần quét; không dùng ngày theo timezone của host.
3. Truy vấn đăng ký ACTIVE, packages.code HC_PRO, ended_at khác null và ended_at < scanNow. Không tự loại tenant theo trạng thái tenant vì yêu cầu căn cứ vào đăng ký.
4. Đọc tối đa 100 bản ghi mỗi lô theo thứ tự ID tăng dần; trang tiếp theo dùng `id > lastSeenId`. Không dùng offset vì các đăng ký có thể rời tập kết quả khi worker hạ gói.
5. Với mỗi bản ghi, chuẩn bị payload và enqueue job. Chỉ dịch cursor sau khi enqueue xong lô đó; nếu lỗi, job quét thất bại và có thể quét lại từ đầu.
6. Tiếp tục đến hết kết quả; log số bản ghi phát hiện, số job mới/trùng và thời gian quét. Bản ghi thay đổi hoặc được thêm sau cursor sẽ được xét lại ở lượt quét sau.

Mỗi lượt quét lại bắt đầu từ đầu tập điều kiện hiện hành. Đây là cách bù enqueue bị gián đoạn mà không cần transaction phân tán giữa PostgreSQL và Redis.

### 6. Luồng D - payload và chống trùng

Payload thiết kế:

```text
registrationId     UUID dang ky
tenantId           UUID tenant de don cache khi chay lai
expectedEndedAt    Thoi han tai luc quet
expectedUpdatedAt  Dau nhan dien phien ban tai luc quet
```

`tenantId` lấy từ database do producer nội bộ tạo; worker kiểm tra khớp đăng ký trước khi ghi. Không đưa mật khẩu, cookie, session hoặc danh sách quyền vào job.

Hai timestamp kỳ vọng phải giữ độ chính xác database: đọc dạng chuỗi UTC chuẩn hóa đủ phần lẻ từ PostgreSQL khi tạo payload, so sánh có kiểu timestamp trong database. Không làm tròn timestamptz(6) qua JavaScript Date rồi dùng nó như version chính xác.

Job ID đề xuất là `expire-<registrationId>-<hash>`; hash tạo từ expectedEndedAt và expectedUpdatedAt bằng module crypto sẵn có của Node. Không dùng dấu `:` trong custom job ID. Cùng snapshot sẽ dùng cùng ID; snapshot mới tạo ID mới.

- Job đang chờ/chạy/lỗi còn lưu: không tạo thêm bản sao cùng ID.
- Job completed: xóa sau khi hoàn tất; database là căn cứ bỏ qua lần quét trùng nếu có.
- Job failed: giữ để kiểm tra và retry bằng ID sau khi sửa nguyên nhân; vận hành dọn theo retention hữu hạn đã công bố.
- Chống trùng ở queue chỉ giảm tải; khóa hàng và kiểm tra lại trong database mới quyết định tính đúng.

### 7. Luồng E - hạ một đăng ký trong transaction

```text
Nhan job
   |
   v
BEGIN --> FOR UPDATE --> Doc lai dang ky
                              |
                  +-----------+-----------+
                  |                       |
             Khong hop le              Hop le
                  |                       |
                SKIP                Doc goi HC_FREE
                  |                       |
                  |                Xoa quyen tenant cu
                  |                       |
                  |                Ghi quyen Free
                  |                       |
                  |                Cap nhat dang ky
                  |                       |
                  +---------> COMMIT <----+
                                 |
                                 v
                             Don cache
                                 |
                                 v
                             COMPLETED
```

Các bước chi tiết:

1. Bắt đầu transaction; khóa hàng `tenant_registrations` bằng cùng mẫu FOR UPDATE đang có.
2. Đọc lại đăng ký, package code, tenant ID và timestamp hiện hành.
3. Nếu thiếu đăng ký: trả skipped/missing, không ghi dữ liệu. Tenant ID trong payload vẫn cho phép dọn cache sau bước database nếu cần.
4. Nếu tenant ID không khớp payload: lỗi payload, không ghi hay xóa cache của tenant khác.
5. Lấy thời điểm xử lý từ database sau khóa; điều kiện là ACTIVE, HC_PRO, ended_at < thời điểm này. Khi bằng ended_at thì chưa hạ.
6. So khớp expectedEndedAt và expectedUpdatedAt. Lệch snapshot thì skipped/stale; không áp dụng job cũ cho kỳ mới, kể cả kỳ mới cũng đang hết hạn. Lần quét sau tạo job đúng snapshot.
7. Tìm HC_FREE theo code duy nhất, đọc package_permissions và system_permissions. Thiếu Free thì lỗi và rollback, không tự tạo. Giữ cách tra theo code như luồng hiện hành; không thêm điều kiện packages.status mới.
8. Không đếm/chặn max_users trong nhánh hết hạn; không ghi vào users.
9. Xóa mọi tenant_permissions của tenant; tạo bản sao quyền Free gồm permission_code, name, description, group_code, display_order. Tập đích rỗng thì chỉ xóa.
10. Cập nhật package_id Free; started_at và updated_at dùng cùng một thời điểm xử lý; ended_at null, status vẫn ACTIVE.
11. Commit và trả changed cùng tenant ID, registration ID và thời điểm chuyển. Lỗi ở bất cứ bước nào trước commit thì rollback toàn bộ.

Tách phương thức nội bộ xử lý hết hạn khỏi phương thức public hạ thủ công; có thể dùng chung đoạn thay quyền trong repository với transaction được truyền vào. Không thêm tham số request như force=true để bỏ hạn mức.

### 8. Luồng F - xóa cache sau commit

1. Sau kết quả changed hoặc skipped của đăng ký/payload hợp lệ, đọc danh sách user ID hiện tại theo tenant từ PostgreSQL, theo lô.
2. Xóa các khóa `auth:identity:<userId>` bằng RedisService hiện có. Không dùng KEYS trên toàn Redis, không xóa sess:* và không đăng xuất người dùng.
3. Thành công thì worker mới trả completed. Kết quả skipped vẫn dọn cache để xử lý lần trước có thể đã commit rồi crash.
4. Redis lỗi thì throw để BullMQ retry. Khi chạy lại, bước database thấy Free sẽ bỏ qua ghi; bước cache vẫn thực hiện.
5. Nếu tenant đã được nâng Pro trở lại trước lần retry, không ghi Free hoặc dùng snapshot quyền cũ. Chỉ xóa cache để lần đọc sau lấy dữ liệu hiện hành.

Xóa cache là bước sau commit và không có transaction chung với database. Nếu retry hết lượt, giữ failed job để vận hành chạy lại; identity cache hiện có cũng hết hạn sau 60 giây. Nếu mất hẳn Redis, cache đó cũng mất; quét database chỉ phục hồi Pro chưa đổi, không tái tạo lịch sử job Free đã commit.

Giới hạn cần nói rõ: request đang đọc identity có thể ghi lại cache cũ sau một lần xóa; TTL giới hạn thời gian tồn tại cache đó. Session cũ chỉ được cập nhật khi đi qua luồng refresh hiện hành. Change này không cam kết mọi API thu hồi quyền tức thời, không thay AuthRepository đang trả permissions rỗng và không thiết kế role policy mới. Cần change phân quyền riêng nếu muốn dùng tenant_permissions để bảo vệ chức năng thực tế.

### 9. Luồng G - chạy đồng thời và job cũ

| Tình huống | Trình tự | Kết quả |
| --- | --- | --- |
| Hai worker cùng kỳ | Worker A giữ khóa, B chờ; A commit | B đọc Free, không ghi lại ngày/quyền |
| Admin hạ thủ công trước | API giữ khóa và commit trước job | Job đọc Free và bỏ qua |
| Worker hạ trước thao tác nâng | Job commit Free rồi API đọc dữ liệu mới | API nâng theo hợp đồng hiện có; cache retry chỉ xóa cache |
| Thời hạn sửa trước job | Timestamp hiện hành khác expected | Job skipped/stale; kỳ mới được quét độc lập |
| Job cũ chạy sau Free rồi Pro mới | expectedUpdatedAt/endedAt không khớp | Không hạ kỳ mới bằng snapshot cũ |
| Worker crash sau commit | Job được thực thi lại | Không lặp cập nhật, tiếp tục dọn cache |

Mọi thao tác tương lai sửa thời hạn/gói của đăng ký phải phối hợp cùng khóa hàng và cập nhật updated_at. Không giả định queue là cơ chế khóa cho request API.

### 10. Luồng H - lỗi, retry và phục hồi

Thông số ban đầu đề xuất: 5 lần thử cho mỗi job, exponential backoff bắt đầu 5 giây; cấu hình được qua môi trường. Lỗi cấu hình như thiếu HC_FREE cũng chỉ retry hữu hạn rồi giữ failed để vận hành sửa, không vòng lặp vô hạn trong processor.

| Điểm lỗi | Dữ liệu lúc lỗi | Cách phục hồi |
| --- | --- | --- |
| Quét PostgreSQL | Không có ghi nghiệp vụ | Retry scan; lượt quét kế tiếp cũng tìm lại |
| Enqueue giữa lô | Một số child job đã tồn tại | Retry từ đầu, job ID ngăn nhân bản snapshot còn lưu |
| Ghi quyền hoặc gói | Transaction rollback | Retry job đăng ký |
| Commit xong, chưa dọn cache | Đăng ký đã Free | Retry bỏ qua ghi, vẫn dọn cache |
| Đã xóa cache, chưa xác nhận completed | Dữ liệu và cache đã xử lý | Chạy lại chỉ đọc/skip và xóa cache lần nữa |
| Hết lượt retry | Job failed còn trong Redis | Sửa nguyên nhân, retry job bằng công cụ nội bộ; không cần endpoint public |
| Worker dừng | Job chờ hoặc bị stalled | Worker khởi động lại, nhận công việc và quét backlog |
| Redis mất dữ liệu | Có thể mất job và scheduler | Khôi phục kết nối, upsert lịch lúc khởi động lại worker và quét bù; không hứa khôi phục đầy đủ lịch sử job |

Không tự xóa failed job rồi tạo mới liên tục mỗi phút: giữ job ID lỗi để tránh bão retry. Log/giám sát phải cho thấy số failed đang chờ can thiệp. Nếu Redis bị reset khi worker vẫn chạy, quy trình phục hồi phải restart worker để upsert scheduler và quét khởi động.

### 11. Kết nối và cấu hình

BullMQ tạo các kết nối Redis riêng phù hợp với phiên bản thư viện được chọn. Không truyền client createClient của package redis hiện có vào BullMQ; không đổi RedisService/session store đang hoạt động. Hai nhóm kết nối có thể cùng trỏ một Redis deployment nhưng phải thống nhất prefix queue riêng theo môi trường.

| Cấu hình dự kiến | Mặc định / ý nghĩa |
| --- | --- |
| TENANT_EXPIRATION_ENABLED | false trước khi rollout; true khi bật xử lý nền |
| BULLMQ_REDIS_URL | Nếu không đặt thì dùng REDIS_URL; kết nối queue độc lập |
| BULLMQ_PREFIX | hc-<environment>; tránh dùng chung queue giữa test/staging/production |
| TENANT_EXPIRATION_SCAN_INTERVAL_MS | 60000 |
| TENANT_EXPIRATION_BATCH_SIZE | 100 |
| TENANT_EXPIRATION_CONCURRENCY | 2, giới hạn ban đầu mỗi worker |
| TENANT_EXPIRATION_ATTEMPTS | 5 |
| TENANT_EXPIRATION_BACKOFF_MS | 5000 |

Worker xử lý nền có chính sách reconnect phù hợp; thao tác enqueue có giới hạn chờ để scan không treo vô hạn. Kiểm tra TLS/auth/database index và các tùy chọn connection theo phiên bản BullMQ thực tế khi thêm dependency.

Redis chứa queue cần persistence phù hợp và maxmemory-policy noeviction theo hướng dẫn BullMQ. Nếu Redis hiện phục vụ cache dùng chính sách loại bỏ khóa, triển khai queue trên Redis riêng qua BULLMQ_REDIS_URL; tách prefix không cách ly memory/eviction. Không sửa cấu hình production tự động trong mã ứng dụng.

### 12. Điểm tích hợp dự kiến

| Khu vực | Việc cần bổ sung khi apply |
| --- | --- |
| package.json và lockfile backend | Dependency bullmq và script worker |
| src/infrastructure/queue/ | Provider cấu hình Queue, kết nối và lifecycle |
| src/modules/tenant-registrations/ | Service hết hạn, handler hai job, truy vấn scan và transaction hạ tự động |
| Module nghiệp vụ dùng chung | Export provider cần thiết cho worker, giữ controller HTTP ở phía API |
| src/worker.ts | Bootstrap application context và graceful shutdown |
| Redis/auth cache | Helper xóa identity theo user ID; không sửa policy auth |
| docs/tenant-registration-lifecycle.md | Mô tả hạ tự động khác hạ thủ công và vận hành |

Không bắt buộc thay schema để lưu kết quả Free. Migration cho Free có ended_at null phải được áp dụng trước. Có thể bổ sung chỉ mục scan nếu EXPLAIN trên dữ liệu đại diện cho thấy cần; đây là tối ưu truy vấn không thay hợp đồng. Không thêm bảng lịch sử/outbox chỉ để triển khai queue.

### 13. Log và tiêu chí kiểm tra

- Log theo job ID, loại job, registration ID, tenant ID, attempt, changed/skipped/failed, lý do và thời gian chạy; không log credential hoặc payload session.
- Theo dõi lần quét thành công gần nhất, số candidate, queue waiting/active/failed và độ trễ hạ gói. Không cần dashboard mới trong scope.
- Kiểm thử quyết định: Pro hết hạn 5 user/Free max 3 vẫn hạ và giữ 5 user; manual downgrade vẫn 409.
- Kiểm thử biên thời gian, stale snapshot, Free rỗng quyền, thiếu Free, rollback thực, hai worker thật, crash/retry sau commit, cache retry và startup scan sau downtime.
- API/FE hiện có giữ nguyên response và xác thực; không phát sinh quyền bypass cho client.

## Rủi ro / Đánh đổi

- [Queue bận hoặc dịch vụ dừng làm hạ trễ] -> Theo dõi độ trễ, giới hạn concurrency và quét bù; không coi chu kỳ 60 giây là SLA hoàn tất cứng.
- [Số user Free vượt hạn mức] -> Chấp nhận theo quyết định đã xác nhận; giữ nguyên user và chưa chặn thêm user.
- [Quyền DB đã đổi nhưng session vẫn cũ] -> Công bố phạm vi, dọn identity cache; không tuyên bố đã có thực thi quyền nếu auth chưa đọc tenant_permissions.
- [Redis và PostgreSQL không commit chung] -> Quét lại cho bước enqueue; retry idempotent cho bước cache; failed job phải được theo dõi.
- [Timestamp mất microsecond làm sai version] -> Giữ chuỗi thời gian chính xác từ database và kiểm tra version trong database.
- [Gói/quyền cấu hình sai] -> Rollback và log, không tự dựng gói; kiểm tra dữ liệu vận hành trước khi bật.
- [Hạ gói ghi đè thời hạn Pro cũ] -> Chấp nhận mô hình một đăng ký hiện hành; log hỗ trợ vận hành, không thay thế lịch sử thanh toán.

## Kế hoạch triển khai và quay lui

1. Hoàn thành implementation và kiểm thử trên môi trường riêng với prefix/Redis test riêng.
2. Kiểm tra migration cho Free open-ended, HC_FREE/HC_PRO và quyền Free; không seed tự động trên production.
3. Kiểm tra phiên bản BullMQ, cấu hình Redis queue, persistence, eviction và giới hạn bộ nhớ; triển khai API và worker với cờ tắt.
4. Bật worker trên staging, kiểm chứng đầy đủ một kỳ quét và retry, kiểm tra không ảnh hưởng session hiện có.
5. Bật production, quan sát backlog ban đầu và failed job; tăng worker/concurrency chỉ khi database chịu được tải.
6. Khi cần dừng, tắt scheduler và dừng worker nhận việc mới; xử lý job đang chạy theo graceful shutdown. Job đã enqueue chỉ tiếp tục nếu có worker khác đang chạy, nên phải dừng toàn bộ worker liên quan khi pause rollout.
7. Khi quay lui ứng dụng, giữ các tenant đã thành Free; không tự hoàn nguyên Pro/quyền vì có thể đã có thao tác mới. Loại bỏ scheduler bằng công cụ vận hành nếu ngừng tính năng lâu dài.
8. Khi bật lại, upsert scheduler và quét từ dữ liệu hiện hành, kiểm tra/retry failed job còn lưu.

## Nguồn tham khảo kỹ thuật

- [BullMQ Job Schedulers](https://docs.bullmq.io/guide/job-schedulers/): lịch tạo job, phụ thuộc khả năng xử lý worker.
- [BullMQ Connections](https://docs.bullmq.io/guide/connections): kết nối queue/worker và hành vi reconnect.
- [BullMQ Job IDs](https://docs.bullmq.io/guide/jobs/job-ids): custom ID và ảnh hưởng của việc giữ/xóa job.
- [BullMQ Retry](https://docs.bullmq.io/guide/retrying-failing-jobs): attempts và backoff.
- [BullMQ Idempotent Jobs](https://docs.bullmq.io/patterns/idempotent-jobs): thiết kế chạy lại an toàn.
- [BullMQ Production](https://docs.bullmq.io/guide/going-to-production): persistence và chính sách memory của Redis.
