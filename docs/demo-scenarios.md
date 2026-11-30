# Demo các kịch bản lỗi trên UI (buổi 42)

> Chạy ngày 25/11/2026 trên nhánh `main` (backend `f4ff5a7`, frontend `4aa1a2b` + sửa của buổi 42).
> Mục đích: chứng minh trên UI rằng mọi lỗi kỹ thuật phía T24 tự phục hồi hoặc vào đúng hàng chờ,
> và **số dư chỉ thay đổi đúng 1 lần ở mọi chặng** (P5, P8, I1–I4). "Xong khi" của roadmap buổi 42:
> demo được `POSTED_THEN_TIMEOUT` trên UI · demo được chuyển xử lý lại — **đạt** (kịch bản 3, 4).

## 0. Cách dựng môi trường demo

| Thứ | Giá trị |
|---|---|
| Hạ tầng | `docker compose -f infra/docker-compose.yml --profile core up -d` |
| Backend (KB 1–3b) | `./mvnw spring-boot:run -Dspring-boot.run.profiles=dev "-Dspring-boot.run.arguments=--clearing.retry.fixed-delay=10s --clearing.retry.backoff=10s,10s,10s,10s,10s --clearing.stp.processing-stuck-after=2m"` — rút backoff `[1m,2m,5m,10m,30m]` xuống 10 giây để "COB tới hết lượt" chỉ mất ~1 phút thay vì ~48 phút |
| Backend (KB 3c–6) | khởi động lại với `--clearing.retry.fixed-delay=120s --clearing.retry.backoff=2m,2m,2m,2m,2m` — để `RetryJob` không inquiry trước, Operator bấm **Inquiry trên UI** được |
| Frontend | `npm start` (`:4200`) |
| Người dùng | `operator01` (Monitoring, đổi chế độ Mock T24, Inquiry, chuyển xử lý lại) · `maker01` · `checker01` |
| Kiểm số liệu | `psql` đọc `clearing.incoming_payments`, `clearing.payment_events`, `clearing.work_cases`, `t24.accounts`, `t24.ledger_entries` — **chỉ để đối chiếu**, ứng dụng vẫn đi qua `CoreBankingClient` (P1) |

Đổi chế độ Mock T24: Monitoring → *Hạ tầng & Mock T24* → *Chế độ giả lập* → *Lưu cấu hình*.
`POSTED_THEN_TIMEOUT` dùng *Độ trễ* 8000 ms (> `read-timeout` 5 s của backend).

## 1. `COB_RUNNING` → `ONLINE`

**Thao tác:** operator01 chọn `COB_RUNNING` → *Điện về / CITAD / Simulator* bắn 1 điện VALID, TK 1903456789, 1.000.000 → Monitoring tab *Ghi Có tự động* thấy dòng *Lỗi – Ghi Có tự động* / *Đang tự retry*, mã `T24_POST_UNAVAILABLE` ("…T24_COB") → đổi về `ONLINE`.

**Timeline điện #64** (giờ VN):

| Giờ | Sự kiện |
|---|---|
| 09:20:35 | `RECEIVED` → `PROCESSING` → `POSTED_ERROR` (COB) |
| 09:20:40 – 09:21:10 | `RetryJob` 4 lần `POSTED_ERROR` → `PROCESSING` → `POSTED_ERROR` |
| 09:21:21 | về `ONLINE`; lần 5: `PROCESSING` → `POSTED_SUCCESS` `FT26112500000040` |

**Số dư:** TK 1903456789: 54.380.187 → 55.380.187 (+1.000.000). `t24.ledger_entries` có **1** bút toán ref `CITAD_HO-SIM-…-92589001`. ✔

## 2. COB kéo dài tới hết lượt → Điện về

**Thao tác:** `COB_RUNNING`, bắn điện BIDV, TK 1903456790, 2.000.000 (qua API Simulator — modal đã thử ở KB 1) → đợi 5 lần retry → maker01 *Điện về / BIDV / Điện lỗi cần sửa*: chọn → *Lấy GD XL* → *Sửa thông tin* (giữ TK / tên, ghi chú "Lỗi do T24 COB") → *Gửi duyệt*; `ONLINE`; checker01 *Duyệt* → *Duyệt và chạy lại STP*.

**Timeline điện #65:**

| Giờ | Sự kiện |
|---|---|
| 09:21:57 | `RECEIVED` → `PROCESSING` → `POSTED_ERROR` (COB) |
| tới 09:22:42 | `RetryJob` 5 lần `POSTED_ERROR` → `PROCESSING` → `POSTED_ERROR` |
| 09:22:52 | `POSTED_ERROR` → `REPAIR`, `RETRY_EXHAUSTED`; mở hồ sơ `DIEN_VE` #16 `ORIGINAL` |
| 09:24:34 | `CASE_SUBMITTED` (maker01) |
| 09:25:19 | `CASE_APPROVED` (checker01); `REPAIR` → `PROCESSING` → `POSTED_SUCCESS` ref `…-D16`, `FT26112500000041`; hồ sơ #16 `AUTHORISED` + `SUCCESS`, đóng |

**Số dư:** TK 1903456790: 84.350.486 → 86.350.486 (+2.000.000), **1** bút toán (`…-D16`); ref gốc không có bút toán nào. ✔

## 3. `POSTED_THEN_TIMEOUT` (T24 đã hạch toán nhưng backend timeout)

### 3a. Ghi Có trực tiếp (chặng `DIRECT`)

Bắn VCB, TK 1903456791, 3.000.000. Monitoring tab *Ghi Có tự động*: *Chưa rõ kết quả* / *Chưa rõ kết quả – cần inquiry* + nút **Inquiry**; bấm → "Inquiry …: Hạch toán thành công".

| Giờ | Điện #66 |
|---|---|
| 09:27:03 | `RECEIVED` → `PROCESSING` |
| 09:27:08 | `PROCESSING` → `POSTING_UNKNOWN` (timeout 5 s; T24 đã commit) |
| 09:27:12 | `INQUIRY` found → `POSTED_SUCCESS` `FT26112500000042` (không `post` lại — P5) |

TK 1903456791: 47.477.913 → 50.477.913 (+3.000.000), **1** bút toán. ✔

### 3b. Lúc duyệt Treo, hướng chuyển vào TK TTTN (chặng `HOLD`)

Bắn CITAD HO `NAME_MISMATCH` 5.000.000 → Treo (hồ sơ #17). maker01 *Treo / CITAD*: *Lấy GD XL* → *Sửa thông tin* → *Chuyển vào TK trung gian (TTTN)* + lý do → *Gửi duyệt*. checker01 *Duyệt* → *Duyệt và hạch toán*.

| Giờ | Điện #67 |
|---|---|
| 09:28:57 | `CASE_APPROVED`; `HOLDING` → `PROCESSING` ref `…-H17` |
| 09:29:02 | `PROCESSING` → `POSTING_UNKNOWN` |
| 09:29:03 | `RetryJob` inquiry found → `SUSPENDED` `FT26112500000043`; hồ sơ #17 `SUCCESS`; mở hồ sơ `CAT_TREO` #18 |

TK TTTN `VND-SUSP-CITAD-HO`: 48.939.267 → 53.939.267 (+5.000.000), **1** bút toán `…-H17`. ✔
(Ở cấu hình retry 10 s, `RetryJob` inquiry trước khi kịp bấm trên UI — nên KB 3c chạy với retry 2 phút.)

### 3c. Lúc duyệt Báo có (chặng `CUT_CREDIT`)

maker01 *Cắt treo / Danh sách cắt treo*: chọn hồ sơ #18 → *Chuyển XL báo có*; *Cắt treo / Báo có* → *Sửa thông tin* (TK 1903456802) → *Gửi duyệt*. checker01 *Báo có* → *Duyệt* → *Duyệt và hạch toán*. operator01 Monitoring tab **Báo có**: dòng có cảnh báo *Tiền đang ở TK TTTN*, bấm **Inquiry**.

| Giờ | Điện #67 |
|---|---|
| 09:32:37 | `CASE_APPROVED` (checker01); `SUSPENDED` → `PROCESSING` ref `…-C18` |
| 09:32:43 | `PROCESSING` → `POSTING_UNKNOWN` |
| 09:33:07 | Operator bấm Inquiry → `INQUIRY` found → `POSTED_SUCCESS` `FT26112500000044`; hồ sơ #18 `SUCCESS` |

| TK | Trước Treo | Sau Treo (3b) | Sau Báo có |
|---|---|---|---|
| `VND-SUSP-CITAD-HO` | 48.939.267 | 53.939.267 | **48.939.267** (về lại đúng) |
| 1903456802 | 189.213.619 | 189.213.619 | 194.213.619 (+5.000.000) |

Mỗi chặng **1** bút toán (`…-H17`, `…-C18`); TK TTTN tăng 1 lần, giảm 1 lần (I1). ✔

## 4. TK bị khóa sau khi gửi duyệt → Monitoring → chuyển xử lý lại

Bắn CITAD HCM `NAME_MISMATCH` 7.000.000, TK 1903456795 → Treo (hồ sơ #19). maker01 chọn *Ghi Có TK KH* 1903456795 (Tra cứu: ACTIVE) → *Gửi duyệt*. **Giả lập T24 khóa TK** (Mock T24 chưa có API khóa TK: `update t24.accounts set status='LOCKED'` — chỉ dữ liệu demo). checker01 *Duyệt và hạch toán*.

| Giờ | Điện #68 / hồ sơ |
|---|---|
| 09:34:11 | `CASE_SUBMITTED` #19 |
| 09:34:28 | `CASE_APPROVED`; `HOLDING` → `PROCESSING` → `HOLDING` `ACC_LOCKED` (M5 kiểm lại lúc duyệt, **không** gọi `post`); #19 `AUTHORISED` + `ERROR`, còn mở |
| — | Monitoring tab **Treo**: dòng *Lỗi – chờ chuyển xử lý lại*, `ACC_LOCKED` |
| 09:35:10 | operator01 tích #19 → **Chuyển xử lý lại** → modal "Hồ sơ #19 → Mới #20"; `CASE_TRANSFERRED` (actor operator01); #19 đóng, `superseded_by = 20`; #20 `ORIGINAL`, giữ maker01 |
| — | maker01 sửa #20 sang TK 1903456796 → *Gửi duyệt*; checker01 duyệt → `POSTED_SUCCESS` ref `…-H20`, `FT26112500000045` |

TK 1903456795 (bị khóa) không đổi: 29.672.503. TK 1903456796: 174.103.151 → 181.103.151 (+7.000.000), **1** bút toán `…-H20`; ref `…-H19` không có bút toán. Sau demo đã mở khóa lại TK 1903456795. ✔

## 5. `RANDOM_FAIL` 100%

operator01 chọn `RANDOM_FAIL`, *Tỷ lệ lỗi* 100 → bắn lô 25 điện VCB VALID.

- Cả 25 điện `POSTED_ERROR`: 12 điện lỗi lúc hạch toán (`T24_POST_UNAVAILABLE`); circuit breaker `t24` chuyển **OPEN**, 13 điện còn lại lỗi ngay ở bước tra cứu TK (`T24_LOOKUP_UNAVAILABLE` — CB chặn, không gọi tới T24). Thẻ sức khỏe: *Circuit Breaker T24 OPEN*, trạng thái *DOWN*.
- Lúc CB OPEN, thanh điều khiển Mock T24 **không đọc / không đổi được chế độ** (500) — lỗi B2 bên dưới. Đợi 30 s (HALF_OPEN) mới đổi được về `ONLINE`.
- `RetryJob` chạy lại: 25/25 `POSTED_SUCCESS` sau 1 lượt; số bút toán = số `posting_ref` khác nhau, **không trùng**. ✔

## 6. `SLOW`

`SLOW`, *Độ trễ* 3000 ms (< read-timeout 5 s). Điện #94 CITAD HO 1.500.000 → TK 1903456797: `PROCESSING` 09:39:40 → `POSTED_SUCCESS` 09:39:43 (chậm ~3 s, vẫn thành công). TK 1903456797: 252.935.337 → 254.435.337, **1** bút toán. ✔
(Biến thể chưa chạy: `SLOW` > 5000 ms → timeout trước khi T24 hạch toán → `POSTING_UNKNOWN` → inquiry 404 → `post` lại cùng ref.)

## 7. Phân quyền màn Monitoring

maker01 mở Monitoring: thấy 4 tab, nhãn, thẻ sức khỏe; **không** có ô chọn, *Chuyển xử lý lại*, *Inquiry*; thanh Mock T24 hiện *CHỈ XEM*, ô bị khóa, không có *Lưu cấu hình*. ✔

## 8. Lỗi phát hiện

### Frontend — đã sửa trong buổi 42

| # | Lỗi | Sửa |
|---|---|---|
| F1 | Thanh Mock T24 không có ô *Độ trễ* ở `POSTED_THEN_TIMEOUT` (chỉ hiện ở `SLOW`) — không chỉnh được tham số quyết định có timeout hay không | Hiện ô cho cả `SLOW` và `POSTED_THEN_TIMEOUT`, tooltip giải thích "> 5000 ms thì backend timeout" |
| F2 | Không đọc được cấu hình (CB OPEN) thì form vẫn hiện mặc định *ONLINE* như thể chế độ đang chạy, và vẫn cho Lưu (PUT ghi đè bằng giá trị mặc định) | Cảnh báo "Chưa đọc được cấu hình Mock T24 …", làm mờ các ô, khóa *Lưu cấu hình* tới khi tải lại được |
| F3 | Cột *Số tham chiếu* 230 px: ref chặng dài (`…-H20`, `…-C18`) tràn đè cột *Hồ sơ*, *Gate* | Nới 380 px (bảng cuộn ngang 1650 px) |
| F4 | Ô *Mã lỗi / diễn giải* xuống 3–4 dòng, che tag *Tiền đang ở TK TTTN* (mất `white-space: nowrap` khi rút CSS ở buổi 41) | Trả lại `nowrap` + ellipsis, tooltip hiện đủ |

### Backend — chưa sửa (cần làm ở repo backend)

| # | Lỗi | Hệ quả | Đề xuất |
|---|---|---|---|
| B1 | `InquiryService` ghi event `INQUIRY` với actor cứng `"SYSTEM"` (`InquiryService.java:112`) | Operator bấm Inquiry trên UI (KB 3c, 09:33:07) nhưng nhật ký ghi `SYSTEM` — mất dấu ai thao tác | `inquire(paymentId, actor)`: `RetryJob` truyền `SYSTEM`, `MonitoringController` truyền username |
| B2 | `getSimulationConfig` / `updateSimulationConfig` đi qua circuit breaker `t24` (`executeWrite`, `HttpCoreBankingClient.java:109-124`) | CB OPEN thì Operator không xem / không đổi được chế độ Mock T24 (đúng lúc cần đổi về `ONLINE`); và ở HALF_OPEN, GET/PUT admin thành công làm CB **CLOSED** dù chưa có lệnh hạch toán nào thành công (KB 5) | Gọi API quản trị Mock T24 không qua CB `t24` (CB chỉ cho 4 method nghiệp vụ, đúng §6.4) |
| B3 | `T24UnavailableException` (`T24_CIRCUIT_OPEN`) từ API Monitoring rơi vào handler chung → 500 `INTERNAL_ERROR` | UI chỉ báo "Lỗi hệ thống" | Map sang 503 với `code` riêng trong `GlobalExceptionHandler` |
| B4 | Inquiry gọi khi điện đã hết `POSTING_UNKNOWN` (ví dụ `RetryJob` vừa xử lý) thì service bỏ qua, API vẫn 200 trả trạng thái hiện tại | UI báo "Inquiry thành công" dù lần bấm không làm gì | Trả 409 `INVALID_STATE_TRANSITION` hoặc thêm cờ `performed` vào `InquiryResultDto` |
| B5 | Mock T24 chưa có API khóa / mở khóa TK | Kịch bản 4 phải sửa thẳng `t24.accounts` | Thêm `PUT /mock-t24/api/admin/accounts/{no}/status` (chỉ profile dev) |
| B6 | `MonitoringItemDto.amount` (cũng như `CaseDto.amount`) là số JSON, chưa là chuỗi | Lệch P6 / §10.5 (đã ghi ở CLAUDE.md "Đang dở") | Serialize `BigDecimal` thành chuỗi |

## 9. Kafka & duyệt theo lô (buổi 62, Sprint 5 — nhánh `develop`)

> Bổ sung 27/11/2026, backend `aa67ed6`. Phần này **chưa bấm qua trình duyệt** trong phiên này (không có môi trường chạy UI); bằng chứng là bộ test tích hợp chạy thật với Kafka/Redis/ShedLock qua Testcontainers (`docker compose --profile full`), không mock: `./mvnw test` → **461/461 xanh** (gồm `KafkaIngestFlowIntegrationTest` T2/T3/T17, `KafkaDeadLetterIntegrationTest` T16, `BatchApprovalIntegrationTest` T41/T42), frontend `ng test` → **266/266 xanh**. Người học tự bấm qua UI theo kịch bản dưới trước khi tính "xong" phần demo của buổi 62.

**Dựng môi trường:**

```bash
docker compose -f infra/docker-compose.yml --profile full up -d
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev "-Dspring-boot.run.arguments=--clearing.ingest.mode=kafka --clearing.casework.batch-approve.enabled=true --clearing.ingest.idempotency.enabled=true --clearing.cache.type=redis --clearing.casework.soft-lock.enabled=true --clearing.scheduler.lock.enabled=true"
```

### 9a. Bắn lô điện qua Kafka

operator01 mở Điện về > Simulator, bắn một lô 5–10 điện trộn kênh (CITAD HO/HCM, VCB, BIDV). `KafkaMessageIngestGateway` publish lên `clearing.incoming.raw` (key `channel:sourceRef`); `POST /api/simulator/messages` trả `paymentId = null` vì xử lý bất đồng bộ. `IncomingMessageConsumer` nhận, ghi `RECEIVED` (TX1), ack ngay sau commit (ADR 0006), rồi STP chạy như chế độ `direct`. Xem Kafka UI (`:8081`, topic `clearing.incoming.raw`) hoặc tab *Tra cứu điện* — điện lên đủ, không thiếu không trùng dù bắn cả lô cùng lúc.

### 9b. Bản tin hỏng vào DLT

Gửi tay một bản tin JSON thiếu trường bắt buộc (hoặc không parse được) lên `clearing.incoming.raw`:

```bash
MSYS_NO_PATHCONV=1 docker exec clearing-in-kafka-1 /opt/kafka/bin/kafka-console-producer.sh \
  --bootstrap-server localhost:19092 --topic clearing.incoming.raw <<< '{"channel":"CITAD_HO","payload":"not-json-###"}'
```

Consumer nhận diện lỗi parse (`MessageParseException`), đẩy thẳng vào `clearing.incoming.raw.DLT` **không thử lại**, tiếp tục xử lý các bản tin sau trên cùng partition (không bị kẹt). Xem DLT bằng Kafka UI hoặc `kafka-console-consumer.sh --topic clearing.incoming.raw.DLT`.

### 9c. Điện lỗi vẫn vào Điện về / Treo như cũ

Giữa lô 9a, trộn thêm kịch bản `NAME_MISMATCH`, `BAD_ACCOUNT_FORMAT`: điện vẫn rơi đúng vào hàng chờ Treo / Điện về — cơ chế nạp điện (Kafka hay HTTP trực tiếp) không ảnh hưởng tới luồng nghiệp vụ STP phía sau.

### 9d. Duyệt theo lô qua Kafka

checker01 vào Treo (hoặc Cắt treo), chọn nhiều (2–20) hồ sơ đang `PENDING` ở tab *Chờ duyệt* → **Duyệt đã chọn**. `POST /api/{holding,suspense}/cases/approve-batch` trả `202 {batchId, total}` ngay; modal tiến độ hỏi lại `GET /api/approval-batches/{id}` mỗi 2 giây. Mỗi dòng publish lên `clearing.case.approve` (key `paymentId`) sau khi TX ghi lô commit; `ApprovalBatchConsumer` gọi lại `CaseApprovalService.approve` y hệt duyệt từng hồ sơ — hồ sơ có version cũ hoặc TK bị khóa thì dòng đó `SKIPPED` kèm mã lỗi, không làm hỏng các dòng còn lại (B1, B2); modal báo `done = true` khi hết dòng `QUEUED`.
