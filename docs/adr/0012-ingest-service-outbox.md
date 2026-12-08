# ADR 0012 — Tách `ingest-service`, Transactional Outbox (polling), consumer idempotent ở `clearing-core`

- **Trạng thái:** Đã chấp nhận (buổi 90 — hoàn thiện Sprint 10; nháp từ buổi 81, code và kiểm chứng qua buổi 82–89)
- **Ngày:** 2026-12-08 (buổi 90; nháp 2026-12-03 ở buổi 81)
- **Bối cảnh liên quan:** architecture.md §6.2, §8.3, §10 (K2), §12; ADR 0005 (chống trùng bằng `UNIQUE`), ADR 0006 (ack sau commit), ADR 0009 (thứ tự tách), ADR 0010 (khóa nội bộ T24), ADR 0011 (gateway); master plan P3, P4, P6, P7, §5.1–5.3, §6.7; roadmap buổi 81–90 (Sprint 10); schema sự kiện `contracts/events/payment-received.v1.schema.json` (repo backend — chuyển từ `docs/events/` ở buổi 82)

## Bối cảnh

Hiện tại (`microservices` sau Sprint 9) việc nhận điện nằm trong `clearing-app`:

- `SimulatorController` → `MessageIngestGateway` → `IngestService.receive`: parse theo kênh (`ParserRegistry`), chặn trùng sớm bằng Redis (`IngestIdempotencyGuard`), TX1 ghi `incoming_payments` ở `RECEIVED` (`UNIQUE (channel, source_ref)`), rồi `PaymentReceivedEvent` `AFTER_COMMIT` + `@Async` kích STP.
- Chế độ `kafka` (Sprint 5): Simulator publish bản tin **gốc** lên `clearing.incoming.raw`; `IncomingMessageConsumer` gọi cùng `IngestService.receive`, ack sau khi TX1 commit (ADR 0006); bản tin hỏng vào `clearing.incoming.raw.DLT`.
- Nợ K2: sập ngay sau commit TX1 thì sự kiện kích STP bị mất; `RecoveryJob` quét điện `RECEIVED` quá 1 phút để đẩy lại.

§12 và ADR 0009 chọn `ingest-service` là service thứ ba được tách. Lý do: tách phần nhận tải đầu vào (parse, chống trùng, chịu đột biến từ kênh) khỏi phần đổi trạng thái tiền, và để `clearing-core` tạm dừng (deploy, sự cố) mà kênh vẫn gửi điện vào được.

Tách ra thì "ghi DB" và "gửi sự kiện cho core" thành hai hệ thống khác nhau (`ingestdb` và Kafka). Không có transaction chung, nên phải chọn cách để **không mất** và **không nhân đôi** điện khi sập ở giữa — đó là câu hỏi chính của ADR này.

## Quyết định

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
- Bỏ trường, đổi kiểu, đổi nghĩa thì tăng `eventVersion`. Phiên bản mới đi trên **topic mới**; producer phát song song hai topic tới khi consumer cũ nâng cấp xong (chốt ở buổi 85, xem mục 5.3).

**Vì sao chở `rawMessage` trong sự kiện:** `incoming_payments.raw_message` đang `NOT NULL` và drawer chi tiết điện hiển thị bản tin gốc. Bản tin gốc bất biến, nên core giữ bản sao không bao giờ lệch. Nếu không chở, core phải gọi đồng bộ sang ingest mỗi lần mở drawer — tạo phụ thuộc lúc chạy mà §12.2 muốn tránh. Bản tin cỡ vài trăm byte đến vài KB, không đáng kể với Kafka.

**Vì sao chống trùng ở core theo `(channel, sourceRef)`, không theo `eventId`:** tác dụng duy nhất của sự kiện là tạo một dòng `incoming_payments`, và dòng đó đã có khóa nghiệp vụ tự nhiên với `UNIQUE`. Khóa này bắt được cả bản gửi lặp của relay (cùng `eventId`) lẫn trường hợp hiếm hai sự kiện khác `eventId` cho cùng một điện (ví dụ `ingestdb` khôi phục từ backup). Bảng "inbox" riêng theo `eventId` sẽ là chốt chặn thứ hai yếu hơn khóa đã có. `eventId` vẫn ghi vào log và `payment_events.detail` để lần vết.

**Thời điểm:** `received_at` của core **giữ nghĩa "lúc core ghi điện"**, vì `RecoveryJob` dùng nó để nhận ra điện kẹt `RECEIVED` trong core. Nếu thay bằng `occurredAt` của ingest, Kafka tồn đọng vài phút là `RecoveryJob` đẩy STP lần hai ngay khi điện vừa vào. Cột `ingest_received_at` (migration `V11__ingest_received_at.sql` của core, buổi 88) lưu `occurredAt`, phục vụ hiển thị 2 mốc "Nhận ở ingest" và "Vào core" trên timeline của drawer chi tiết.

### 3. Transactional Outbox, relay kiểu polling

Trong **cùng một transaction** ở `ingestdb`: ghi `received_messages` và một dòng `outbox` chứa sẵn topic, key, thân sự kiện, header. Một `OutboxRelay` (scheduler) đọc các dòng chưa gửi bằng `FOR UPDATE SKIP LOCKED`, publish lên Kafka (`acks=all`, idempotent producer), **đợi Kafka xác nhận**, rồi mới đánh dấu `published_at`. Kafka lỗi thì để nguyên, thử lại theo backoff.

Hệ quả là giao nhận **at-least-once**: không mất (dòng outbox còn đó tới khi gửi được), nhưng có thể gửi lặp — consumer ở core phải idempotent (Quyết định 4).

Cột `outbox` (migration `V2__outbox.sql`, buổi 83, bỏ qua chế độ học theo yêu cầu người học): `id`, `event_id` (`UUID`, `UNIQUE`), `aggregate_type`, `aggregate_id` (= `received_messages.id`), `event_type`, `event_version`, `topic`, `message_key`, `payload` (`JSONB`), `headers` (`JSONB`), `created_at`, `published_at` (`NULL` = chưa gửi), `attempts`, `last_error`, cùng index một phần `WHERE published_at IS NULL`. Mã: `outbox.OutboxMessage` (entity), `OutboxMessageRepository` (`findUnpublishedForUpdate`, native query `FOR UPDATE SKIP LOCKED`), `PaymentReceivedEventFactory` (dựng sự kiện khớp `contracts/events/payment-received.v1.schema.json` ngay khi ghi dòng outbox — `eventId` sinh ở đây, không đổi khi gửi lại), `OutboxRelay` (`@Scheduled`, `clearing.outbox.relay.fixed-delay` mặc định 500ms) — gọi từ `MessageReceiveService.insert` qua `OutboxMessageWriter` (cửa ngõ public duy nhất của package `outbox`), trong **cùng** transaction `REQUIRES_NEW` với `received_messages`. Một instance duy nhất (chưa có ShedLock — khác `RetryJob`/`RecoveryJob` ở clearing-app).

### 4. Consumer ở `clearing-core`: idempotent, ack sau commit

Đọc `clearing.payments.received`, ánh xạ sang `IncomingPayment` (tạo `posting_ref`, `RECEIVED` qua `PaymentStateMachine.recordReceived` — P3), commit, **rồi mới ack** (ADR 0006). Gặp vi phạm `uq_payment_source` thì coi như đã xử lý và ack: không tạo điện, không sinh event. STP chạy như cũ (`AFTER_COMMIT` + `@Async`, `RecoveryJob` vẫn là lưới an toàn cho K2).

### 5. Thứ tự, poison message, phiên bản sự kiện (buổi 85)

#### 5.1 Partition và song song

- **Key `{channel}:{sourceRef}`** → partitioner mặc định của Kafka băm key, nên mọi bản của **cùng một điện** (bản gốc, bản relay gửi lặp — ③ ở sơ đồ điểm sập) luôn vào cùng một partition. Mỗi partition chỉ một thread của consumer group đọc, theo đúng thứ tự offset ⇒ bản lặp luôn tới **sau** bản gốc, nên ở điều kiện bình thường `uq_payment_source` chỉ phải chặn chứ không phải phân xử hai thread đua nhau. Khi rebalance (đổi chủ partition giữa chừng), một bản có thể được giao lại cho thread khác — lúc đó `UNIQUE` vẫn là chốt cuối (P4), không cần khóa nào thêm.
- **Concurrency = số partition = 3** (`spring.kafka.listener.concurrency`, topic tạo 3 partition ở `kafka-init`). Thread nhiều hơn partition thì thread thừa ngồi không; muốn song song hơn thì tăng partition, và đổi số partition sẽ đổi ánh xạ key → partition (chỉ an toàn vì thứ tự giữa các điện không quan trọng, xem dưới).
- **Vì sao thứ tự giữa các điện khác nhau không quan trọng:** xử lý một sự kiện chỉ tạo **một** dòng `incoming_payments` của chính điện đó. STP của một điện không đọc trạng thái của điện khác; hạch toán ghi Có mỗi điện là một bút toán riêng có `posting_ref` riêng (P8), và Mock T24 khóa số dư theo từng TK (§4) — hai điện cùng TK khách hàng về theo thứ tự nào thì số dư cuối vẫn bằng tổng (T5). Không có quy tắc nghiệp vụ nào kiểu "điện A phải ghi Có trước điện B". Thứ tự nhận ở ngân hàng thật cũng không đảm bảo giữa các kênh (CITAD, VCB, BIDV đến độc lập), nên hệ thống vốn không được dựa vào nó.
- Không cần key cho thứ tự **bên trong** một điện ngoài bản gốc / bản lặp: mọi bước sau (STP, Treo, Cắt treo…) không đi qua topic này nữa.

#### 5.2 Poison message → DLT phía core

- `KafkaErrorHandlingConfig` (module `common`, buổi 56) gắn cho **mọi** listener: lỗi `NonRetryableException` → đưa thẳng vào `{topic}.DLT` (giữ nguyên key, value, header + header `kafka_dlt-*` ghi nguyên nhân); lỗi khác thử lại 2 lần cách 1 giây rồi mới vào DLT. Sau khi đưa vào DLT, error handler commit offset của bản hỏng ⇒ consumer đi tiếp bản kế **trên cùng partition**. Đó là lý do "poison message không chặn consumer": một bản hỏng giữ partition của nó tối đa bằng thời gian thử lại (≈ 2 giây với lỗi lạ, gần 0 với lỗi đã phân loại), không vô hạn.
- `PaymentReceivedConsumer` ném `PaymentEventParseException` (`NonRetryableException`) cho: thân rỗng / không phải JSON, thiếu trường bắt buộc, `eventType` sai, `eventVersion ≠ 1`, `channel` lạ, tiền không phải số / ≤ 0, **và từ buổi 85**: trường vượt `maxLength` của schema (cũng là độ dài cột `incoming_payments`) và tiền vượt `NUMERIC(19,4)`. Trước buổi 85 hai lỗi sau đi tới `INSERT` rồi vỡ với `DataIntegrityViolationException` — không phân biệt được với lỗi DB tạm thời nên bị thử lại 2 lần vô ích trước khi vào DLT.
- Value deserializer là `StringDeserializer` (không bao giờ ném lỗi), parse JSON làm trong listener. Nếu dùng `JsonDeserializer` của Spring Kafka thì bản tin không đọc được sẽ ném lỗi **trước** khi tới listener và bị poll lại vô hạn — muốn dùng thì phải bọc `ErrorHandlingDeserializer`. Giữ cách hiện tại để mọi lỗi đều đi qua một chỗ phân loại.
- **Cảnh báo Monitoring:** DLT không có ai đọc, nên nếu không hiện ra thì một điện hỏng sẽ "biến mất" lặng lẽ giữa ingest và core (ingest đã nhận, core không có). `KafkaLagService` đọc thêm `clearing.payments.received.DLT`: số sự kiện còn giữ (Σ offset cuối − offset đầu, giảm khi Kafka xóa theo retention) và thời điểm gần nhất (`OffsetSpec.maxTimestamp()`); trả trong `GET /api/monitoring/health` → `kafka.deadLetter`. Thẻ *Kafka · nhận điện* trên màn Monitoring hiện lag và cảnh báo vàng khi `count > 0`. Không kéo `status` xuống `DOWN`: hệ thống vẫn chạy, chỉ cần người xem.
- **Chưa làm** (ngoài phạm vi buổi 85): công cụ xem / phát lại DLT. Hiện người vận hành đọc DLT bằng Kafka UI (`:8081`); sửa xong nguyên nhân thì cách đúng là cho kênh gửi lại bản tin vào ingest (ingest chống trùng, outbox phát sự kiện mới), không đẩy thẳng bản trong DLT về topic.

#### 5.3 Đổi schema mà consumer cũ vẫn chạy

- Ví dụ thật ở buổi 85: thêm `payment.receivedVia` (`REST` / `KAFKA` — bản tin vào ingest qua REST hay qua `clearing.incoming.raw`; cột mới `received_via` ở `ingestdb`, migration `V3__received_via.sql`, `NULL` cho bản tin cũ). **Giữ `eventVersion = 1`**. Consumer ở core (buổi 84) **không sửa một dòng** vẫn chạy, vì `PaymentReceivedEventPayload` có `@JsonIgnoreProperties(ignoreUnknown = true)` ở cả phong bì lẫn khối `payment`. Test: `PaymentReceivedConsumerTest.ignoresUnknownFieldsForBackwardCompatibility`, `PaymentReceivedConsumerIntegrationTest.consumesEventWithAddedOptionalFields` (có thêm trường lạ lồng nhau ở cả hai tầng); schema và ví dụ trong `contracts/events/` cập nhật cùng commit, kiểm bằng `ajv` (ví dụ mới hợp lệ, sự kiện cũ thiếu trường vẫn hợp lệ, `receivedVia` ngoài enum bị bắt).
- **Hai chiều tương thích:** consumer cũ đọc sự kiện mới (bỏ qua trường lạ) — đã có. Consumer mới đọc sự kiện cũ — khi core muốn dùng `receivedVia`, trường đó phải là tùy chọn trong payload (thiếu = "không rõ"), vì outbox / topic / DLT vẫn còn sự kiện phát trước buổi 85.
- **Thứ tự triển khai:** consumer chịu được trường lạ lên trước, producer phát trường mới sau. Với trường tùy chọn thì hai bước đã sẵn ở đây.
- **Thay đổi phá vỡ** (bỏ / đổi kiểu / đổi nghĩa trường): tăng `eventVersion` **và** sang topic mới (`clearing.payments.received.v2`); ingest phát song song cả hai topic (hai dòng outbox cùng transaction) tới khi core đọc v2 xong thì bỏ v1. Không trộn hai phiên bản trên cùng topic: consumer cũ sẽ đẩy mọi v2 vào DLT, còn consumer mới phải đọc cả hai — và topic giữ sự kiện tới hết retention nên "trộn" kéo dài hơn dự tính. Vì vậy trên topic hiện tại, `eventVersion ≠ 1` vẫn là lỗi của producer → DLT (đã có từ buổi 84, giữ nguyên). Header `eventVersion` vẫn phát để đọc được phiên bản mà không phải parse thân (Kafka UI, DLT).

### 6. Quan sát và giao diện với nhất quán trễ (buổi 87–88)

- **Quan sát (buổi 87):** `ingest-service` mở `GET /internal/outbox/stats` (xác thực `X-Internal-Key`) trả số dòng chưa publish, tuổi dòng cũ nhất và số dòng đang retry (`OutboxStatsController`); `clearing-app` gọi qua `OutboxHealthClient` (fail-open: ingest tắt không kéo `/actuator/health` xuống `DOWN`) để hiển thị thẻ Outbox trên Monitoring. OpenTelemetry OTLP nối trace từ `gateway → ingest-service → [Outbox headers: traceparent, baggage correlationId] → OutboxRelay → Kafka → clearing-app → t24-service`.
- **Giao diện với nhất quán trễ (buổi 88):** `ingest-service` mở `GET /api/ingest/messages` (gateway route `/api/ingest/**`), `PaymentList` kết hợp kết quả Simulator và `GET /api/ingest/messages` đối chiếu với `GET /api/payments` để hiển thị khối *"Đã nhận ở ingest, đang chuyển sang core"* kèm auto-polling mỗi 2 giây; `PaymentDetail` đọc `ingestReceivedAt` (`V11`) để hiển thị mốc *"Nhận ở ingest"* và *"Vào core"* kèm độ trễ trên dòng thời gian.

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

### Kiểm chứng điểm sập ② và ③ (buổi 86 — T34, T35)

Hai điểm sập ② và ③ được dựng lại thật ở ba tầng, mỗi tầng chứng minh một phần:

| Tầng | Test | Dựng sự cố thế nào | Chứng minh |
|---|---|---|---|
| ingest | `OutboxCrashRecoveryIntegrationTest` (T34, T35 phía ingest) | Mỗi "tiến trình" ingest là một `SpringApplication` riêng trên cùng Postgres + Kafka (Testcontainers). T34: tiến trình 1 tắt relay (`clearing.outbox.relay.enabled=false`), nhận bản tin rồi chết; tiến trình 2 bật relay. T35: publish xong thì đặt lại `published_at = NULL` — đúng trạng thái DB khi relay chết sau lúc Kafka ack, trước lúc commit | ② dòng outbox sống qua lần chết, bật lại thì publish **đúng 1 lần**. ③ relay gửi lại bản **giống hệt** (cùng key → cùng partition, offset sau; cùng `eventId`, cùng nội dung) — at-least-once là có thật, không phải lý thuyết |
| core | `PaymentReceivedConsumerIntegrationTest` (T35 phía core) | Gửi **cùng một `ProducerRecord`** (cùng `eventId`, header) hai lần, lần hai tới **sau khi** điện đã `POSTED_SUCCESS` | 1 điện, 1 event `RECEIVED`, **1 dòng `t24.ledger_entries`**, bản lặp được ack (lag về 0, không vào DLT) |
| hệ thống | `system-tests/OutboxCrashSystemTest` (T34, T35 đầu-cuối, 4 app + Kafka thật) | T34: ingest đi tới Kafka qua listener `INGEST` riêng và proxy TCP `kafka-ingest` (`alpine/socat`, cùng vai trò Toxiproxy buổi 72; `app` vẫn dùng listener thường); **kill proxy** rồi bắn điện qua gateway → ingest commit, relay thử gửi thất bại (`attempts ≥ 1`) → **`docker kill`** ingest (SIGKILL) → bật lại proxy → xác nhận core không có điện trong lúc ingest chết → bật lại. T35: đặt lại `published_at = NULL` trong `ingestdb` | T34: bật lại thì điện tới core, `POSTED_SUCCESS`, đúng 1 điện. T35: trên topic có **2 bản** cùng sự kiện (đọc bằng `kafka-console-consumer`), core vẫn 1 điện, 1 lần chuyển `POSTED_SUCCESS`, `t24Ref` không đổi |

Vì sao T34 hệ thống kill proxy chứ không `docker pause kafka`: broker bị đóng băng nhưng nhân Linux của container vẫn nhận TCP, bản ghi producer đã gửi nằm trong bộ đệm socket và có thể được ghi vào topic khi broker chạy lại — tức là "đã publish" trong khi outbox chưa đánh dấu, test sẽ lúc xanh lúc đỏ. Proxy bị kill thì kết nối đứt hẳn, bản ghi chỉ ở trong bộ nhớ tiến trình ingest và mất khi ingest bị kill — đúng điểm ②. Cách đầu tiên thử là tách Kafka sang mạng Docker riêng rồi `docker network disconnect` ingest; bỏ vì ambassador `socat` mà Testcontainers dùng để mở cổng service (`ComposeContainer.withExposedService`) không nối được service nằm ở hai mạng ("Container needs to be on more than one custom network to link to other containers - this is not currently supported") — cả bộ system test không khởi động được.

Ghi chú khi chạy T35 phía core: bản lặp vấp `UNIQUE` của `posting_ref` (`incoming_payments_posting_ref_key`, `posting_ref = {channel}-{sourceRef}`) trước `uq_payment_source` — cả hai cùng suy từ `(channel, sourceRef)`, `PaymentIntakeService` bắt chung `DataIntegrityViolationException` rồi tra lại theo `(channel, sourceRef)` nên kết quả như nhau.

**Thí nghiệm bỏ outbox (buổi 86, đã khôi phục code):** sửa tạm `MessageReceiveService` không ghi dòng outbox mà gọi `kafkaTemplate.send(...)` thẳng **sau khi** transaction commit (cách "publish sau commit" hay gặp), rồi dựng đúng điểm ②: tiến trình 1 nhận bản tin lúc Kafka không tới được → tiến trình chết; tiến trình 2 chạy với Kafka bình thường 10 giây. Kết quả đo được: `received_messages` = 1, `outbox` = 0, **0 bản** trên `clearing.payments.received` — và REST đã trả "đã nhận" cho bên gửi nên bên gửi **không gửi lại**. Điện mất hẳn, không có gì trong hệ thống còn nhớ để gửi bù; muốn cứu phải đối soát tay `received_messages` với core. Kết luận: "commit DB rồi publish" là hai thao tác không nguyên tử, khe giữa chúng là chỗ mất điện; outbox biến việc "phải publish" thành **dữ liệu** nằm cùng transaction, nên cùng sự cố đó chỉ làm chậm (T34) chứ không làm mất. Đảo thứ tự (publish trước rồi mới commit) thì ngược lại: sự kiện có trên Kafka mà DB rollback — core tạo điện cho bản tin ingest không hề có. Thí nghiệm cũng lộ đúng lỗi `KafkaException` đồng bộ ở đoạn dưới (log `Send failed` ngay lúc gửi).

**Lỗi tìm được khi viết T34 (đã sửa):** khi Kafka không tới được mà producer **chưa có metadata** topic, `KafkaTemplate.send()` không trả future lỗi mà ném `org.springframework.kafka.KafkaException("Send failed")` **đồng bộ** (sau `max.block.ms`). `OutboxRelay.publishOne` chỉ bắt `ExecutionException` / `TimeoutException`, nên lỗi lọt ra khỏi vòng lặp: rollback **cả lô**, không ghi `attempts` / `last_error`, trái với mục 3 ("Kafka lỗi thì để nguyên, thử lại"). Không mất điện (dòng vẫn `published_at IS NULL`) nhưng một dòng lỗi kéo cả lô và Monitoring backlog (buổi 87) sẽ không thấy số lần thử. Sửa: bắt thêm `KafkaException` (Spring và Apache); `OutboxRelayTest` (unit) kiểm dòng lỗi tăng `attempts`, dòng sau trong cùng lô vẫn publish.

**Lỗi thứ hai, lộ ra khi T34 hệ thống chập chờn (đã sửa):** `application.yml` của cả `ingest-service` lẫn `clearing-app` khai `spring.kafka.producer.properties.max-block.ms: 5000` — dưới `properties` khóa được chuyển nguyên văn cho Kafka client, mà tên đúng là `max.block.ms`. Kafka bỏ qua (log "These configurations '[max-block.ms]' were supplied but are not used yet") và dùng mặc định **60 giây**. Khi Kafka không tới được mà producer chưa có metadata (ví dụ ingest vừa khởi động lại), mỗi dòng outbox chặn relay tới 60 giây trong lúc giữ transaction và khóa dòng — lô 20 dòng ≈ 20 phút, backlog dâng mà `attempts` không đổi. T34 chỉ hỏng khi chạy trên một ingest đã restart (producer mới, chưa có metadata) — chạy lặp 4 lần thì 3 lần hỏng. Sửa tên khóa ở cả hai service.

**Lỗi thứ ba, lộ ra khi chạy toàn reactor (đã sửa):** `PaymentReceivedConsumerIntegrationTest` (buổi 84) thấy **2** bản trong DLT cho một sự kiện. Log: bản tin được đẩy vào DLT, rồi consumer group `clearing-core` rebalance trước khi offset được commit, partition giao lại, bản tin bị xử lý và đẩy DLT lần nữa. Nguyên nhân: `DefaultErrorHandler` mặc định `commitRecovered = false` — offset của bản đã recover chỉ tiến khi một bản **tốt** kế tiếp trên cùng partition được ack; mọi rebalance / restart trong khoảng đó (có thể rất dài nếu partition vắng) đều gửi DLT lặp, Monitoring đếm DLT (buổi 85) bị phồng. Sửa `KafkaErrorHandlingConfig` (module `common`, dùng cho cả core và ingest): `setCommitRecovered(true)` — commit ngay sau khi đẩy DLT (cần `ack-mode: manual_immediate`, đã có). Khe "đẩy DLT xong, chưa kịp commit" vẫn còn (at-least-once), nhưng chỉ còn vài mili giây thay vì vô hạn.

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

## Phương án đã cân nhắc và loại

**Publish thẳng lên Kafka sau khi commit DB (không outbox).** Loại. Sập giữa "commit" và "publish" là mất điện vĩnh viễn: DB nói đã nhận, core không bao giờ biết. Đây đúng là K2 nhưng ở biên giới giữa hai service, nơi không còn `RecoveryJob` nào quét chéo được. Buổi 86 thử tạm bỏ outbox để thấy tận mắt.

**Publish lên Kafka trước, ghi DB sau.** Loại. Sập giữa hai bước thì core có điện mà ingest không có bản tin gốc, và bên gửi lặp lại sẽ được ingest nhận như điện mới.

**Debezium (CDC đọc WAL của `ingestdb`).** Loại, chọn polling (`OutboxRelay`, buổi 83). So sánh:

| | Polling (đã chọn) | Debezium (CDC qua `pgoutput`) |
|---|---|---|
| Thành phần phải vận hành thêm | Không — chỉ một `@Scheduled` trong chính `ingest-service` | Kafka Connect (một tiến trình JVM riêng) + connector Debezium + theo dõi slot logical replication của Postgres |
| Độ trễ | Một chu kỳ poll (`clearing.outbox.relay.fixed-delay`, mặc định 500ms) | Gần tức thời (đọc WAL ngay khi commit) |
| Tải thêm lên DB | Một câu `SELECT ... FOR UPDATE SKIP LOCKED` mỗi chu kỳ, kể cả khi không có gì mới | Không quét định kỳ, nhưng phải giữ một **replication slot** sống liên tục — ingest-service (hoặc Connect) sập/deploy lâu mà slot không bị dọn thì WAL tồn đọng, có thể làm đầy đĩa của `ingestdb` |
| Cách publish | Code tự tay dựng `ProducerRecord` từ dòng `outbox` đã chuẩn hóa sẵn — schema sự kiện hoàn toàn do mình kiểm soát | Mặc định publish nguyên bản ghi WAL (before/after toàn bộ cột) — cần thêm bước biến đổi (SMT hoặc outbox event router của Debezium) để ra đúng hình dạng `PaymentReceived` |
| Test hộp đen | Tắt `OutboxRelay` bằng cách không chạy scheduler, hoặc chỉnh `fixed-delay` rất lớn — không cần hạ tầng gì thêm | Phải dựng được Kafka Connect + connector trong môi trường test (Testcontainers có module riêng, nhưng nặng hơn nhiều so với một Postgres + Kafka đã có sẵn) |
| Phù hợp quy mô | Một instance, tải học tập, ưu tiên dễ hiểu và dễ debug bằng mắt (đọc thẳng bảng `outbox`) | Hợp với hệ thực sự cần độ trễ dưới mili-giây hoặc nhiều nguồn CDC dùng chung một hạ tầng Connect |

Kết luận: polling đánh đổi độ trễ (vài trăm ms, chấp nhận được — buổi 87 đo lại bằng số liệu thật) lấy một hệ đơn giản hơn hẳn để vận hành và kiểm thử — đúng với mục tiêu học tập và quy mô một instance của Sprint 10. Debezium đáng cân nhắc lại nếu sau này cần độ trễ rất thấp hoặc ingest-service chạy nhiều bản sao mà việc "giữ chỗ" bằng `SKIP LOCKED` bắt đầu tranh chấp nhiều.

**Inbox theo `eventId` ở core.** Loại, xem Quyết định 2: khóa nghiệp vụ `(channel, source_ref)` đã là inbox tự nhiên và mạnh hơn.

**Core gọi đồng bộ `GET ingest/messages/{id}` để lấy bản tin gốc.** Loại, xem lý do chở `rawMessage`.

## Quyết định thêm khi code (buổi 82)

- **Phân quyền ở `ingest-service` dựa trên claim `roles` của token**, không nạp từ DB như `clearing-app` (ADR 0011, Quyết định 2). Lý do: ingest không có bảng người dùng và không được đọc DB của core. Token ký bằng khóa riêng chỉ `clearing-app` giữ nên claim không giả được. Đổi lại, thu hồi vai trò có hiệu lực ở ingest chậm tối đa bằng hạn token (30 phút) — chấp nhận với Simulator. Gateway vẫn là lớp 1, ingest tự xác thực lại JWT qua JWKS là lớp 2 (`IngestSecurityConfig`).
- **Strangler Fig, chưa cắt hẳn:** buổi 82 đưa `/api/simulator/**` ở gateway sang ingest (biến `INGEST_SERVICE_URL`). Nhưng đường ingest → Kafka → core chưa xong (buổi 83–84), nên trong giai đoạn này điện bắn qua Simulator mới chỉ nằm ở `ingestdb`. Riêng `system-tests` đặt `INGEST_SERVICE_URL=http://app:8080` để vẫn dùng Simulator cũ ở core cho tới khi nối xong. Code nhận điện cũ ở core (`IngestService`, parser, Simulator) giữ nguyên tới buổi 84 mới gỡ.
- **`ingest-service` phụ thuộc module `common`** nhưng chỉ nạp có chọn lọc (`CommonBeansConfig`): lấy ProblemDetail, `X-Correlation-Id`, `Clock`, Jackson tiền dạng chuỗi, DLT Kafka; bỏ cấu hình riêng của core (`clearing.stp`, `clearing.retry`, `clearing.casework`, cache, ShedLock, executor STP).
- **Schema sự kiện chuyển vào repo backend** (`contracts/events/`) để thay đổi schema đi cùng commit với code sinh và đọc sự kiện.

## Hệ quả

- **Nhất quán trễ ở luồng nhận điện:** bắn xong điện chưa có ngay ở core. Giao diện hiển thị *"Đã nhận ở ingest, đang chuyển sang core"* và tự làm mới (buổi 88); system test chờ bằng Awaitility.
- **Thêm thành phần phải theo dõi:** backlog outbox, consumer lag và DLT của group core (buổi 85, 87).
- **Hai `UNIQUE` cùng một khóa ở hai DB** — có chủ ý (§12.3), không phải dư thừa: mỗi cái chặn một loại trùng khác nhau.
- K2 vẫn còn **bên trong core** (giữa commit điện và kích STP, vẫn có `RecoveryJob` làm lưới an toàn). Outbox cho `payment_events` → reporting là việc của Sprint 11 (ADR 0013).
- Deploy core không còn làm kênh gửi điện thất bại: ingest vẫn nhận, Kafka giữ sự kiện tới khi core lên lại.

## Tự kiểm tra: 3 điểm sập cốt lõi (buổi 90)

1. **Sập giữa lúc ghi `ingestdb` và gửi Kafka (điểm ② — T34):** Không mất vì dòng `outbox` nằm **trong cùng transaction** với `received_messages`; `OutboxRelay` bật lại sẽ đọc `WHERE published_at IS NULL FOR UPDATE SKIP LOCKED` và gửi lên Kafka. Không trùng vì nếu relay chết trước khi gửi thì chưa có bản nào lên Kafka; còn nếu trùng với lượt gửi lại từ kênh thì `received_messages` có `UNIQUE (channel, source_ref)` chặn ngay ở cửa vào.
2. **Relay gửi xong, Kafka đã ack, sập trước khi ghi `published_at` (điểm ③ — T35):** Không mất vì `published_at` vẫn `NULL` nên relay gửi lại đúng `eventId` và key `{channel}:{sourceRef}` vào cùng partition. Không trùng vì `clearing-core` giữ `UNIQUE (channel, source_ref)` (`uq_payment_source`) trên `incoming_payments` và bắt `DataIntegrityViolationException` trong transaction `REQUIRES_NEW` — bản lặp bị coi như đã xử lý và ack bình thường, không kích STP lần hai.
3. **Core commit `incoming_payments` xong, sập trước khi ack offset Kafka (điểm ⑤):** Không mất vì offset chưa commit, khi core lên lại Kafka giao lại sự kiện. Không trùng vì `uq_payment_source` ở `coredb` chặn tạo điện thứ hai và consumer ack offset để đi tiếp; nếu core sập trước khi kích STP thì `RecoveryJob` quét điện `RECEIVED` quá 1 phút đẩy lại STP (và `posting_ref` ở T24 đảm bảo không hạch toán hai lần).

## Kiểm chứng

| Điều kiểm | Test | Buổi |
|---|---|---|
| Parser 4 kênh chạy ở service mới | Test parser chuyển sang `ingest-service` | 82 |
| Publish đúng 1 lần khi bình thường | `OutboxRelayIntegrationTest`, `OutboxRelayTest` | 83 |
| Simulator → ingest → Kafka → core → `POSTED_SUCCESS`; trùng ở core → ack, không tạo điện | `ValidPaymentSystemTest` (T1), `DuplicateMessageSystemTest` (T2) | 84 |
| Sự kiện hỏng vào DLT, không chặn partition; thêm trường tùy chọn mà consumer cũ vẫn chạy | `PaymentReceivedConsumerIntegrationTest` (T16), `PaymentReceivedConsumerTest` | 85 |
| Sập sau commit, trước publish → điện vẫn tới core | **T34** — `OutboxCrashRecoveryIntegrationTest`, `OutboxCrashSystemTest` | 86 |
| Relay publish lặp cùng sự kiện → 1 điện, 1 bút toán | **T35** — `OutboxCrashRecoveryIntegrationTest`, `PaymentReceivedConsumerIntegrationTest`, `OutboxCrashSystemTest` | 86 |
| Backlog outbox & OTLP trace | `OutboxStatsIntegrationTest`, `OutboxHealthClientTest`, `OutboxCrashSystemTest` | 87 |
| Giao diện nhất quán trễ & `V11 ingest_received_at` | `IngestQueryControllerTest`, `RouteToClearingAppIntegrationTest`, `pending-ingest.store.spec.ts`, `payment-detail.spec.ts` | 88 |
| Toàn bộ reactor JVM + system test hộp đen 4 app | `.\mvnw.cmd test` (**623/623**), `.\mvnw.cmd -f system-tests\pom.xml test` (**20/20** trên 10 lớp) — xanh **08/12/2026** | 89 |
| Sự kiện mẫu khớp schema `payment-received.v1.schema.json` | Kiểm tay bằng `ajv` ở buổi 81 và 85 (test tự động kiểm schema ngay trong `OutboxRelayIntegrationTest` ghi nhận làm nợ kỹ thuật nhỏ) | 81/85 |
