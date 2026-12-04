# ADR 0012 — Tách `ingest-service`, Transactional Outbox (polling), consumer idempotent ở `clearing-core`

- **Trạng thái:** Nháp (buổi 81 — thiết kế ranh giới, sự kiện, luồng và điểm sập; Q1–Q4 đã chốt cùng ngày; buổi 82 — dựng `ingest-service`, xem "Quyết định thêm khi code"). Hoàn thiện và chuyển sang "Đã chấp nhận" ở buổi 90, sau khi code và T34, T35 xanh.
- **Ngày:** 2026-12-03 (buổi 81)
- **Bối cảnh liên quan:** architecture.md §6.2, §8.3, §10 (K2), §12; ADR 0005 (chống trùng bằng `UNIQUE`), ADR 0006 (ack sau commit), ADR 0009 (thứ tự tách), ADR 0010 (khóa nội bộ T24), ADR 0011 (gateway); master plan P3, P4, P6, P7, §5.1–5.3, §6.7; roadmap buổi 81–90 (Sprint 10); schema sự kiện `contracts/events/payment-received.v1.schema.json` (repo backend — chuyển từ `docs/events/` ở buổi 82)

## Bối cảnh

Hiện tại (`microservices` sau Sprint 9) việc nhận điện nằm trong `clearing-app`:

- `SimulatorController` → `MessageIngestGateway` → `IngestService.receive`: parse theo kênh (`ParserRegistry`), chặn trùng sớm bằng Redis (`IngestIdempotencyGuard`), TX1 ghi `incoming_payments` ở `RECEIVED` (`UNIQUE (channel, source_ref)`), rồi `PaymentReceivedEvent` `AFTER_COMMIT` + `@Async` kích STP.
- Chế độ `kafka` (Sprint 5): Simulator publish bản tin **gốc** lên `clearing.incoming.raw`; `IncomingMessageConsumer` gọi cùng `IngestService.receive`, ack sau khi TX1 commit (ADR 0006); bản tin hỏng vào `clearing.incoming.raw.DLT`.
- Nợ K2: sập ngay sau commit TX1 thì sự kiện kích STP bị mất; `RecoveryJob` quét điện `RECEIVED` quá 1 phút để đẩy lại.

§12 và ADR 0009 chọn `ingest-service` là service thứ ba được tách. Lý do: tách phần nhận tải đầu vào (parse, chống trùng, chịu đột biến từ kênh) khỏi phần đổi trạng thái tiền, và để `clearing-core` tạm dừng (deploy, sự cố) mà kênh vẫn gửi điện vào được.

Tách ra thì "ghi DB" và "gửi sự kiện cho core" thành hai hệ thống khác nhau (`ingestdb` và Kafka). Không có transaction chung, nên phải chọn cách để **không mất** và **không nhân đôi** điện khi sập ở giữa — đó là câu hỏi chính của ADR này.

## Quyết định (nháp)

### 1. Ranh giới: ai sở hữu gì

| | `ingest-service` (:8070, `ingestdb`) | `clearing-core` (`clearing-app`, `coredb` = `clearing_in`) |
|---|---|---|
| Sở hữu | **Bản tin gốc** (`received_messages`), parse 4 kênh, chống trùng **lần đầu**, Simulator, `outbox` | **Điện** (`incoming_payments`) từ lúc nhận sự kiện: STP, Điện về, Treo, Cắt treo, retry, inquiry, Monitoring, `payment_events` |
| Code chuyển sang | `ingest.parser.*` (4 parser, `ParserRegistry`, `ChannelMessageFormatter`), `ingest.simulator.*`, `IngestIdempotencyGuard` (Redis), consumer `clearing.incoming.raw` + DLT của nó | Giữ `payment`, `stp`, `casework`… Bỏ `IngestService` cũ (buổi 84), thay bằng consumer `clearing.payments.received` |
| Chống trùng | `UNIQUE (channel, source_ref)` trên `received_messages` — chặn kênh gửi lặp ngay ở cửa | `UNIQUE (channel, source_ref)` (`uq_payment_source`) **giữ nguyên** — chốt chặn cuối, vì giao nhận Kafka là at-least-once (P4) |
| Sinh `posting_ref` | Không | Có — `{channel}-{sourceRef}` như cũ. Tiền và ref là việc của core (P8) |
| Bản tin hỏng (parse lỗi) | Trả lỗi ngay cho bên gửi (REST) hoặc đẩy vào `clearing.incoming.raw.DLT` (Kafka) — **không bao giờ** lên `clearing.payments.received` | Không thấy bản tin hỏng. Sự kiện sai schema → `clearing.payments.received.DLT` (buổi 85) |
| Gọi ra ngoài | `t24-service` (chỉ đọc danh sách TK cho Simulator, khóa nội bộ riêng — Q1) | `t24-service` như cũ |

`clearing-core` **không gọi** `ingest-service` đồng bộ để làm nghiệp vụ, và ngược lại. Chỉ nói chuyện qua sự kiện. Gateway route `/api/simulator/**` sang `ingest-service` (buổi 82); mọi `/api/**` khác vẫn về core.

### 2. Sự kiện `PaymentReceived`

| Mục | Giá trị | Lý do |
|---|---|---|
| Topic | `clearing.payments.received` (3 partition như các topic hiện có), DLT `clearing.payments.received.DLT` | Tên theo §12.2. Khác `clearing.incoming.raw`: topic mới chở điện **đã chuẩn hóa**, không phải bản tin gốc |
| Key | `{channel}:{sourceRef}` | Cùng một điện luôn vào cùng partition nên bản gửi lặp đi đúng thứ tự với bản gốc. Thứ tự giữa các điện khác nhau không quan trọng (mỗi điện độc lập, buổi 85) |
| Value | JSON theo `contracts/events/payment-received.v1.schema.json` (repo backend — chuyển từ `docs/events/` ở buổi 82) (ví dụ: `payment-received.v1.example.json`) | |
| Header | `X-Correlation-Id`, `traceparent` / `baggage` (Micrometer observation như buổi 65), `eventType`, `eventVersion` | Nối log và trace ingest → Kafka → core; đọc được loại / phiên bản mà không cần parse thân |

Thân sự kiện có hai phần:

- **Phong bì:** `eventId` (UUID sinh **một lần** khi ghi dòng outbox, gửi lại vẫn giữ nguyên), `eventType = PaymentReceived`, `eventVersion = 1`, `occurredAt` (lúc ingest commit), `producer`, `correlationId`.
- **`payment`:** `receivedMessageId`, `channel`, `sourceRef`, `valueDate`, `sender*`, `receiverAccount`, `receiverName`, `amount` (**chuỗi**, ≤ 15 chữ số nguyên + 4 chữ số lẻ, > 0 — P6), `currency`, `content`, `rawMessage`.

Quy tắc phiên bản:

- Thêm trường **tùy chọn** thì giữ `eventVersion = 1`; consumer phải bỏ qua trường lạ (schema để `additionalProperties: true`).
- Bỏ trường, đổi kiểu, đổi nghĩa thì tăng `eventVersion`. Producer phát song song hai phiên bản (hoặc topic mới) tới khi consumer cũ nâng cấp xong (buổi 85).

**Vì sao chở `rawMessage` trong sự kiện:** `incoming_payments.raw_message` đang `NOT NULL` và drawer chi tiết điện hiển thị bản tin gốc. Bản tin gốc bất biến, nên core giữ bản sao không bao giờ lệch. Nếu không chở, core phải gọi đồng bộ sang ingest mỗi lần mở drawer — tạo phụ thuộc lúc chạy mà §12.2 muốn tránh. Bản tin cỡ vài trăm byte đến vài KB, không đáng kể với Kafka.

**Vì sao chống trùng ở core theo `(channel, sourceRef)`, không theo `eventId`:** tác dụng duy nhất của sự kiện là tạo một dòng `incoming_payments`, và dòng đó đã có khóa nghiệp vụ tự nhiên với `UNIQUE`. Khóa này bắt được cả bản gửi lặp của relay (cùng `eventId`) lẫn trường hợp hiếm hai sự kiện khác `eventId` cho cùng một điện (ví dụ `ingestdb` khôi phục từ backup). Bảng "inbox" riêng theo `eventId` sẽ là chốt chặn thứ hai yếu hơn khóa đã có. `eventId` vẫn ghi vào log và `payment_events.detail` để lần vết.

**Thời điểm:** `received_at` của core **giữ nghĩa "lúc core ghi điện"**, vì `RecoveryJob` dùng nó để nhận ra điện kẹt `RECEIVED` trong core. Nếu thay bằng `occurredAt` của ingest, Kafka tồn đọng vài phút là `RecoveryJob` đẩy STP lần hai ngay khi điện vừa vào. Đề xuất cột mới `ingest_received_at` (migration V11 của core, buổi 84) lưu `occurredAt`, cho timeline "nhận ở ingest" / "vào core" ở buổi 88.

### 3. Transactional Outbox, relay kiểu polling

Trong **cùng một transaction** ở `ingestdb`: ghi `received_messages` và một dòng `outbox` chứa sẵn topic, key, thân sự kiện, header. Một `OutboxRelay` (scheduler) đọc các dòng chưa gửi bằng `FOR UPDATE SKIP LOCKED`, publish lên Kafka (`acks=all`, idempotent producer), **đợi Kafka xác nhận**, rồi mới đánh dấu `published_at`. Kafka lỗi thì để nguyên, thử lại theo backoff.

Hệ quả là giao nhận **at-least-once**: không mất (dòng outbox còn đó tới khi gửi được), nhưng có thể gửi lặp — consumer ở core phải idempotent (Quyết định 4).

Cột đề xuất cho `outbox` (người học tự viết migration ở buổi 83): `id`, `event_id` (`UUID`, `UNIQUE`), `aggregate_type`, `aggregate_id` (= `received_messages.id`), `event_type`, `event_version`, `topic`, `message_key`, `payload` (`JSONB`), `headers` (`JSONB`), `created_at`, `published_at` (`NULL` = chưa gửi), `attempts`, `last_error`, cùng index một phần `WHERE published_at IS NULL`.

### 4. Consumer ở `clearing-core`: idempotent, ack sau commit

Đọc `clearing.payments.received`, ánh xạ sang `IncomingPayment` (tạo `posting_ref`, `RECEIVED` qua `PaymentStateMachine.recordReceived` — P3), commit, **rồi mới ack** (ADR 0006). Gặp vi phạm `uq_payment_source` thì coi như đã xử lý và ack: không tạo điện, không sinh event. STP chạy như cũ (`AFTER_COMMIT` + `@Async`, `RecoveryJob` vẫn là lưới an toàn cho K2).

## Luồng thành công

```mermaid
sequenceDiagram
    autonumber
    participant CH as Kênh / Simulator
    participant GW as gateway
    participant ING as ingest-service
    participant IDB as ingestdb
    participant RL as OutboxRelay
    participant K as Kafka<br/>clearing.payments.received
    participant CORE as clearing-core consumer
    participant CDB as coredb
    participant STP as StpService

    CH->>GW: POST /api/simulator/messages
    GW->>ING: chuyển tiếp (JWT đã xác thực)
    ING->>ING: parse theo kênh, chặn sớm Redis
    ING->>IDB: TX: INSERT received_messages + INSERT outbox
    IDB-->>ING: commit
    ING-->>CH: 201 {receivedMessageId, channel, sourceRef}
    loop mỗi vài trăm ms
        RL->>IDB: SELECT … WHERE published_at IS NULL FOR UPDATE SKIP LOCKED
        RL->>K: publish (key channel:sourceRef, acks=all)
        K-->>RL: ack
        RL->>IDB: UPDATE outbox SET published_at = now()
    end
    K->>CORE: record
    CORE->>CDB: TX: INSERT incoming_payments RECEIVED + payment_events
    CDB-->>CORE: commit
    CORE->>K: ack (commit offset)
    CORE-->>STP: AFTER_COMMIT, @Async
    STP->>STP: validation → T24 → POSTED_SUCCESS / HOLDING / REPAIR
```

Điểm khác với hiện tại mà người dùng thấy được: Simulator **không còn trả `paymentId`**, vì lúc trả lời điện chưa tới core. Điện xuất hiện ở danh sách sau một khoảng trễ (thường dưới 1 giây; Kafka hoặc core chậm thì lâu hơn). Buổi 88 xử lý phần giao diện.

## Các điểm sập và vì sao không mất, không trùng

```mermaid
flowchart TB
    S1["① Sập TRƯỚC khi TX ingest commit"] --> R1["Không có gì được ghi.<br/>Bên gửi nhận lỗi / timeout → gửi lại.<br/>Không mất (bên gửi giữ bản tin), không trùng"]
    S2["② Sập SAU commit, TRƯỚC khi relay publish"] --> R2["Dòng outbox published_at IS NULL còn trong ingestdb.<br/>Relay chạy lại khi ingest lên → publish.<br/>Không mất — T34"]
    S3["③ Relay publish xong, Kafka đã ack,<br/>sập TRƯỚC khi ghi published_at"] --> R3["Relay publish lại CÙNG eventId.<br/>Core gặp uq_payment_source → ack, không tạo điện.<br/>Không trùng — T35"]
    S4["④ Kafka sập / chậm"] --> R4["Ingest vẫn nhận và commit; outbox tồn đọng,<br/>relay backoff. Kafka lên thì gửi bù.<br/>Backlog hiện trên Monitoring (buổi 87)"]
    S5["⑤ Core commit điện, sập TRƯỚC khi ack"] --> R5["Kafka giao lại → uq_payment_source → ack.<br/>Không trùng (cơ chế buổi 55, ADR 0006)"]
    S6["⑥ Core sập TRƯỚC khi commit"] --> R6["Offset chưa commit → Kafka giao lại → xử lý bình thường.<br/>Không mất"]
    S7["⑦ Core commit, sập TRƯỚC khi STP chạy"] --> R7["Điện kẹt RECEIVED → RecoveryJob quét sau 1 phút (K2).<br/>Không mất"]
    S8["⑧ Bên gửi timeout nhưng ingest ĐÃ commit,<br/>gửi lại cùng (channel, sourceRef)"] --> R8["received_messages UNIQUE → trả lại bản ghi cũ,<br/>không ghi outbox mới. Không trùng"]
    S9["⑨ Sự kiện sai schema / không đọc được"] --> R9["Core đẩy vào clearing.payments.received.DLT,<br/>không chặn partition (buổi 85)"]
```

Tóm lại theo lớp:

- **Không mất** nhờ: bên gửi tự gửi lại khi chưa có xác nhận (①); outbox nằm cùng transaction với bản tin (②, ④); Kafka chỉ coi là đã đọc sau khi core commit (⑤, ⑥); `RecoveryJob` (⑦).
- **Không trùng** nhờ: `UNIQUE` ở `received_messages` (⑧); `UNIQUE` ở `incoming_payments` cho mọi bản gửi lặp sau đó (③, ⑤). Tiền thì thêm idempotency theo `posting_ref` ở T24 như cũ (§8.3).

## Câu hỏi đã chốt (người học, 03/12/2026 — theo phương án đề xuất)

| # | Quyết định |
|---|---|
| Q1 | `ingest-service` gọi `t24-service` chỉ đọc danh sách TK, bằng **khóa nội bộ riêng theo caller**; chưa OAuth2. Ghi bổ sung ở ADR 0010 (mục "Bổ sung — buổi 81") |
| Q2 | Simulator trả `{receivedMessageId, channel, sourceRef, duplicate}`, không còn `paymentId`. Frontend sửa kiểu trong `simulator-api.ts` và dữ liệu mẫu ở spec; system test tra điện theo `sourceRef` và chờ (Awaitility) |
| Q3 | Consumer `clearing.incoming.raw` và DLT của nó chuyển sang `ingest-service`; core không đọc topic bản tin gốc nữa |
| Q4 | Redis chặn trùng sớm `idem:*` (`IngestIdempotencyGuard`) chuyển sang `ingest-service`; core chỉ giữ `uq_payment_source` |

Phần dưới giữ lại các phương án để biết vì sao chọn như vậy.

**Q1. Simulator cần danh sách TK từ T24 — `ingest-service` có được gọi `t24-service` không?** `SimulatorService` hiện dùng `CoreBankingClient.listAccounts()` (`GET /mock-t24/api/admin/accounts`) để chọn TK hợp lệ / khóa / đóng cho từng kịch bản. Chuyển Simulator sang ingest thì ingest thành **caller nội bộ thứ hai** của T24 — đúng điều kiện ADR 0010 ghi để xem lại `X-Internal-Key` tĩnh.

- **(a) Đề xuất:** ingest gọi `t24-service` chỉ đọc, bằng một khóa nội bộ **riêng** (`t24-service` nhận tập khóa theo caller, ghi log được ai gọi). Chưa cần OAuth2: vẫn mạng tin cậy, quyền gần như như nhau. Ghi bổ sung vào ADR 0010.
- (b) Simulator dựng TK từ danh sách cấu hình tĩnh trong ingest. Không gọi T24, nhưng lệch dữ liệu khi T24 seed đổi, và kịch bản `ACC_LOCKED` sai nếu ai đó khóa / mở TK trên Monitoring.
- (c) Giữ Simulator ở core, chỉ chuyển parse + chống trùng sang ingest. Trái roadmap buổi 82 và để core vẫn ôm việc đầu vào.

**Q2. Simulator trả gì khi không còn `paymentId`?** Đề xuất trả `{receivedMessageId, channel, sourceRef, duplicate}`. Frontend (`simulator-api.ts`) và system test (`ValidPaymentSystemTest` đang `assertThat(paymentId).isNotNull()`) đổi sang tra điện bằng `sourceRef` qua `GET /api/payments?sourceRef=` kèm chờ (Awaitility). Chế độ `kafka` của Sprint 5 vốn đã trả `paymentId = null`. Phía frontend, `simulator-api.ts` khai `paymentId: number` (không cho `null`). *Đính chính ở buổi 82:* nháp buổi 81 ghi "component modal không dùng trường này" là **sai** — `simulator-modal.html` có dùng (`Đã bắn điện #paymentId` và nút "Xem chi tiết" mở drawer điện). Buổi 82 đã sửa: hiện `Đã nhận bản tin #receivedMessageId` kèm cờ trùng, bỏ nút "Xem chi tiết" (và output `openPayment` ở `payment-list`), nhắc tìm điện theo mã tham chiếu.

**Q3. `clearing.incoming.raw` (Sprint 5) đi đâu?** Đề xuất chuyển consumer và DLT của topic này sang ingest-service: kênh "gửi qua Kafka" vào thẳng cửa ingest, rồi đi chung đường outbox như REST. Core không còn đọc topic bản tin gốc.

**Q4. Redis chặn sớm (`idem:*`) ở đâu?** Đề xuất chuyển sang ingest (là "chống trùng lần đầu"), core bỏ. Core chỉ còn `UNIQUE` là đủ, vì trùng ở core chỉ xảy ra khi relay gửi lặp — hiếm, không cần tăng tốc.

## Phương án đã cân nhắc và loại (nháp)

**Publish thẳng lên Kafka sau khi commit DB (không outbox).** Loại. Sập giữa "commit" và "publish" là mất điện vĩnh viễn: DB nói đã nhận, core không bao giờ biết. Đây đúng là K2 nhưng ở biên giới giữa hai service, nơi không còn `RecoveryJob` nào quét chéo được. Buổi 86 thử tạm bỏ outbox để thấy tận mắt.

**Publish lên Kafka trước, ghi DB sau.** Loại. Sập giữa hai bước thì core có điện mà ingest không có bản tin gốc, và bên gửi lặp lại sẽ được ingest nhận như điện mới.

**Debezium (CDC đọc WAL của `ingestdb`).** Chưa chọn — so sánh đầy đủ ở buổi 83. Hướng nghiêng về polling: không thêm Kafka Connect / Debezium để vận hành, dễ hiểu và dễ test hộp đen. Đổi lại độ trễ cao hơn (chu kỳ poll) và DB chịu thêm câu quét định kỳ — chấp nhận với tải học tập.

**Inbox theo `eventId` ở core.** Loại, xem Quyết định 2: khóa nghiệp vụ `(channel, source_ref)` đã là inbox tự nhiên và mạnh hơn.

**Core gọi đồng bộ `GET ingest/messages/{id}` để lấy bản tin gốc.** Loại, xem lý do chở `rawMessage`.

## Quyết định thêm khi code (buổi 82)

- **Phân quyền ở `ingest-service` dựa trên claim `roles` của token**, không nạp từ DB như `clearing-app` (ADR 0011, Quyết định 2). Lý do: ingest không có bảng người dùng và không được đọc DB của core. Token ký bằng khóa riêng chỉ `clearing-app` giữ nên claim không giả được. Đổi lại, thu hồi vai trò có hiệu lực ở ingest chậm tối đa bằng hạn token (30 phút) — chấp nhận với Simulator. Gateway vẫn là lớp 1, ingest tự xác thực lại JWT qua JWKS là lớp 2 (`IngestSecurityConfig`).
- **Strangler Fig, chưa cắt hẳn:** buổi 82 đưa `/api/simulator/**` ở gateway sang ingest (biến `INGEST_SERVICE_URL`). Nhưng đường ingest → Kafka → core chưa xong (buổi 83–84), nên trong giai đoạn này điện bắn qua Simulator mới chỉ nằm ở `ingestdb`. Riêng `system-tests` đặt `INGEST_SERVICE_URL=http://app:8080` để vẫn dùng Simulator cũ ở core cho tới khi nối xong. Code nhận điện cũ ở core (`IngestService`, parser, Simulator) giữ nguyên tới buổi 84 mới gỡ.
- **`ingest-service` phụ thuộc module `common`** nhưng chỉ nạp có chọn lọc (`CommonBeansConfig`): lấy ProblemDetail, `X-Correlation-Id`, `Clock`, Jackson tiền dạng chuỗi, DLT Kafka; bỏ cấu hình riêng của core (`clearing.stp`, `clearing.retry`, `clearing.casework`, cache, ShedLock, executor STP).
- **Schema sự kiện chuyển vào repo backend** (`contracts/events/`) để thay đổi schema đi cùng commit với code sinh và đọc sự kiện.

## Hệ quả (nháp)

- **Nhất quán trễ ở luồng nhận điện:** bắn xong điện chưa có ngay ở core. Giao diện phải hiển thị "đã nhận, đang chuyển" (buổi 88). System test phải chờ thay vì đọc ngay.
- **Thêm thành phần phải theo dõi:** backlog outbox, consumer lag của group core (buổi 87).
- **Hai `UNIQUE` cùng một khóa ở hai DB** — có chủ ý (§12.3), không phải dư thừa: mỗi cái chặn một loại trùng khác nhau.
- K2 vẫn còn **bên trong core** (giữa commit điện và kích STP). Outbox cho `payment_events` → reporting là việc của Sprint 11 (ADR 0013).
- Deploy core không còn làm kênh gửi điện thất bại: ingest vẫn nhận, Kafka giữ sự kiện tới khi core lên lại.

## Kiểm chứng (dự kiến)

| Điều kiểm | Test | Buổi |
|---|---|---|
| Parser 4 kênh chạy ở service mới | Test parser chuyển sang `ingest-service` | 82 |
| Publish đúng 1 lần khi bình thường | Test relay | 83 |
| Simulator → ingest → Kafka → core → `POSTED_SUCCESS`; trùng ở core → ack, không tạo điện | T1, T2 hộp đen | 84 |
| Sự kiện hỏng vào DLT, không chặn partition; thêm trường tùy chọn mà consumer cũ vẫn chạy | Test consumer | 85 |
| Sập sau commit, trước publish → điện vẫn tới core | **T34** | 86 |
| Relay publish lặp cùng sự kiện → 1 điện, 1 bút toán | **T35** | 86 |
| Sự kiện mẫu khớp schema; sự kiện producer sinh ra khớp schema | Kiểm tra JSON Schema (đề xuất thêm ở buổi 83 hoặc 85) | 83/85 |
