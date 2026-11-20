# Sequence diagram tự động hạ Pro hết hạn

## Vai trò các thành phần

| Thành phần | Vai trò |
| --- | --- |
| BullMQ Job Scheduler | Tạo job quét theo lịch, mặc định mỗi 60 giây. |
| Queue trong Redis | Lưu job, điều phối trạng thái và retry. |
| Worker | Nhận job quét hoặc hạ một đăng ký, thực thi code xử lý. |
| Service hết hạn | Điều phối transaction và bước xóa cache sau commit. |
| PostgreSQL | Lưu gói, thời hạn, quyền và user; quyết định đăng ký còn đủ điều kiện hay không. |
| Redis Cache Identity | Lưu cache identity hiện có, độc lập với dữ liệu queue dù có thể dùng chung Redis deployment. |

## 1. Quét và đưa đăng ký hết hạn vào hàng đợi

```mermaid
sequenceDiagram
    autonumber
    participant S as BullMQ Job Scheduler
    participant Q as Queue trong Redis
    participant W as Worker
    participant DB as PostgreSQL

    S->>Q: Tạo job scan-expired-pro mỗi 60 giây
    Q->>W: Nhận job quét
    W->>DB: Lấy scanNow và tìm ACTIVE + HC_PRO + ended_at < scanNow
    DB-->>W: Một lô đăng ký hết hạn

    loop Mỗi lô, mặc định 100 đăng ký
        loop Mỗi đăng ký trong lô
            W->>Q: Thêm job downgrade-expired-registration
            Note over W,Q: Job ID chống trùng theo registrationId và snapshot<br/>Payload: registrationId, tenantId,<br/>expectedEndedAt, expectedUpdatedAt
            Q-->>W: Đã thêm hoặc job cùng ID đã tồn tại
        end
        W->>DB: Đọc lô tiếp theo bằng cursor ID
        DB-->>W: Lô tiếp theo hoặc danh sách rỗng
    end

    W-->>Q: Hoàn tất job quét
```

Thời gian trong payload giữ độ chính xác timestamp của PostgreSQL. Nếu lỗi giữa lúc enqueue, scan được thử lại; lần quét sau cũng tìm lại các đăng ký còn Pro hết hạn. Job ID giảm job trùng, còn kiểm tra trong transaction bảo đảm dữ liệu đúng.

## 2. Hạ một đăng ký và thay quyền

```mermaid
sequenceDiagram
    autonumber
    participant Q as Queue trong Redis
    participant W as Worker
    participant SV as Service hết hạn
    participant DB as PostgreSQL
    participant C as Redis Cache Identity

    Q->>W: Nhận job hạ một đăng ký
    W->>SV: Kiểm tra payload và xử lý hết hạn
    SV->>DB: BEGIN
    SV->>DB: SELECT đăng ký FOR UPDATE
    DB-->>SV: Dữ liệu hiện hành sau khóa

    alt Payload hợp lệ và đăng ký vẫn đủ điều kiện
        Note over SV,DB: ACTIVE + HC_PRO + ended_at < now<br/>tenantId và snapshot khớp
        SV->>DB: Đọc HC_FREE và danh sách quyền
        DB-->>SV: Gói Free và quyền tương ứng
        Note over SV,DB: Vẫn hạ dù vượt max_users<br/>Giữ nguyên toàn bộ user, role và trạng thái
        SV->>DB: Xóa tenant_permissions cũ
        SV->>DB: Ghi bản sao quyền Free, nếu có
        SV->>DB: Đổi package_id sang Free<br/>started_at = updated_at = now<br/>ended_at = null, status giữ ACTIVE
        SV->>DB: COMMIT
        DB-->>SV: Kết quả changed
    else Đã đổi gói, đổi thời hạn, thiếu đăng ký hoặc chưa hết hạn
        SV->>DB: COMMIT, không thay dữ liệu
        DB-->>SV: Kết quả skipped
    end

    Note over SV,DB: Nhánh tenantId không khớp là lỗi payload<br/>Không ghi dữ liệu hoặc dọn cache tenant khác
    SV->>DB: Lấy user ID hiện tại của tenant hợp lệ theo lô
    DB-->>SV: Danh sách user ID
    SV->>C: Xóa auth:identity của các user
    C-->>SV: Thành công
    SV-->>W: Changed hoặc skipped, đã dọn cache
    W-->>Q: Completed
```

Diagram này mô tả nhánh xử lý thành công hoặc bỏ qua hợp lệ. Lỗi ghi hoặc thiếu gói Free được xử lý theo diagram tiếp theo. Khi Free không có quyền, bước thay quyền chỉ xóa quyền cũ và không tạo quyền mới. Worker gọi luồng nội bộ; không giả lập session SUPERADMIN hoặc gọi API hạ thủ công.

## 3. Lỗi trong transaction và retry

```mermaid
sequenceDiagram
    autonumber
    participant Q as Queue trong Redis
    participant W as Worker
    participant SV as Service hết hạn
    participant DB as PostgreSQL

    Q->>W: Nhận job hạ đăng ký
    W->>SV: Xử lý hết hạn
    SV->>DB: BEGIN, khóa và đọc lại đăng ký
    SV->>DB: Đọc Free, thay quyền và đổi gói
    DB-->>SV: Thiếu Free hoặc lỗi ghi
    SV->>DB: ROLLBACK
    Note over SV,DB: Gói, ngày và quyền trước đó được giữ nguyên
    SV-->>W: Throw lỗi
    W-->>Q: Đánh dấu lần xử lý thất bại

    alt Còn lượt thử
        Q->>Q: Chờ exponential backoff
        Q->>W: Giao lại job
        W->>SV: Chạy lại, kiểm tra dữ liệu hiện hành
    else Hết lượt thử
        Q->>Q: Giữ failed job
        Note over Q,W: Ghi log để vận hành sửa nguyên nhân<br/>và retry theo job ID
    end
```

Mặc định đề xuất: tối đa 5 lần thử, exponential backoff bắt đầu 5 giây. Một đăng ký lỗi không ngăn các đăng ký khác được xử lý.

## 4. Database đã commit nhưng xóa cache thất bại

```mermaid
sequenceDiagram
    autonumber
    participant Q as Queue trong Redis
    participant W as Worker
    participant SV as Service hết hạn
    participant DB as PostgreSQL
    participant C as Redis Cache Identity

    Q->>W: Nhận job hạ đăng ký
    W->>SV: Xử lý hết hạn
    SV->>DB: Transaction đổi Free và thay quyền
    DB-->>SV: COMMIT thành công
    SV->>C: Xóa cache identity của tenant
    C-->>SV: Lỗi kết nối
    SV-->>W: Throw lỗi sau commit
    W-->>Q: Failed, chờ retry
    Note over SV,DB: Không đảo ngược dữ liệu đã commit

    Q->>W: Giao lại job sau backoff
    W->>SV: Xử lý lại cùng job
    SV->>DB: Khóa hàng và đọc trạng thái hiện hành
    DB-->>SV: Đã Free hoặc snapshot không còn khớp
    SV->>DB: Kết thúc transaction, không ghi lại
    Note over SV,DB: Không đặt lại started_at<br/>Không ghi đè gói hoặc quyền của kỳ mới
    SV->>DB: Lấy user ID hiện tại theo tenant
    DB-->>SV: Danh sách user ID
    SV->>C: Thử xóa cache identity lần nữa
    C-->>SV: Thành công
    SV-->>W: Skipped, đã dọn cache
    W-->>Q: Completed
```

Worker dừng ngay sau commit nhưng trước khi xác nhận completed cũng cần chạy lại an toàn theo nguyên tắc này.

## 5. Thời hạn thay đổi khi job đang chờ

```mermaid
sequenceDiagram
    autonumber
    participant Q as Queue trong Redis
    participant U as Thao tác cập nhật đăng ký
    participant W as Worker
    participant DB as PostgreSQL

    Note over Q: Job đang chờ, mang snapshot thời hạn cũ
    U->>DB: Khóa hàng, cập nhật thời hạn và updated_at
    DB-->>U: COMMIT
    Q->>W: Giao job cũ
    W->>DB: Khóa hàng, đọc và so khớp snapshot
    DB-->>W: expectedEndedAt hoặc expectedUpdatedAt không khớp
    W->>DB: Kết thúc transaction, không hạ gói
    Note over W,DB: Tiếp tục bước dọn cache của payload hợp lệ
    W-->>Q: Completed với kết quả skipped/stale
    Note over Q,DB: Lần quét sau đánh giá thời hạn mới độc lập
```

Source hiện chưa có API gia hạn Pro sang Pro. Diagram này mô tả cách bảo vệ trước thay đổi thời hạn, không bổ sung API mới.

## Các giới hạn đã thống nhất

- Hạ tự động vẫn chuyển Free khi vượt hạn mức; giữ toàn bộ user và chưa bổ sung chặn thêm user. API hạ thủ công giữ kiểm tra hạn mức hiện có.
- PostgreSQL bảo đảm gói, ngày và quyền cùng thành công hoặc rollback. Redis không tham gia transaction PostgreSQL.
- Xóa cache không xóa session hoặc tự đăng xuất. Auth hiện trả `permissions: {}`; change này chưa triển khai việc thực thi quyền tenant trên mọi API.
- Chu kỳ quét 60 giây không bảo đảm hoàn tất đúng 60 giây khi queue bận hoặc dịch vụ gián đoạn.
- Chi tiết cấu hình, triển khai và phục hồi nằm trong [thiết kế](design.md); yêu cầu hành vi nằm trong [đặc tả](specs/tenant-registration-expiration/spec.md).
