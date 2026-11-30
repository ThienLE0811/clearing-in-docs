# ADR 0008 — Modular monolith, một ranh giới HTTP với Mock T24; chưa tách microservice

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-25 (buổi 44, ghi lại quyết định đã triển khai từ buổi 1)
- **Bối cảnh liên quan:** master plan §2, §3.1, §9.2; architecture.md §1.4, §4 (sơ đồ thành phần, R1–R5), §12 (kiến trúc đích giai đoạn 2); ADR 0001 (ranh giới Mock T24), ADR 0009 (giai đoạn 2: Strangler Fig)

## Bối cảnh

Clearing In là dự án học một người làm, mô phỏng một bài toán xử lý điện chuyển tiền đến đủ phức tạp để luyện các chủ đề backend thực chiến: transaction, optimistic locking, idempotency, timeout/circuit breaker, Maker–Checker, hàng đợi sự kiện. Cần chọn kiểu kiến trúc cho giai đoạn 1 (buổi 1–62): một ứng dụng duy nhất hay chia nhỏ thành nhiều service ngay từ đầu.

## Quyết định

1. **Modular monolith**: một ứng dụng Spring Boot duy nhất, chia module theo tính năng (`common`, `auth`, `payment`, `ingest`, `stp`, `corebanking`, `casework`, `repair`, `holding`, `suspense`, `monitoring`, `dashboard`, `report`, `mockt24`). Một lần build, một tiến trình, một database (`clearing-in` với hai schema `clearing` và `t24`).
2. **Ranh giới module được kiểm bằng ArchUnit** (`ArchitectureTest`), không chỉ dựa vào quy ước code review — R1 (không ai ngoài `mockt24` import `mockt24`) đã có; R2, R3, R5 là đề xuất ở architecture.md §4, nên thêm khi còn thời gian.
3. **Ranh giới "giữa các dịch vụ" duy nhất trong giai đoạn 1 là Mock T24** (ADR 0001): `mockt24` chạy chung JVM nhưng chỉ được gọi qua HTTP qua `CoreBankingClient`, có schema riêng, có `SecurityFilterChain` riêng — để các bài học về hệ phân tán (timeout, kết quả không rõ `POSTING_UNKNOWN`, idempotency, circuit breaker Resilience4j) vẫn có ý nghĩa thật, dù chưa cần dựng một hệ nhiều service thật.
4. **Không tách `payment`, `stp`, `casework`** (và ba package dựng trên nó: `repair`, `holding`, `suspense`): cả ba cùng đổi trạng thái điện, ghi `payment_events`, mở/đóng hồ sơ `work_cases` trong cùng transaction (P2, P3) — tách ra sẽ cần saga/outbox/bù trừ để giữ nhất quán, trong khi lợi ích (nhiều nhóm làm độc lập, scale riêng) không áp dụng được cho dự án một người.
5. **Chỉ tách sang microservice ở giai đoạn 2** (từ buổi 63, xem ADR 0009 và architecture.md §12), theo thứ tự ưu tiên những phần đã có ranh giới rõ và lợi ích học tập cao nhất: Mock T24 → `ingest` (qua Kafka) → phần đọc (`dashboard`/`report`, CQRS).

## Phương án đã cân nhắc và loại

**Tách microservice ngay từ giai đoạn 1** (ví dụ: `ingest-service`, `clearing-core`, `t24-service`, `reporting-service` chạy độc lập ngay từ buổi 1).

Bị loại vì:
- Lợi ích chính của microservice — nhiều nhóm làm và deploy độc lập — không áp dụng cho một người học một mình; chi phí vận hành (nhiều DB, service discovery, gateway, tracing phân tán, nhiều pipeline CI) không đổi lại được lợi ích tương xứng.
- Nhất quán dữ liệu giữa các bước (đổi trạng thái điện, ghi event, mở/đóng hồ sơ) nằm rải trên nhiều service ngay từ đầu buộc phải học saga/outbox trước khi nắm vững transaction cục bộ — ngược thứ tự học hợp lý (nên hiểu rõ "trong một transaction, cái gì đúng" trước khi học "làm sao giữ đúng khi không có transaction chung").
- Thời gian học dồn vào hạ tầng phân tán (triển khai, mạng, observability nhiều service) thay vì các chủ đề cốt lõi của bài toán (locking, idempotency, state machine) — lệch trọng tâm 62 buổi đầu.

**Monolith thuần, gọi T24 (mock) bằng cách import thẳng package hoặc đọc thẳng schema, không qua HTTP.**

Bị loại — lý do đã nêu ở ADR 0001: xoá mất ranh giới dịch vụ, các bài học về timeout/circuit breaker/idempotency không còn ý nghĩa, và việc tách `mockt24` ra app riêng ở giai đoạn 2 sẽ phải viết lại toàn bộ chỗ gọi.

## Hệ quả

- **Tích cực:** một lần `docker compose up` + một lần chạy app là đủ để phát triển và test; đổi chéo giữa các module (ví dụ sửa `PaymentStateMachine` rồi chạy lại cả `stp` và `casework`) không cần đồng bộ version giữa nhiều repo/service; `UNIQUE`, `CHECK`, `@Version` ở một DB giữ đúng dữ liệu mà không cần saga.
- **Cần lưu ý:** ArchUnit là tuyến phòng thủ duy nhất giữ ranh giới module không bị xói mòn khi code lớn dần (không có network thật để "ép" ranh giới như giữa hai service thật) — phải chạy trong mọi lần `./mvnw test`, không được bỏ qua hay đánh dấu `@Disabled`.
- Khi tới giai đoạn 2, việc tách sẽ khó nhất ở `work_cases` (một bảng, nhiều "chủ sở hữu" nghiệp vụ Điện về/Treo/Cắt treo — xem ADR 0015 hệ quả) và ở `payment_events`/trạng thái điện (lõi `clearing-core` không tách, theo quyết định ở mục 4) — các phần còn lại (`mockt24`, `ingest`, phần đọc) đã có ranh giới rõ nên tách trước, rẻ hơn.
