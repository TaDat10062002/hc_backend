# Luồng xác thực request và đồng bộ session

Áp dụng cho mọi API cần đăng nhập (không gắn `@Public()`).

```mermaid
sequenceDiagram
    autonumber
    actor U as Client
    participant S as Session middleware
    participant G as AuthorizationGuard
    participant A as AuthService.resolveIdentity
    participant R as Redis
    participant D as PostgreSQL
    participant C as Controller

    U->>S: Request kèm cookie helpcenter.sid
    S->>R: Đọc session
    R-->>S: Session (userId, tenantId, role, permissions)
    S->>G: Chuyển request

    alt Session không có userId
        G-->>U: 401 AUTH_INVALID_SESSION
    end

    G->>A: resolveIdentity(userId)
    A->>R: GET auth:identity:{userId}

    alt Có cache
        R-->>A: Danh tính đã cache
        alt ID trong cache khác userId
            A-->>U: 401 AUTH_INVALID_SESSION
        end
        Note over A: Không đọc database, không ghi session
    else Không có cache, hoặc đọc cache lỗi
        A->>D: Đọc user, role, tenant, quyền
        D-->>A: Dữ liệu tài khoản
        alt Tài khoản không còn được truy cập
            A-->>U: 401 AUTH_INVALID_SESSION
        else Database lỗi
            A-->>U: 503 AUTHZ_IDENTITY_UNAVAILABLE
        end
        A->>R: SET auth:identity:{userId}, hết hạn sau 60 giây
        Note over A,R: Ghi cache lỗi thì chỉ log cảnh báo
        A->>R: Lưu tenantId, role, permissions vào session
    end

    A-->>G: Danh tính

    alt Thiếu role hoặc quyền
        G-->>U: 403 AUTHZ_ROLE_REQUIRED / AUTHZ_PERMISSION_DENIED
    else Đủ quyền
        G->>C: Cho phép chạy API
        C-->>U: Response
    end
```

## Ghi chú

- Phân quyền dùng danh tính từ `resolveIdentity`. Từ session chỉ lấy `userId`.
- Session được đồng bộ mỗi khi một request đọc lại PostgreSQL, không riêng `/me`.
- `/me` gọi `resolveIdentity` hai lần: một lần ở guard, một lần trong `currentSession`.
- Thay đổi không xóa cache danh tính có hiệu lực chậm nhất sau 60 giây.
- Nếu user đăng nhập trên nhiều thiết bị, chỉ session của request đọc PostgreSQL được đồng bộ.
