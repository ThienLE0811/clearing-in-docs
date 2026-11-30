# ADR 0006 — Ack Kafka ngay sau khi TX1 commit, không chờ STP

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2027-02-25 (buổi 57)
- **Bối cảnh liên quan:** master plan §3.2 (hai chế độ nạp điện), §6.7 (Kafka & Redis, luồng consumer và phân loại lỗi); architecture.md §8.2 (chống tranh chấp), §8.4 (phân loại lỗi); nguyên tắc P4, P5; kịch bản kiểm thử T2, T3, T16, T17.

## Bối cảnh

Từ Sprint 5, bản tin đến có thể đi qua Kafka (`clearing.ingest.mode=kafka`): `KafkaMessageIngestGateway` publish bản tin gốc lên `clearing.incoming.raw`, `IncomingMessageConsumer` đọc rồi gọi `IngestService.receive` (TX1 lưu điện ở trạng thái `RECEIVED`), sau đó STP chạy bất đồng bộ trên `stpExecutor` — gọi Mock T24 qua HTTP, có thể mất vài giây và có thể hỏng vì lý do kỹ thuật.

Consumer dùng `AckMode.MANUAL_IMMEDIATE`, nên phải chọn **thời điểm ack**. Có ba phương án:

1. **Ack ngay sau khi TX1 commit** (điện đã nằm trong DB, STP chưa chạy xong).
2. **Ack sau khi STP chạy xong** (điện đã `POSTED_SUCCESS` hoặc đã vào hàng chờ).
3. **Ack trước khi xử lý** (`AckMode.RECORD` tự động, hoặc ack ngay đầu listener).

Ba phương án khác nhau ở chỗ: khi app sập giữa chừng, Kafka sẽ gửi lại cái gì, và điều đó có sinh ra bút toán trùng hay mất điện không.

## Quyết định

**Chọn phương án 1: ack ngay sau khi TX1 commit.** `IncomingMessageConsumer` gọi `acknowledgment.acknowledge()` ngay sau khi `IngestService.receive` trả về, không chờ STP.

Lý do:

### 1. DB là nguồn sự thật, không phải Kafka (P4)

Khi TX1 đã commit, điện đã có trong `clearing.incoming_payments` với `status = RECEIVED`. Từ thời điểm đó, mọi cơ chế phục hồi của hệ thống đều dựa trên DB chứ không dựa vào bản tin trên topic:

- `RecoveryJob` quét điện `RECEIVED` quá 1 phút và đẩy lại vào STP — nên điện không bao giờ "kẹt" chỉ vì STP chưa kịp chạy.
- `RetryJob` xử lý điện `POSTED_ERROR` / `POSTING_UNKNOWN` theo backoff.

Giữ bản tin trên topic chưa ack thêm vài giây nữa không làm hệ thống an toàn hơn; nó chỉ lặp lại việc mà DB đã ghi nhận.

### 2. Ack muộn (phương án 2) không an toàn hơn, lại đắt hơn

- **Không an toàn hơn:** nếu app sập giữa lúc STP đang gọi T24, bản tin được gửi lại, consumer gọi `receive` lần nữa → trùng `uq_payment_source` → trả lại bản ghi cũ. Điện cũ vẫn đang ở trạng thái dở dang (`PROCESSING` / `POSTING_UNKNOWN`) và vẫn phải do `RecoveryJob` / `InquiryService` xử lý theo P5. Việc gửi lại **không** sửa được gì mà DB chưa biết.
- **Đắt hơn:** mỗi partition chỉ xử lý tuần tự, nên giữ ack tới khi STP xong sẽ chặn cả partition trong suốt thời gian gọi T24 (có thể vài giây, hoặc lâu hơn khi T24 chậm). Thêm nữa, `max.poll.interval.ms` sẽ bị vi phạm khi T24 treo lâu → consumer bị đá khỏi group → rebalance liên tục.
- **Nguy hiểm hơn ở chỗ dễ bị hiểu sai:** nếu đã ack muộn, người đọc code dễ tưởng "Kafka sẽ lo việc retry hạch toán", trong khi P5 cấm `post` lại khi chưa `inquire`. Retry hạch toán **chỉ** thuộc về `RetryJob` / `InquiryService`.

### 3. Ack sớm (phương án 3) thì mất điện

Nếu ack trước khi TX1 commit, app sập ngay sau đó sẽ làm mất hẳn bản tin: Kafka coi như đã xử lý, DB thì chưa có gì, và không cơ chế nào biết điện từng tồn tại. Đây là mất tiền của khách, không chấp nhận được.

### 4. Gửi lại (at-least-once) là chuyện bình thường, đã có chốt chặn

Ack ngay sau commit vẫn là **at-least-once**: app có thể sập sau commit nhưng trước ack, và Kafka sẽ gửi lại bản tin đó. Khi ấy:

- `IngestService.receive` ném `DataIntegrityViolationException` vì `uq_payment_source` (P4), bắt lại và trả về bản ghi cũ.
- Consumer coi đó là "đã xử lý" và ack — **không** ném exception, nên bản tin không rơi vào DLT (§6.7: trùng không phải là lỗi).

Đây cũng là lý do key của message là `channel:sourceRef`: mọi bản sao của cùng một điện rơi vào cùng partition và được xử lý tuần tự, nên chốt chặn `UNIQUE` hầu như không phải làm việc.

## Hệ quả

- Luồng Kafka giữ đúng ngữ nghĩa "nhận điện xong là xong việc của hàng đợi"; mọi việc còn lại nằm trong DB và các job phục hồi.
- Consumer không bao giờ bị rebalance vì T24 chậm: thời gian giữ một bản tin chỉ bằng một transaction DB ngắn.
- Phải chấp nhận một khoảng rất ngắn mà điện đã `RECEIVED` nhưng chưa ai xử lý (app sập giữa commit và lúc STP chạy) — `RecoveryJob` chính là cái bù vào khoảng đó.
- Kiểm chứng bằng test: T17 (gửi trùng qua Kafka cùng key → đúng 1 điện, 1 bút toán), T2/T3 chạy lại ở `mode=kafka`, T16 (bản tin hỏng vào DLT, consumer vẫn chạy tiếp).

## Phương án đã cân nhắc và loại

| Phương án | Vì sao loại |
|---|---|
| Ack sau khi STP xong | Chặn partition suốt thời gian gọi T24, dễ vi phạm `max.poll.interval.ms`; không thêm được bảo đảm nào mà DB chưa có |
| Ack tự động theo lô (`AckMode.BATCH`) | Sập giữa lô làm xử lý lại cả lô — không sai (đã có chốt trùng) nhưng mờ ranh giới "commit xong mới ack" khi đọc code |
| Ack trước khi xử lý | Mất điện khi app sập sau ack, không có dấu vết nào trong DB |
| Kafka transaction (exactly-once giữa DB và Kafka) | Không có exactly-once thật giữa Postgres và Kafka nếu không dùng outbox; thêm phức tạp mà chốt chặn `UNIQUE` đã đủ. Outbox là chuyện của giai đoạn 2 (buổi 83) |
