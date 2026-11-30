# Câu hỏi còn mở

> Ghi lại chỗ tài liệu/code lệch nhau hoặc hiểu chưa chắc, phát hiện trong lúc đối chiếu `architecture.md` với code — không tự chọn một bên, chờ người học quyết định.

## Buổi 8 — Đối chiếu `architecture.md` §0–§4 và §8.5 với code Sprint 1

**Đã kiểm, khớp — không có vấn đề:**

- §2 (ngữ cảnh), §3 (container): hạ tầng hiện tại (`infra/docker-compose.yml`, profile `core`/`full`; 2 schema `clearing`/`t24` qua Flyway) khớp đúng mô tả.
- §8.5 (bảo mật): JWT HS256, hạn 30 phút (`application.yml: access-token-ttl: 30m`), claim `sub`/`roles`/`fullName` (`JwtTokenProvider`), mật khẩu BCrypt (`PasswordConfig`), Mock T24 dùng `X-Internal-Key` không JWT (`MockT24SecurityConfig` `@Order(1)`), `/actuator/health` công khai còn lại `/actuator/**` chỉ ADMIN (`SecurityConfig`) — tất cả khớp code hiện tại.
- §4 (ranh giới P1/R1): đã có `ArchitectureTest` (ArchUnit) giữ đúng hai rule mô tả trong bảng — khớp.

**Phát hiện lệch, cần người học quyết định:**

1. **`CLAUDE.md` của `clearing-in-backend` §1 (bảng package) đã lỗi thời so với `architecture.md` v1.3 §4.** CLAUDE.md liệt kê package `manual` với `ManualRequest`, `ManualRequestService`, `ManualController` (mô hình "đề xuất" kiểu v3). `architecture.md` hiện hành (dựa trên master plan v4) mô tả mô hình khác: khung hồ sơ `casework` dùng chung cho ba package menu riêng `repair` (Điện về), `holding` (Treo), `suspense` (Cắt treo), với các thành phần `CaseWorkflowService`, `CaseApprovalService`, `RepairCaseService`/`HoldingCaseService`/`SuspenseCaseService`, `CaseTransferService`, `WorkCaseLedger` — không còn "đề xuất" (`ManualRequest`) mà là "hồ sơ" (`WorkCase`) có `assignee`.
   - Chưa ảnh hưởng code hiện tại (package đó chưa viết dòng nào).
   - Cần cập nhật `CLAUDE.md` §1 cho khớp `architecture.md` trước khi bắt đầu sprint casework (quanh buổi 22–32 theo roadmap hiện tại), để không viết nhầm theo tên cũ.
   - Liên quan: đã xử lý trước đó phần mã lỗi `ErrorCode.java` cùng gốc lệch này (bỏ `REQUEST_NOT_FOUND`, `PENDING_REQUEST_EXISTS`, `PAYMENT_NOT_SUSPENDED`; chưa thêm `CASE_*` vì chưa tới sprint).

2. **R2, R3, R5 ở `architecture.md` §4 ghi "Đề xuất" (chưa có rule ArchUnit) chứ không phải đã cưỡng chế** — R1 đã có test, ba rule còn lại hiện chỉ là quy ước review code. Không phải lỗi, nhưng cần nhớ bổ sung ArchUnit cho R2/R3/R5 khi viết `payment`, `stp.posting.PostingExecutor`, và ba package `repair`/`holding`/`suspense` — không thì ranh giới dễ bị phá âm thầm.
