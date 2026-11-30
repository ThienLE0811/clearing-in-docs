# Số liệu nền trước khi tách microservice (buổi 63)

Đo trên bản lõi (tag `v1.1`, commit `d621559`) để làm mốc so sánh sau mỗi lần tách service ở giai đoạn 2 (ADR 0009). Không đo trên `main`/Render — đo ở máy local, profile `core` (1 app, 1 PostgreSQL), không bật Kafka/Redis/circuit breaker giả lập lỗi.

## Cách đo

- `docker compose -f infra/docker-compose.yml --profile core up -d` (chỉ PostgreSQL).
- App chạy riêng một tiến trình, biến môi trường cô lập tường minh — không dùng app đang chạy sẵn trong IDE, và không dựa vào suy luận cổng mặc định (xem ghi chú sự cố bên dưới):
  ```bash
  SERVER_PORT=8080 \
  T24_BASE_URL="http://localhost:8080/mock-t24/api" \
  DB_URL="jdbc:postgresql://localhost:5432/clearing_in" \
  DB_USERNAME=clearing_in DB_PASSWORD=clearing_in \
  ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev
  ```
- Bắn 1.000 điện kịch bản `VALID` qua Simulator (`POST /api/simulator/batches`, chia lô 500 vì `SimulatorBatchRequest.count` giới hạn `@Max(500)`), bằng `infra/baseline/run-baseline.sh`.
- Đo thời gian gửi API, thời gian tới khi toàn bộ điện ra khỏi `RECEIVED`/`PROCESSING`, và độ trễ từng điện (`received_at` → `updated_at`).

## Kết quả (30/11/2026)

| Chỉ số | Giá trị |
|---|---|
| Số điện | 1.000 (100% `VALID`) |
| Thời gian gửi lô qua API | 11.38 s |
| Tổng thời gian xử lý (tới khi hết `PROCESSING`) | 18.66 s |
| Thông lượng | ~53.6 điện/s |
| Độ trễ một điện (`received_at → updated_at`) | avg 2383.6 ms · p50 2501.3 ms · p95 4106.5 ms · max 4259.2 ms |
| Kết quả | 1000/1000 `POSTED_SUCCESS`, 0 lỗi |
| Bất biến | 1000 bút toán T24 — đúng 1 bút toán cho mỗi điện, không ghi tiền hai lần |

Máy đo: Windows, PostgreSQL 16 trong Docker Desktop (container `clearing-in-postgres-1`), không có tải nào khác chạy song song tại thời điểm đo.

## Dùng số liệu này thế nào

Sau mỗi lần tách service (Sprint 8–11), lặp lại đúng kịch bản trên với hệ nhiều service (`docker compose --profile ms`) và so với bảng trên. Theo ADR 0009 mục "Điều không được đổi": bất biến I1–I4 phải giữ nguyên (không ghi tiền hai lần), còn **thông lượng/độ trễ được phép xấu đi** — mục tiêu giai đoạn 2 là học kiến trúc phân tán, không phải tối ưu hiệu năng. Nếu độ trễ tăng vọt bất thường (ví dụ p95 tăng gấp nhiều lần so với 4.1 ms ở đây) thì đáng xem lại thiết kế chặng đó (ví dụ gọi đồng bộ ở nơi lẽ ra nên bất đồng bộ), chứ không phải triệu chứng "service hoá thì chậm hơn là bình thường".

## Ghi chú sự cố khi đo (để không lặp lại)

Lần đo đầu tiên bị lỗi: app baseline chạy ở cổng 8081 bằng property `--server.port`, nhưng `application.yml` đọc `T24_BASE_URL` mặc định qua **biến môi trường** `PORT`/`SERVER_PORT` (không phải property Spring), nên app vẫn gọi Mock T24 ở cổng 8080 — khi đó là app khác đang chạy sẵn trong IDE, nối DB Neon dev (cloud). 1.000 bút toán test đã bị ghi nhầm vào Neon; đã rà soát bằng mốc thời gian nhúng trong `posting_ref` (epoch ms) và `posted_at`, xác nhận khớp tuyệt đối tổng tiền, rồi khôi phục số dư 15 tài khoản bị ảnh hưởng và xóa đúng 1.000 dòng `ledger_entries` ô nhiễm trong một transaction. `clearing.incoming_payments` trên Neon không bị ảnh hưởng (điện được ghi đúng vào DB local qua `DB_URL` đã set tường minh).

**Rút kinh nghiệm:** khi cô lập một app để test/đo, phải (1) tắt hẳn app khác đang chạy sẵn trên cùng máy, hoặc (2) truyền mọi biến môi trường mà cấu hình phụ thuộc — không chỉ property dòng lệnh — một cách tường minh, đặc biệt với cấu hình nào đọc theo biến môi trường thay vì theo Spring property (ở đây là `PORT`/`SERVER_PORT` trong `application.yml`).
