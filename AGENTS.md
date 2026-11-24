# Quy tắc làm việc

- Đây là backend của hệ thống Helpcenter. Khi triển khai, cần giữ kiến trúc và cách tổ chức hiện có của dự án.
- Không thay đổi business logic hoặc hành vi nghiệp vụ của hệ thống. Đây là yêu cầu bắt buộc.
- Viết code đơn giản, rõ ràng, dễ đọc và dễ bảo trì cho cả người và AI.
- Thư mục gốc của mỗi module chỉ chứa bốn file chính: `*.module.ts`, `*.controller.ts`, `*.service.ts` và `*.repository.ts`. Đặt các file `*.spec.ts` trong thư mục `test/` của module; DTO, service phụ, helper, mã lỗi và tài liệu đặt trong các thư mục con phù hợp.
- Mỗi DTO là một đơn vị riêng: mỗi file `dto/<ten-dto>.dto.ts` chỉ chứa một class DTO. Tách DTO khỏi controller, service, repository và các file DTO tổng hợp; import trực tiếp từ file DTO tương ứng.
- Chỉ dùng thư viện hoặc framework đã có trong dự án. Nếu yêu cầu cần thư viện/framework mới mà chưa rõ nên dùng loại nào, hãy hỏi người dùng trước; không tự chọn hoặc tự triển khai thay thế.
- Không over-engineer: chỉ làm phần cần thiết cho yêu cầu, tránh thêm lớp, abstraction, dependency hoặc chức năng không cần thiết.
- Dự án có thể được mở rộng để tích hợp chatbot AI trong tương lai. Hãy giữ code có cấu trúc dễ mở rộng và ranh giới module rõ ràng khi điều đó phù hợp với yêu cầu hiện tại; không tự thêm chatbot, tích hợp AI, dependency hay kiến trúc phục vụ AI khi chưa được yêu cầu cụ thể.
- Mọi thay đổi liên quan đến chatbot AI phải giữ nguyên business logic hiện có. Nếu chưa rõ yêu cầu, cách tích hợp, thư viện hoặc framework cần dùng, hãy hỏi người dùng trước khi triển khai.
- Khi dùng openspecs phải tạo artifact bằng tiếng việt hết nhé
