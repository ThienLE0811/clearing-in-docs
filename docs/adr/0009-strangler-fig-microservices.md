# ADR 0009 — Giai đoạn 2: tách dần theo Strangler Fig, giữ `clearing-core` không tách, không triển khai cloud

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-30 (buổi 63, mở đầu giai đoạn 2)
- **Bối cảnh liên quan:** architecture.md §1.4, §4 (R1–R5), §12 (kiến trúc đích); roadmap Sprint 7–12 (buổi 63–108); ADR 0001 (ranh giới Mock T24), ADR 0008 (modular monolith giai đoạn 1), ADR 0015 (khung casework dùng chung)

## Bối cảnh

Giai đoạn 1 kết thúc ở tag `v1.0` (buổi 62) với một modular monolith: một app Spring Boot, một database hai schema (`clearing`, `t24`), ranh giới module giữ bằng ArchUnit (R1–R4). Sau `v1.0` còn ba việc nữa làm thẳng trên `main`: V7 (quản trị tham số), V8 (tra soát), V9 (hậu kiểm Cắt treo).

Giai đoạn 2 (buổi 63–108) tách dần sang microservice. Cần chốt trước khi viết dòng code đầu tiên: tách bao nhiêu, tách cái nào, theo thứ tự nào, và — câu hỏi mà roadmap không trả lời tường minh — **chạy ở đâu sau khi tách**.

Động cơ tách ở đây là **học hệ phân tán**, không phải vì tải: hệ thống xử lý vài nghìn điện một ngày, một process thừa sức. Điều này quyết định mọi đánh đổi bên dưới — ưu tiên giá trị học và tính đúng đắn, không ưu tiên throughput hay khả năng scale độc lập.

### Số liệu làm căn cứ

Đếm import chéo giữa các package trên `v1.1` (`A <- B(n)`: A import n lần từ B):

| Package | Phụ thuộc ra ngoài |
|---|---|
| `casework` | `payment`(59) `common`(41) `auth`(22) `corebanking`(13) `parameter`(4) `stp`(2) |
| `monitoring` | `payment`(34) `common`(10) `corebanking`(8) `casework`(5) `stp`(4) `auth`(4) |
| `stp` | `payment`(19) `corebanking`(15) `parameter`(10) `common`(1) |
| `holding` / `suspense` | `casework`(11) `payment`(4) — mỗi cái ~110 dòng |
| `repair` | `casework`(8) `payment`(1) — 59 dòng |
| `ingest` | `common`(11) `payment`(7) `corebanking`(5) |
| `dashboard` | `payment`(6) `corebanking`(3) `parameter`(2) |
| `report` | `common`(4) `payment`(3) |
| `investigation` | `payment`(5) `common`(4) `auth`(2) |
| `mockt24` | **không phụ thuộc package nào** |

Ba kết luận rút thẳng từ bảng:

1. `payment` bị import ~138 lần từ 10 package — nó là **shared kernel**, không phải ứng viên tách.
2. `mockt24` phụ thuộc 0 package khác — đường cắt sạch nhất repo, nhờ P1/R1 giữ kỷ luật suốt giai đoạn 1.
3. `report` + `dashboard` cộng lại chỉ 18 import, trong đó `payment`(9) là toàn bộ chỗ phải cắt — rẻ hơn nhiều so với cảm giác ban đầu.

## Quyết định

**1. Tách dần theo Strangler Fig, không viết lại.** Mỗi sprint tách đúng một service ra khỏi monolith; phần chưa tách tiếp tục chạy như cũ. Không có "bản v2 viết lại từ đầu" chạy song song.

**2. Năm app, trong đó `clearing-core` giữ nguyên là monolith lõi.** `gateway`, `ingest-service`, `clearing-core`, `t24-service`, `reporting-service` (architecture.md §12.1). `clearing-core` giữ `payment`, `stp`, `casework` (+ `repair`, `holding`, `suspense`), `monitoring`, `parameter`, `investigation`.

Không tách `holding` / `suspense` / `repair` dù chúng là ba menu riêng: mỗi cái chỉ ~110 dòng, toàn bộ logic nằm ở `casework` dùng chung, và cả ba cùng ghi `work_cases` + `incoming_payments` + `payment_events` trong **một transaction** (P2, P3). Tách ra là mua saga/bù trừ mà không đổi lại được gì.

Năm app **không cùng hạng**, và phải nói rõ điều này khi mô tả hệ thống: chỉ `ingest-service` và `clearing-core` mang nghiệp vụ clearing; `t24-service` là hệ thống *ngoài* được giả lập; `reporting-service` chỉ đọc; `gateway` không có DB lẫn nghiệp vụ.

**3. Thứ tự tách: `t24-service` → `gateway` → `ingest-service` → `reporting-service`** (Sprint 8 → 9 → 10 → 11, theo roadmap). Tiêu chí: ranh giới đã rõ nhất đi trước, để mỗi lần tách là một bước nhỏ kiểm chứng được.

**4. Nhánh `microservices` tách từ tag `v1.1`, không phải `v1.0`.** `v1.1` = `d621559` = `main` tại buổi 63, gồm cả V7/V8/V9. Roadmap buổi 63 và architecture.md §12 ghi "từ tag `v1.0`" là chữ viết trước khi có ba migration đó; chính architecture.md §12.1 lại đã giả định `parameter` (V7) và `investigation` (V8) tồn tại và ở lại `clearing-core` — nên tách từ `v1.0` sẽ mâu thuẫn với kiến trúc đích. Giữ `v1.0` nguyên vẹn làm mốc "bản lõi cho CV".

**5. `main` đóng băng ở monolith.** `microservices` không merge ngược về `main`. Sửa lỗi cần cho bản demo thì vá trên `main` như thường lệ. Đây là áp lại đúng nếp đã dùng cho Sprint 5 (`develop` không merge vào `main` khi chưa có hạ tầng cloud).

**6. Giao tiếp: chọn đồng bộ hay bất đồng bộ theo từng cặp, có lý do** (architecture.md §12.2).

| Từ → Đến | Kiểu | Vì sao |
|---|---|---|
| `clearing-core` → `t24-service` | HTTP đồng bộ | Cần kết quả hạch toán ngay; đúng tiền nhờ idempotency theo `posting_ref` + inquiry (P5) |
| `ingest-service` → `clearing-core` | Kafka + Transactional Outbox | Core dừng thì vẫn nhận được điện, không mất |
| `clearing-core` → `reporting-service` | Kafka, `payment_events` làm outbox | Phía đọc không truy vấn DB của core; chấp nhận nhất quán trễ |

**7. Mỗi service một database logic.** Không service nào đọc bảng của service khác. Khi chạy local được phép gom thành **một PostgreSQL instance với nhiều schema** để tiết kiệm tài nguyên — ranh giới vẫn giữ bằng quyền truy cập và code review, không phải bằng việc có nhiều process DB.

**8. Giữ bảng user trong `coredb` làm dữ liệu tham chiếu.** 14 chỗ import `UserRepository` và 14 chỗ import entity `User`, tập trung ở `casework` (22 import) — dùng để hiển thị tên Maker/Checker, nạp một câu cho cả trang (`CaseDtoAssembler`). Khi `gateway` cầm xác thực (RS256 + JWKS), nó chịu trách nhiệm *xác thực*; `clearing-core` vẫn giữ bảng user để *tra tên*. Gọi HTTP sang gateway cho mỗi dòng danh sách là N+1 qua mạng, loại.

**9. Không triển khai cloud ở giai đoạn 2.** Đích triển khai là **`docker compose --profile ms`** chạy trên máy (DoD Sprint 7: "system test hộp đen chạy trên docker compose"; DoD buổi 69: "`docker compose --profile ms up` chạy được cả hệ thống"). Sprint 12 là Kubernetes **local bằng `kind`** và được đánh dấu **tùy chọn**; mục tiêu của nó là T39 (2 replica không chạy job trùng) và T40 (cập nhật cuốn chiếu không mất điện), không phải "có bản chạy trên mạng".

**Bản production giữ nguyên monolith trên Render** (`render.yaml`: 1 web service free, region Singapore, Neon PostgreSQL + Upstash Redis + Aiven Kafka). Bản demo bấm-vào-là-chạy có giá trị hơn một hệ 5 service ngủ gật vì cold start dây chuyền.

**10. Phân rã service không đồng nghĩa với topology đóng gói.** Giữ hai cách đóng gói trên cùng một code: `all-in-one` (gom module vào một process, dùng cho Render) và `distributed` (5 process, dùng cho compose profile `ms` và system test). Ranh giới giữ trong code bằng ArchUnit; gom bao nhiêu module vào một JVM là quyết định lúc **đóng gói**, đổi được bất cứ lúc nào. Buổi 64 đã đi theo mô hình này: `mockt24` thành module riêng nhưng vẫn chạy chung app.

**11. Điều không được đổi.** P1–P8 và bất biến I1–I4 giữ nguyên. Sau **mỗi** lần tách, bản hộp đen của T13, T24, T25, T44 phải xanh: không ghi tiền hai lần, số dư TK TTTN khớp danh sách điện đang ở TK TTTN. Số liệu nền ở `docs/baseline.md` là mốc để so sánh sau mỗi lần tách.

## Phương án đã cân nhắc và loại

**Viết lại từ đầu thành 5 service (big bang).** Loại: mất toàn bộ bộ test đang xanh làm lưới an toàn; không có bước trung gian nào kiểm chứng được; và phần lớn code viết lại sẽ y hệt bản cũ. Strangler Fig cho phép sau mỗi sprint vẫn có một hệ chạy được.

**Tách thêm `holding` / `suspense` / `repair` thành service riêng.** Loại vì lý do ở Quyết định 2 — số liệu coupling cho thấy chúng là lớp vỏ mỏng trên `casework`.

**Đổi thứ tự: `reporting-service` lên trước `gateway`.** Có cân nhắc nghiêm túc: `reporting` là đường cắt rẻ thứ nhì (18 import, chỉ đọc, R4 đã cấm nó gọi `PaymentStateMachine`) nhưng lại dạy thứ giá trị nhất — CQRS, nhất quán trễ, outbox; làm sớm thì có cả phần còn lại của lộ trình để sống chung với consumer lag. `gateway` thì ngược lại: đắt về hạ tầng (RS256, JWKS), dạy ít về phân tán, và không service nào chặn vì thiếu nó.

**Chưa đổi**, vì roadmap đã chi tiết hoá Sprint 9–11 tới từng buổi; đảo thứ tự phải viết lại ba sprint. Nếu tới Sprint 8 vẫn thấy đáng đổi thì ghi một ADR bổ sung rồi hãy đổi, đừng đổi lặng lẽ.

**Deploy 5 service lên Render hoặc cloud khác.** Loại. Render free tier tính instance-hours dùng chung và cho service ngủ sau ~15 phút không có request, nên 5 service nối nhau sẽ **cold start dây chuyền** — gateway tỉnh, rồi core tỉnh, rồi t24 tỉnh, demo chết trước khi chạy xong. Trả tiền thì khoảng $7/service/tháng cho một dự án học là không đáng. Nếu sau này vẫn muốn có bản chạy thật, hướng rẻ nhất là **một VM chạy `docker compose`** (Oracle Cloud Always Free ARM 4 vCPU/24 GB, hoặc Hetzner khoảng €7/tháng cho 4 vCPU/8 GB) — mua RAM một lần thay vì thuê 5 process PaaS. Ghi lại ở đây để khỏi phải nghĩ lại từ đầu. (Con số free tier thay đổi thường xuyên; kiểm lại trước khi dựa vào.)

**Tách nhánh từ `v1.0` đúng câu chữ roadmap.** Loại vì lý do ở Quyết định 4: sẽ mất V7/V8/V9 và mâu thuẫn với chính architecture.md §12.1.

## Hệ quả

**Tích cực**

- Mỗi sprint kết thúc bằng một hệ chạy được và một bộ test xanh, không có giai đoạn "đang viết lại, chưa chạy được".
- `clearing-core` giữ nguyên transaction cục bộ cho phần khó nhất (trạng thái điện + hồ sơ + event), nên `UNIQUE`, `CHECK`, `@Version` vẫn là chốt chặn thật, không phải bù trừ bằng saga.
- Không có hoá đơn cloud; không có ràng buộc hạ tầng nào chặn tiến độ học.
- Khi được hỏi "vì sao chỉ tách 5, vì sao không deploy", có câu trả lời bằng số liệu thay vì bằng cảm tính — đây là điểm mạnh khi trình bày dự án, không phải điểm yếu cần che.

**Cần lưu ý**

- ArchUnit vẫn là tuyến phòng thủ chính cho tới khi service thật sự tách ra; phải mở rộng R1–R4 theo từng lần tách, không được `@Disabled`.
- Tách `reporting-service` sẽ cắt chỗ `dashboard` import `parameter`(2): thẻ đối soát cần biết TK TTTN theo kênh. Hai cách rẻ: đẩy danh sách TK vào event, hoặc gọi `clearing-core` một lần lúc khởi động. Chốt khi tới Sprint 11.
- `corebanking` là **client**, không phải service: 5 package import nó. Khi `t24-service` tách ra, nó thành thư viện dùng chung — ứng viên module Maven riêng ở buổi 64.
- Hạ tầng cloud hiện tại của bản `main` là trial/free tier của bên thứ ba (Aiven cho Kafka, Upstash cho Redis, Neon cho PostgreSQL). Cần theo dõi hạn dùng: nếu Kafka tắt thì bản Render với `INGEST_MODE=kafka` sẽ không nhận được điện.
- Giai đoạn 2 kéo tới tháng 5/2027 trong khi `main` đóng băng — mọi tính năng nghiệp vụ mới (nếu có) phải chọn một bên, không làm cả hai.
