# Kiến trúc hệ thống — Clearing In (Hệ thống Xử lý Điện Tiền Về)

> **Loại tài liệu:** Tài liệu kiến trúc (`docs/architecture.md`) · **Phiên bản:** 1.4 — 27/11/2026 (bổ sung **Quản trị tham số** — package `parameter`, migration V7 — và **Tra soát** — package `investigation`, migration V8) · 1.3 — 17/11/2026 (tách Điện về, Treo, Cắt treo, Monitoring thành 4 chức năng; khung hồ sơ `casework`) · 1.2 — 09/11/2026 (sơ đồ tổng thể, §1.4, §12 kiến trúc đích giai đoạn 2) · **Tác giả:** thien.lv
> **Dựa trên:** Master Plan v4.2 (27/11/2026). Master plan là **đặc tả** (làm gì, từng bảng, từng API); tài liệu này là **bản đồ** (hệ thống gồm những khối nào, nối với nhau ra sao, vì sao như vậy). Khi hai tài liệu lệch nhau, sửa cho khớp trước khi code tiếp.
> **Cách đọc:** §1–§4 đọc trước khi bắt đầu dự án; §5–§8 đọc lại đầu mỗi sprint; §9–§11 dùng khi viết ADR, ôn phỏng vấn và cập nhật cuối dự án.

## Mục lục

0. Sơ đồ tổng thể
1. Bối cảnh, ràng buộc và mục tiêu chất lượng
2. Sơ đồ ngữ cảnh
3. Sơ đồ container
4. Sơ đồ thành phần bên trong ứng dụng
5. Góc nhìn dữ liệu và tiền
6. Góc nhìn runtime
7. Góc nhìn triển khai
8. Các cơ chế xuyên suốt
9. Quyết định kiến trúc (ADR)
10. Rủi ro, nợ kỹ thuật và hướng mở rộng
11. Thuật ngữ
12. Kiến trúc đích giai đoạn 2 (microservice)

---

## 0. Sơ đồ tổng thể

Toàn bộ hệ thống trên một hình: ai dùng, điện vào từ đâu, ứng dụng gồm những module nào, nói chuyện với Mock T24 ra sao và lưu dữ liệu ở đâu. Các mục sau phóng to từng phần của hình này.

![Sơ đồ tổng thể hệ thống Clearing In](images/architecture-overview.svg)

Cách đọc nhanh, theo một điện đi qua hệ thống:

1. **Điện vào:** Simulator sinh bản tin của 4 kênh, gửi thẳng vào `ingest` (giai đoạn A) hoặc qua Kafka (giai đoạn B, Sprint 5).
2. **Xử lý tự động:** `ingest` lưu điện rồi giao cho `stp + posting`; `PostingExecutor` là chỗ **duy nhất** gọi T24 để hạch toán, qua `corebanking` (HTTP, có circuit breaker).
3. **Điện lỗi vào hàng chờ, chưa hạch toán:** lỗi người hưởng vào **Treo** (Maker chọn ghi Có TK KH hoặc chuyển vào TK trung gian TTTN); lỗi dữ liệu, cần kiểm tra, hết lượt retry vào **Điện về** (Maker sửa, Checker duyệt, chạy lại STP).
4. **Điện ở TK TTTN vào Cắt treo:** Maker chọn Báo có hoặc Trả lại. Ba hàng chờ dùng chung khung hồ sơ Maker–Checker `casework`; mọi bút toán vẫn đi qua `PostingExecutor`.
5. **Lỗi kỹ thuật:** `monitoring` (RetryJob, RecoveryJob, Inquiry) tự phục hồi; bút toán Treo / cắt treo lỗi hiện trên Monitoring để Operator **chuyển xử lý lại** về hàng chờ. Không bao giờ ghi tiền hai lần.
6. **Mọi thay đổi trạng thái** đi qua `payment` (state machine + `payment_events` + hồ sơ `work_cases`) và nằm trong schema `clearing`; số dư và bút toán chỉ nằm trong schema `t24` của Mock T24.
7. **Tham số và tra soát (v1.4):** TK hạch toán, convert tên, black list, tham số kiểm tra điện nằm trong DB (`parameter`, V7). ADMIN đề xuất, CHECKER duyệt, và `stp` / `casework` / `dashboard` đọc qua cache. Điện đã hạch toán thành công có thể được lập **tra soát** (`investigation`, V8). Tra soát có Maker–Checker riêng và không di chuyển tiền.

> Ảnh SVG chưa vẽ hai package `parameter` và `investigation` (thêm sau khi vẽ ảnh). Sơ đồ thành phần đúng nhất là §4.

> Sơ đồ này là ảnh SVG nên hiển thị được ở mọi trình xem Markdown (file nguồn: `docs/images/architecture-overview.svg`). Các sơ đồ ở những mục sau viết bằng **Mermaid**: GitHub / GitLab hiển thị sẵn; IntelliJ và VS Code cần bật hỗ trợ Mermaid trong phần xem trước Markdown; bản PDF đi kèm đã có đủ hình.

---

## 1. Bối cảnh, ràng buộc và mục tiêu chất lượng

### 1.1 Bài toán

Ngân hàng nhận **điện chuyển tiền đến** từ 4 kênh (CITAD HO, CITAD HCM, VCB, BIDV). Với mỗi điện, Clearing In phải: lưu bản tin gốc, kiểm tra, **ghi Có vào tài khoản khách hàng trên core banking T24** một cách tự động (STP). Điện không ghi Có được thì vào một hàng chờ có người phụ trách: **Điện về** (sửa rồi chạy lại) hoặc **Treo** (chọn ghi Có TK KH hay chuyển vào TK trung gian); điện ở TK trung gian được **cắt treo** (Báo có / Trả lại). Cả ba theo quy trình Maker–Checker. Lỗi kỹ thuật phía T24 thì tự phục hồi mà **không bao giờ ghi tiền hai lần**; bút toán lỗi được đưa lên **Monitoring** để chuyển xử lý lại.

Giao diện có 6 menu: Dashboard, Điện về, Treo, Cắt treo, Monitoring, Báo cáo (master plan §6.0).

### 1.2 Ràng buộc

| Mã | Ràng buộc | Ảnh hưởng đến kiến trúc |
|---|---|---|
| C1 | Dự án học tập, chạy **1 instance** trên máy cá nhân | Scheduler không cần khóa phân tán (ShedLock để sau); không có HA |
| C2 | T24 và 4 kênh đều **tự mock** | Mock T24 nằm cùng JVM nhưng chỉ được gọi qua HTTP, có schema riêng (P1) |
| C3 | Chỉ VND | Không có dịch vụ tỷ giá; vẫn giữ cột `currency` |
| C4 | Java 21, Spring Boot 3.x (chốt phiên bản ở buổi 1), PostgreSQL 16, Angular + NG-ZORRO | Một deployable backend (modular monolith, §1.4) + một SPA |
| C5 | Kafka và Redis chỉ có từ Sprint 5 | Cổng nhận điện và cache phải thay được bằng cấu hình, không sửa nghiệp vụ |
| C6 | Làm ngoài giờ, ~62 buổi | Ưu tiên cơ chế đơn giản, kiểm chứng được bằng test, thay vì hạ tầng nặng |

### 1.3 Mục tiêu chất lượng

Xếp theo thứ tự ưu tiên. Khi hai mục tiêu xung đột, mục tiêu đứng trên thắng.

| Mã | Mục tiêu | Kịch bản đo được | Cơ chế chính | Test |
|---|---|---|---|---|
| QG1 | **Đúng tiền** — không mất điện, không ghi tiền hai lần | Gửi trùng, retry, timeout, app sập giữa chừng, làm lại sau khi lỗi: mỗi điện có đúng 1 bút toán ghi Có KH (hoặc 1 vào TK TTTN + 1 cắt treo) | Chống trùng nhiều lớp, `posting_ref` theo chặng và hồ sơ, inquiry trước khi làm lại, chỉ làm lại khi chắc chắn chưa hạch toán, khóa trong T24 | T2, T3, T5, T7, T13, T24, T44 |
| QG2 | **Đối soát được** — biết tiền đang ở đâu, điện lỗi luôn có người phụ trách | Số dư TK TTTN = Σ điện đang ở TK TTTN (I1); điện chưa hạch toán luôn nằm ở hàng chờ Điện về / Treo (I4) | Trạng thái điện theo vị trí tiền, hồ sơ mở trong cùng TX, `CHECK (balance >= 0)`, thẻ đối soát | T19–T21, T25, T27 |
| QG3 | **Truy vết được** — biết ai làm gì, lúc nào, với điện nào | Mỗi lần đổi trạng thái điện có đúng 1 event; mỗi thao tác hồ sơ có event; mọi log có `correlationId` | `PaymentStateMachine` + `payment_events`, lịch sử `work_cases`, MDC | T6, T11 |
| QG4 | **Chịu lỗi T24** — T24 chậm, COB, sập thì hệ thống không treo cứng và tự hồi phục | T24 trả 503 100% → circuit breaker mở, điện chờ retry; T24 về `ONLINE` → điện tự thành công | Resilience4j, `RetryJob`, `RecoveryJob`, backoff | T12, T14, T15, T23 |
| QG5 | **Kiểm soát nghiệp vụ** — không ai tự duyệt hồ sơ mình gửi, không duyệt trùng, hai Maker không cùng giữ một hồ sơ | 2 Checker duyệt cùng lúc → 1 thành công; 2 Maker nhận cùng lúc → 1 nhận được | Maker–Checker, `@Version`, nhận GD có điều kiện, partial unique index | T8–T10, T22, T44 |
| QG6 | **Dễ hiểu, dễ tách** — giải thích được trong 5 phút, tách Mock T24 ra app riêng chỉ bằng đổi URL | ArchUnit xanh; đổi `clearing.t24.base-url` là đủ | Package theo tính năng, ranh giới P1 | ArchUnit |

### 1.4 Kiểu kiến trúc: modular monolith, chưa tách microservice

**Quyết định (ADR 0008):** một ứng dụng Spring Boot duy nhất, chia module theo tính năng, ranh giới giữa các module được kiểm bằng ArchUnit. Ranh giới "giữa các dịch vụ" duy nhất là Mock T24, luôn gọi qua HTTP.

| Tiêu chí | Nếu tách microservice | Modular monolith (đã chọn) |
|---|---|---|
| Người làm | Lợi ích chính của microservice là nhiều nhóm làm và deploy độc lập; dự án 1 người không hưởng được | Một repo, một lần build, đổi chéo module dễ |
| Nhất quán dữ liệu | Đổi trạng thái điện, ghi event, mở / đóng hồ sơ xử lý nằm ở nhiều service → cần saga, outbox, bù trừ | Một DB, transaction cục bộ; `UNIQUE`, `CHECK`, `@Version` giữ đúng dữ liệu |
| Vận hành | Nhiều DB, service discovery, gateway, tracing phân tán, nhiều pipeline | `docker compose` + chạy một app |
| Mục tiêu học | Thời gian dồn vào hạ tầng thay vì transaction, locking, idempotency | Bài học hệ phân tán (timeout, kết quả không rõ, idempotency, circuit breaker) **vẫn có** nhờ ranh giới HTTP với Mock T24 |
| Thời gian | Thêm nhiều sprint | Vừa 62 buổi |

**Khi nào mới nên tách:** có nhiều nhóm cùng làm; một phần cần mở rộng khác hẳn phần còn lại (ví dụ nhận điện tải cao); cần deploy hoặc cô lập lỗi độc lập.

**Nếu muốn luyện microservice sau v1.0, tách theo thứ tự** (chi tiết ở §12 và giai đoạn 2 của lộ trình, buổi 63–108):

| Thứ tự | Tách gì | Vì sao làm được | Học thêm |
|---|---|---|---|
| 1 | Mock T24 thành app riêng | Đã gọi qua HTTP, schema riêng, ArchUnit giữ ranh giới; chỉ đổi `clearing.t24.base-url` | Hai process, mạng thật, deploy riêng |
| 2 | `ingest` thành service nhận điện, nói chuyện với lõi qua Kafka | Đã có topic và consumer ở Sprint 5 | Transactional Outbox, xử lý trùng giữa service |
| 3 | Phần đọc (`dashboard`, `report`) đọc từ bản sao / mô hình đọc riêng | Đã tách đường đọc và ghi (R4) | CQRS, độ trễ nhất quán |

Không nên tách `payment`, `stp` và `casework` (cùng ba menu `repair`, `holding`, `suspense`): chúng cùng đổi trạng thái điện và hồ sơ trong cùng transaction, tách ra chỉ thêm rủi ro mà không có lợi ích.

---

## 2. Sơ đồ ngữ cảnh

Clearing In nhìn từ bên ngoài: ai dùng, nó nói chuyện với hệ thống nào.

```mermaid
flowchart TB
    MK(["Maker"])
    CK(["Checker"])
    OP(["Operator"])
    AD(["Admin"])

    subgraph CH["4 kênh thanh toán (mock bằng Simulator)"]
        C1["CITAD HO / HCM<br/>text phân cách |"]
        C2["VCB<br/>JSON"]
        C3["BIDV<br/>XML"]
    end

    CI["Clearing In<br/>nhận điện, STP, Điện về, Treo, Cắt treo,<br/>monitoring, dashboard, báo cáo"]
    T24["Core banking T24 (mock)<br/>tài khoản, bút toán, inquiry"]

    CH -->|"bản tin điện đến"| CI
    MK -->|"nhận GD, sửa, gửi duyệt<br/>(Điện về, Treo, Cắt treo)"| CI
    CK -->|"duyệt / trả về"| CI
    OP -->|"inquiry, chuyển xử lý lại,<br/>đổi chế độ Mock T24"| CI
    AD -->|"xem, quản trị"| CI
    CI -->|"tra cứu TK, hạch toán, inquiry, số dư TK TTTN"| T24
```

| Đối tác | Hướng | Giao thức | Nội dung | Ghi chú |
|---|---|---|---|---|
| 4 kênh | vào | HTTP (Sprint 1–4) → Kafka (Sprint 5) | Bản tin theo format riêng từng kênh | Do Simulator sinh; khóa chống trùng `(channel, source_ref)` |
| T24 | ra | HTTP JSON, header `X-Internal-Key`, `X-Correlation-Id` | 4 API: tra cứu TK, số dư TK nội bộ, hạch toán, inquiry | Hạch toán idempotent theo `postingRef` (master plan §4.2) |
| Người dùng | vào | HTTPS JSON + JWT | 4 vai trò MAKER, CHECKER, OPERATOR, ADMIN | Ma trận quyền ở master plan §8 |
| Ngoài phạm vi | — | — | Điện đi / hoàn trả thật, đối soát với NHNN, SSO | Xem §10 |

---

## 3. Sơ đồ container

Các khối chạy được độc lập (process hoặc kho dữ liệu).

> **Từ buổi 70 (Sprint 8, ADR 0010):** `clearing-app` và `t24-service` là **hai process riêng**, mỗi process một database riêng. **Từ Sprint 9 (buổi 76–79, ADR 0011):** thêm `gateway` (:8000) làm cổng vào duy nhất cho Angular. **Từ Sprint 10 (buổi 81–90, ADR 0012):** tách `ingest-service` (:8070, DB `ingestdb`) sở hữu bản tin gốc, parse 4 kênh, chống trùng lần đầu, Simulator và Transactional Outbox gửi sự kiện `PaymentReceived` qua Kafka (`clearing.payments.received`) sang `clearing-app` (`clearing-core`); `gateway` định tuyến `/api/simulator/**` và `/api/ingest/**` sang `ingest-service`, mọi `/api/**` còn lại sang `clearing-app`. Sơ đồ dưới đây mô tả trạng thái hiện tại sau Sprint 10.

```mermaid
flowchart TB
    U(["Người dùng<br/>trình duyệt"])

    SPA["Angular SPA<br/>NG-ZORRO, :4200"]

    subgraph GWJVM["gateway — JVM riêng (WebFlux), :8000"]
        GW["Gateway<br/>/api/simulator/**, /api/ingest/** → ingest-service<br/>/api/** còn lại → clearing-app · CORS · X-Correlation-Id<br/>xác thực JWT RS256 (lớp 1) · rate limit Simulator · retry GET"]
    end
    subgraph INGJVM["ingest-service — JVM riêng, :8070"]
        ING["Ingest Service<br/>parse 4 kênh · Simulator · /api/ingest/messages<br/>OutboxRelay · /internal/outbox/stats<br/>xác thực lại JWT (claims) + @PreAuthorize (lớp 2)"]
    end
    subgraph APPJVM["clearing-app — JVM riêng, :8080"]
        APP["Clearing Core<br/>consumer clearing.payments.received · STP · Điện về/Treo/Cắt treo<br/>ký JWT RS256 · /.well-known/jwks.json · @PreAuthorize (lớp 2)"]
    end
    subgraph T24JVM["t24-service — JVM riêng, :8090"]
        MT["Mock T24<br/>/mock-t24/api/** · X-Internal-Key theo caller"]
    end

    PGI[("PostgreSQL 16<br/>ingestdb, schema ingest<br/>received_messages + outbox")]
    PGC[("PostgreSQL 16<br/>clearing_in, schema clearing<br/>:5432")]
    PGT[("PostgreSQL 16<br/>t24db, schema t24<br/>:5433")]
    KF[["Kafka<br/>clearing.incoming.raw + DLT<br/>clearing.payments.received + DLT"]]
    RD[("Redis<br/>ingest: idem:* · app: khóa mềm, cache<br/>gateway: rate limit Simulator")]
    JG[["Jaeger (profile ms)<br/>trace gateway → ingest → Outbox → Kafka → core → T24"]]

    U --> SPA
    SPA -->|"HTTP JSON + Bearer<br/>(qua gateway :8000)"| GW
    GW -->|"/api/simulator/**, /api/ingest/**"| ING
    GW -->|"/api/** còn lại"| APP
    GW -->|"GET /.well-known/jwks.json"| APP
    GW -.->|"token bucket theo user"| RD
    ING -->|"JDBC"| PGI
    ING -.->|"idem:*"| RD
    ING -->|"chỉ đọc /admin/accounts<br/>X-Internal-Key riêng"| MT
    ING -->|"OutboxRelay<br/>clearing.payments.received"| KF
    KF -.->|"clearing.incoming.raw"| ING
    KF -->|"consumer, ack sau commit"| APP
    APP -->|"HTTP /internal/outbox/stats"| ING
    APP -->|"HTTP qua mạng<br/>CoreBankingClient, X-Internal-Key"| MT
    APP -->|"JDBC"| PGC
    MT -->|"JDBC"| PGT
    APP -.-> RD
    GW -.->|"OTLP"| JG
    ING -.->|"OTLP"| JG
    APP -.->|"OTLP"| JG
    MT -.->|"OTLP"| JG
```

**Vì sao `CoreBankingClient` luôn gọi qua HTTP, kể cả khi còn chung JVM (trước buổi 70)?** Để timeout, connection refused, latency xảy ra **thật** ở tầng HTTP client ngay từ đầu, và để tách ra process riêng chỉ bằng đổi `clearing.t24.base-url` — không phải viết lại code gọi T24. DB riêng (không còn là schema riêng trong cùng instance) + quy tắc ArchUnit R1 đảm bảo `clearing-app` không "đi tắt" vào dữ liệu của T24 (P1, ADR 0001, ADR 0010).

| Container | Công nghệ | Trách nhiệm | Dữ liệu sở hữu | Có từ |
|---|---|---|---|---|
| Angular SPA | Angular standalone, NG-ZORRO | Menu theo vai trò; nhất quán trễ (hiển thị "đã nhận ở ingest, đang chuyển sang core" + polling, timeline 2 mốc); không chứa nghiệp vụ | Không (chỉ token JWT trong `sessionStorage`, tạm giữ mã điện vừa bắn Simulator) | S1 (cập nhật S10) |
| `gateway` | Spring Cloud Gateway (WebFlux, reactive), OAuth2 Resource Server | Cổng vào duy nhất cho Angular: định tuyến `/api/simulator/**` và `/api/ingest/**` sang `ingest-service`, `/api/**` còn lại sang `clearing-app`; CORS, `X-Correlation-Id`, JWT RS256 qua JWKS (lớp 1), rate limit Simulator (429), retry chỉ GET | Không (stateless, không DB; bucket rate limit ở Redis) | S9 (cập nhật S10) |
| `ingest-service` | Spring Boot (Web, Security, Data JPA, Kafka) | Cửa nhận điện: parse 4 kênh, chống trùng lần đầu (`UNIQUE`, Redis `idem:*`), Simulator, consumer `clearing.incoming.raw`, Transactional Outbox + `OutboxRelay` phát `PaymentReceived`, `GET /api/ingest/messages`, `/internal/outbox/stats` | DB `ingestdb`, schema `ingest` (`received_messages`, `outbox`) | S10 (buổi 81–90) |
| `clearing-app` | Spring Boot (Web, Security, Data JPA, Actuator, Kafka) | `clearing-core`: consumer `clearing.payments.received`, STP, Điện về, Treo, Cắt treo (Maker–Checker), monitoring (lag + outbox backlog), dashboard, báo cáo; **phát hành JWT RS256** và công bố `/.well-known/jwks.json`; tự xác thực và phân quyền (`@PreAuthorize`, vai trò nạp từ DB) | DB `clearing_in`, schema `clearing` | S1 (process riêng từ S8) |
| `t24-service` | Spring Boot, đóng gói `mockt24` | Nguồn sự thật về **số dư và bút toán**; giả lập lỗi; phân biệt caller qua `X-Internal-Key` (`clearing-app`, `ingest-service`) | DB `t24db`, schema `t24` | S2 (process riêng từ S8) |
| PostgreSQL ×3 | PostgreSQL 16 + Flyway | Lưu trữ bền vững, ràng buộc toàn vẹn (`UNIQUE`, `CHECK`, partial index) | Mỗi service quản lý DB/schema riêng (`ingestdb`, `clearing_in`, `t24db`) | S1 (tách dần S8, S10) |
| Kafka | Apache Kafka KRaft, 1 broker | Đệm bản tin thô (`clearing.incoming.raw`) và sự kiện đã chuẩn hóa (`clearing.payments.received`) + DLT | Không là nguồn sự thật | S5 (mở rộng S10) |
| Redis | Redis 7 | `ingest-service`: chống trùng sớm `idem:*`; `clearing-app`: khóa mềm, cache; `gateway`: rate limit Simulator; mọi bên đều fail-open | Không là nguồn sự thật | S5 (mở rộng S9–S10) |
| Jaeger | `jaegertracing/all-in-one`, profile `ms` | Thu thập trace phân tán qua OTLP xuyên `gateway → ingest → Outbox → Kafka → core → T24`, xem trên UI `:16686` | Không là nguồn sự thật | S8 (cập nhật S10) |


---

## 4. Sơ đồ thành phần bên trong ứng dụng

Backend tổ chức **theo tính năng** (package-by-feature). Mũi tên là chiều phụ thuộc được phép. Ba menu Điện về, Treo, Cắt treo là ba package riêng (`repair`, `holding`, `suspense`) dựng trên cùng một khung hồ sơ Maker–Checker (`casework`).

```mermaid
flowchart TB
    ING["ingest<br/>nhận và parse điện"]
    REP["repair<br/>menu Điện về"]
    HOL["holding<br/>menu Treo"]
    SUS["suspense<br/>menu Cắt treo"]
    CASE["casework<br/>khung hồ sơ Maker–Checker"]
    MON["monitoring<br/>retry, recovery, inquiry,<br/>chuyển xử lý lại"]
    DASH["dashboard<br/>thống kê, đối soát"]
    RPT["report<br/>Excel streaming"]
    STP["stp<br/>validation + posting"]
    PAY["payment<br/>trạng thái điện, hồ sơ, state machine"]
    INV["investigation<br/>tra soát điện đã hạch toán"]
    PRM["parameter<br/>tham số + Maker–Checker,<br/>cache 'parameters'"]
    CBC["corebanking<br/>client T24"]
    MT24["mockt24<br/>T24 giả lập"]

    REP --> CASE
    HOL --> CASE
    SUS --> CASE
    MON --> CASE
    ING --> STP
    CASE --> STP
    MON --> STP
    ING --> PAY
    STP --> PAY
    CASE --> PAY
    MON --> PAY
    DASH --> PAY
    RPT --> PAY
    INV --> PAY
    STP --> PRM
    CASE --> PRM
    DASH --> PRM
    STP --> CBC
    CASE --> CBC
    MON --> CBC
    DASH --> CBC
    CBC -. "HTTP, không import" .-> MT24
```

Không vẽ `common` (mọi package đều được dùng) và `auth` (chỉ chặn ở cổng vào, không gọi package nghiệp vụ nào) để sơ đồ gọn. `parameter` và `investigation` có dùng `auth`, nhưng chỉ để tra ai là Maker / Checker. `parameter` là **lá** của đồ thị: chỉ phụ thuộc `common`, `auth`. Bên đọc tham số là `stp` (validation chain, chuẩn hóa tên, cặp TK theo chặng), `casework` (`PaymentHistoryService`, `GET /api/casework/posting-accounts`) và `dashboard` (đối soát TK TTTN). `WorkCase` (hồ sơ) nằm trong `payment` để `stp` mở / đóng hồ sơ trong cùng transaction với lần đổi trạng thái điện mà không phụ thuộc ngược vào `casework`. Trách nhiệm chi tiết từng thành phần ở bảng cuối mục này.

| Quy tắc phụ thuộc | Lý do | Cưỡng chế |
|---|---|---|
| R1. Không package nào ngoài `mockt24` được import `mockt24`; `mockt24` chỉ dùng `common` | Ranh giới P1, tách app được | ArchUnit (master plan §9.2) |
| R2. `payment` chỉ phụ thuộc `common` | Lõi miền (trạng thái điện, hồ sơ, state machine) không biết ai gọi nó; mọi luồng đều đi qua đây (P3) | **Đề xuất** thêm rule ArchUnit thứ 3 |
| R3. Chỉ `stp.posting.PostingExecutor` được gọi `CoreBankingClient.post` | Một chỗ duy nhất quyết định gọi hạch toán → dễ kiểm P2, P5, P8 | **Đề xuất** rule ArchUnit thứ 4 |
| R4. `dashboard`, `report` chỉ đọc, không gọi `PaymentStateMachine` | Tách đường đọc và đường ghi | Review code |
| R5. `repair`, `holding`, `suspense` không gọi lẫn nhau; dùng chung qua `casework` | Ba menu độc lập về nghiệp vụ; phần chung chỉ có một chỗ | **Đề xuất** rule ArchUnit thứ 5 |
| R6. `investigation` chỉ phụ thuộc `payment`, `auth`, `common`; không phụ thuộc `stp`, `casework`, `corebanking` | Tra soát không hạch toán, nên không được có đường nào tới T24 (P2, P8 — master plan §6.10, ADR 0016) | **Đề xuất** rule ArchUnit thứ 6 |
| R7. `parameter` chỉ phụ thuộc `common`, `auth`; bên ngoài đọc tham số qua các lớp đọc (`PostingAccountDirectory`, `ValidationParameterCatalog`, `BlacklistCatalog`, `ParameterSnapshots`) cùng enum / view của chúng, **không** gọi repository hay `ParameterChangeService` | Tham số là dữ liệu nền mà `stp` đọc trên **mọi** điện. Phụ thuộc ngược sẽ tạo vòng `stp ↔ parameter`. Đọc qua một cửa thì cache (`@Cacheable` chỉ ở `ParameterSnapshots`) và quy tắc G8 mới giữ được | **Đề xuất** rule ArchUnit thứ 7 |

Các thành phần quan trọng:

| Thành phần | Vai trò | Gọi T24? | Mở transaction? |
|---|---|---|---|
| `IngestService` | Parse, lưu `RECEIVED` (TX1), phát `PaymentReceivedEvent` | Không | Có (TX1) |
| `StpService` | Chạy chặng `DIRECT`: validation chain (6 rule, rule 6 `BlacklistRule` từ V7; tham số đọc từ `parameter`) → ghi Có KH; lỗi thì điện vào hàng chờ Treo / Điện về | Qua `PostingExecutor` | Nhiều TX ngắn bằng `TransactionTemplate` |
| `PostingExecutor` | Chạy **một chặng** bất kỳ (`DIRECT`, `HOLD`, `CUT_CREDIT`, `CUT_RETURN`): TX-a → gọi T24 ngoài TX → TX-b, cập nhật hồ sơ | **Có** (duy nhất) | Có |
| `PostingCommandFactory` | Suy ra cặp TK Nợ/Có + `posting_ref` từ chặng, hồ sơ và cấu hình | Không | Không |
| `LegResultMapper` | Ánh xạ kết quả T24 → trạng thái đích theo chặng (master plan §5.6) | Không | Không |
| `PaymentStateMachine` | Kiểm tra cặp trạng thái + chặng, ghi đúng 1 event; khi điện vào `REPAIR` / `HOLDING` / `SUSPENDED` thì mở hồ sơ qua `WorkCaseLedger` | Không | Bắt buộc chạy **trong** TX của người gọi |
| `WorkCaseLedger` | Mở / đóng hồ sơ; giữ quy tắc 1 hồ sơ mở mỗi điện (M2) | Không | Chạy trong TX của người gọi |
| `CaseWorkflowService` | Nhận GD, trả lại hàng chờ, sửa, gửi duyệt (M5), trả về — dùng chung cho 3 menu | Tra cứu TK (`getAccount`) | Có |
| `CaseApprovalService` | Duyệt: TX1 sinh ref, đưa điện sang `PROCESSING`; giao `PostingExecutor`. Dùng chung cho duyệt đơn và duyệt lô | Qua `PostingExecutor` | Có |
| `RepairCaseService` / `HoldingCaseService` / `SuspenseCaseService` | Nghiệp vụ riêng từng menu: trường được sửa, hướng hạch toán, kiểm tra riêng | Không trực tiếp | Qua khung |
| `RetryJob` / `RecoveryJob` / `InquiryService` | Phục hồi lỗi kỹ thuật, điện kẹt, timeout; hết lượt retry thì đưa điện về hàng chờ | Qua `PostingExecutor` / `inquire` | Có |
| `CaseTransferService` | Chuyển xử lý lại hồ sơ báo lỗi (M7): đóng hồ sơ cũ, tạo hồ sơ mới | Không | Có |
| `ParameterSnapshots` | Nơi **duy nhất** có `@Cacheable` cho tham số: mỗi loại tham số là một entry cả bảng trong cache `parameters` (TTL 30 giây) | Không | Đọc |
| `PostingAccountDirectory` / `ValidationParameterCatalog` / `BlacklistCatalog` | Cửa đọc tham số cho `stp`, `casework`, `dashboard` (TK theo kênh × vai trò, tham số theo kênh đè `ALL`, black list đang hiệu lực) | Không | Không (đọc qua snapshot) |
| `PostingAccountValidator` | Lúc khởi động kiểm đủ 4 kênh × 3 vai trò TK (G5); thiếu thì app không lên | Không | Đọc |
| `ParameterChangeService` | ADMIN đề xuất, CHECKER duyệt / trả về thay đổi tham số (G1–G8); duyệt mới ghi giá trị thật, xóa cache **sau commit** | Không | Có (một TX mỗi thao tác) |
| `InvestigationService` | Tra soát điện `POSTED_SUCCESS` (master plan §6.10): lập, sửa và gửi lại, duyệt, trả về, xóa mềm; mỗi thao tác 1 event không đổi trạng thái | **Không** | Có (một TX ngắn mỗi thao tác) |
| `HttpCoreBankingClient` | HTTP + timeout + ánh xạ lỗi + circuit breaker | Là cổng ra | Không |

---

## 5. Góc nhìn dữ liệu và tiền

### 5.1 Ai sở hữu dữ liệu gì

| Dữ liệu | Nguồn sự thật | Bản sao / tham chiếu | Ghi chú |
|---|---|---|---|
| Điện, trạng thái, chặng, lịch sử | `clearing.incoming_payments`, `clearing.payment_events` | Redis `idem:*` (chỉ để chặn sớm) | DB là chốt chặn cuối (P4) |
| Hồ sơ xử lý (Điện về, Treo, Cắt treo) | `clearing.work_cases` | Redis `lock:case:*` (khóa mềm) | Trạng thái quy trình và kết quả T24 tách riêng |
| Tra soát điện đã hạch toán | `clearing.payment_investigations` (V8) | Event `INVESTIGATION_*` trong `payment_events` | Không có kết quả T24; xóa mềm (ADR 0016) |
| Người dùng, vai trò | `clearing.users`, `roles`, `user_roles` | Claim trong JWT (30 phút) | Dựng menu theo vai trò |
| Số dư, bút toán | `t24.accounts`, `t24.ledger_entries` — **DB `t24db` riêng, sở hữu bởi `t24-service`** từ buổi 70 (ADR 0010); trước đó là schema `t24` trong cùng DB `clearing_in` | `t24_ref`, `suspense_t24_ref` trên điện; `t24_ref` trên hồ sơ | Liên kết **logic** qua `posting_ref`, không khóa ngoại — từ buổi 70 còn không khóa ngoại được về mặt vật lý (DB khác), chỉ đọc được qua `CoreBankingClient` (HTTP), không bao giờ JOIN SQL |
| TK hạch toán theo kênh (Nostro / TTTN / chờ hoàn trả) | `clearing.posting_accounts` (V7, có `effective_from` / `effective_to`) | Cache `parameters` (30 giây); TK thật trong `t24.accounts` của `t24db` (seed `V1__t24_tables.sql`, chuyển dữ liệu dev qua `infra/migrate-t24-db.ps1`/`.sh` ở buổi 70) | Trước V7 nằm ở `application.yml`. `PostingAccountValidator` kiểm lúc khởi động (G5) |
| Tham số kiểm tra điện, convert tên, black list | `clearing.validation_parameters`, `name_convert_rules`, `blacklist_entries` (V7) | Cache `parameters` (30 giây) | Trước V7 viết cứng trong `FormatRule`, `AccountTypeRule`, `NameNormalizer` |
| Đề xuất / nhật ký thay đổi tham số | `clearing.parameter_changes` (V7) | — | Vừa là hàng chờ duyệt vừa là nhật ký (`old_value` / `new_value` JSON) |
| Bản tin gốc | `incoming_payments.raw_message` | Kafka topic (tạm thời) | Không bao giờ sửa; Điện về sửa trên `credit_*`, `posting_narrative` |

### 5.2 Mô hình tiền

Tiền chỉ di chuyển bằng **bút toán T24** (P8). Điện ở Điện về / Treo **chưa có bút toán**, tiền vẫn ở Nostro. Mỗi điện có tối đa một bút toán rời Nostro và một bút toán rời TK TTTN thành công.

```mermaid
flowchart LR
    N["Nostro kênh<br/>(NOSTRO)"]
    Q["Hàng chờ Điện về / Treo<br/>(chưa hạch toán)"]
    KH["TK khách hàng<br/>(CUSTOMER)"]
    S["TK trung gian kênh<br/>(TTTN, SUSPENSE)"]
    R["TK chờ hoàn trả kênh<br/>(RETURN_PENDING)"]

    N -->|"DIRECT · ref gốc / -D{id}"| KH
    N -.->|"lỗi: chưa có bút toán"| Q
    N -->|"HOLD · ref -H{id}<br/>Treo → TK KH"| KH
    N -->|"HOLD · ref -H{id}<br/>Treo → TTTN"| S
    S -->|"CUT_CREDIT · ref -C{id}<br/>Báo có"| KH
    S -->|"CUT_RETURN · ref -R{id}<br/>Trả lại"| R
```

| Bất biến | Phát biểu | Ở đâu giữ |
|---|---|---|
| I1 | Số dư TK TTTN kênh X = Σ `amount` điện kênh X đang ở TK TTTN (`suspense_t24_ref` có, `cleared_at` rỗng) | Đối soát `getBalance`; test T25 |
| I2 | Mỗi điện ≤ 1 bút toán rời Nostro và ≤ 1 bút toán rời TK TTTN thành công | Chặng mới chỉ bắt đầu từ `REPAIR` / `HOLDING` / `SUSPENDED`; 1 hồ sơ mở mỗi điện; `@Version`; ref theo hồ sơ |
| I3 | TK TTTN không âm | `422 INSUFFICIENT_BALANCE` + `CHECK (balance >= 0 OR account_type = 'NOSTRO')` |
| I4 | Khi không còn điện đang chạy / đang lỗi kỹ thuật: Σ Nợ Nostro = Σ điện `POSTED_SUCCESS` + `SUSPENDED` + `RETURNED`; điện `REPAIR` / `HOLDING` không có bút toán | Test T25 |

### 5.3 Vòng đời một bản ghi điện

| Giai đoạn | Cột được ghi | Ai ghi |
|---|---|---|
| Nhận | `channel`, `source_ref`, `posting_ref`, `current_posting_ref`, `raw_message`, các trường đã parse, `credit_account` / `credit_name` / `posting_narrative` (= giá trị trên điện), `status = RECEIVED`, `posting_leg = DIRECT` | `IngestService` |
| Mỗi lần vào chặng | `status = PROCESSING`, `posting_leg`, `current_posting_ref`, `processing_started_at`, `retry_count = 0`; chép TK đích từ hồ sơ nếu có | `PostingExecutor` / `CaseApprovalService` (TX-a / TX1) |
| Vào hàng chờ | `reason_code`, `reason_message`, `status = REPAIR` hoặc `HOLDING` (lần đầu: `hold_reason_code`, `held_at`) + hồ sơ `ORIGINAL` | `PostingExecutor`, `RetryJob` (qua state machine) |
| Vào TK TTTN | `suspense_account`, `suspense_t24_ref`, `suspended_at`, `status = SUSPENDED` + hồ sơ `CAT_TREO` | `PostingExecutor` (TX-b) |
| Lỗi kỹ thuật | `retry_count`, `next_retry_at`, `status = POSTED_ERROR / POSTING_UNKNOWN` | `PostingExecutor`, `RetryJob` |
| Kết thúc | `t24_ref`, `cleared_at` (nếu qua TK TTTN), `status = POSTED_SUCCESS / RETURNED` | `PostingExecutor`, `InquiryService` |

Vòng đời hồ sơ (`ORIGINAL → PENDING → PROCESSING → AUTHORISED`, `t24_status`) ở master plan §5.7. Chi tiết schema: master plan §7.

---

## 6. Góc nhìn runtime

### 6.1 Bảng các luồng chạy

**Kích hoạt và thực thi**

| Mã | Luồng | Kích hoạt | Luồng / executor | Transaction |
|---|---|---|---|---|
| RT1 | Nhận điện ở `ingest-service` (REST / Simulator) | `POST /api/simulator/*` qua gateway | Request thread + `OutboxRelay` | TX ngắn ghi `received_messages` + `outbox` |
| RT2 | Nhận điện qua Kafka → `clearing-core` | `clearing.incoming.raw` (ingest) & `clearing.payments.received` (core) | 3 consumer thread (`PaymentReceivedConsumer`) | `PaymentIntakeService` TX `REQUIRES_NEW` insert `RECEIVED`, **ack sau commit** |
| RT3 | STP chặng DIRECT | Sự kiện `AFTER_COMMIT` sau TX1 | `stpExecutor` (4–8 thread) | TX2, TX3 ngắn; lỗi thì mở hồ sơ trong TX3 |
| RT4 | Thao tác hồ sơ (nhận GD, sửa, gửi duyệt, trả về) | Maker / Checker trên Điện về, Treo, Cắt treo | Request thread | TX ngắn |
| RT5 | Duyệt Điện về → chạy lại STP | Checker bấm Duyệt | Request thread | TX1 duyệt, TX2 kết quả |
| RT6 | Duyệt Treo (chặng HOLD) | Checker bấm Duyệt | Request thread | TX1 duyệt, TX2 kết quả (+ hồ sơ Cắt treo) |
| RT7 | Duyệt Cắt treo (Báo có / Trả lại) | Checker bấm Duyệt | Request thread | TX1 duyệt, TX2 kết quả |
| RT8 | Retry | `RetryJob` mỗi 30 giây | Scheduler thread | TX "nhận việc" + `SKIP LOCKED`, rồi như chặng |
| RT9 | Timeout → inquiry | `RetryJob` hoặc nút Inquiry | Scheduler / request | TX ngắn |
| RT10 | Phục hồi điện kẹt | `RecoveryJob` mỗi 60 giây | Scheduler thread | TX ngắn |
| RT11 | Chuyển xử lý lại | Operator trên Monitoring | Request thread | Mỗi hồ sơ một TX |
| RT12 | Đối soát TK TTTN | Mở Dashboard | Request thread | Đọc |
| RT13 | Xuất Excel | Người dùng tải báo cáo | Luồng `StreamingResponseBody` | `TransactionTemplate` read-only |
| RT14 | Duyệt theo lô (Sprint 5) | Checker bấm Duyệt đã chọn | Request thread → Kafka consumer | TX ghi lô; mỗi dòng như RT6 / RT7 |
| RT15 | Đề xuất / duyệt tham số (V7) | ADMIN đề xuất, CHECKER duyệt trên menu Quản trị tham số | Request thread | TX ngắn; duyệt: ghi giá trị thật + đóng đề xuất trong 1 TX, xóa cache `parameters` sau commit |
| RT16 | Tra soát (V8) | Maker / Checker trong chi tiết điện `POSTED_SUCCESS` | Request thread | TX ngắn mỗi thao tác, ghi 1 event `INVESTIGATION_*` cùng TX |

**Gọi ra ngoài, chống trùng và xử lý lỗi**

| Mã | Gọi T24 | Khóa chống trùng | Khi lỗi | Sơ đồ |
|---|---|---|---|---|
| RT1 | Chỉ đọc `/admin/accounts` (Simulator) | `UNIQUE (channel, source_ref)` ở `ingestdb` + `idem:*` | Trùng → trả bản ghi cũ; parse lỗi → `400` | §6.2 |
| RT2 | Không | Như RT1 + `UNIQUE (channel, source_ref)` ở `coredb` (`uq_payment_source`) | Sự kiện hỏng → `clearing.payments.received.DLT`; sập trước ack → nhận lại, trùng → ack | §6.2 |
| RT3 | `getAccount`, `post` | `posting_ref` gốc | Lỗi người hưởng → Treo; lỗi dữ liệu / Cần kiểm tra → Điện về; 503 → retry; timeout → inquiry | master plan §3.3 |
| RT4 | `getAccount` (M5) | `@Version`, nhận GD có điều kiện (M8), partial unique index (M2) | 409 / 403 cho người dùng | master plan §5.7 |
| RT5 | `getAccount`, `post` | Ref `-D{id}`, `@Version` | Như RT3; hồ sơ Điện về đóng `ERROR` nếu điện rơi lại vào hàng chờ | master plan §6.1 |
| RT6 | `getAccount` (đích TK KH), `post` | Ref `-H{id}`, `@Version` | Lỗi nghiệp vụ → về `HOLDING`, hồ sơ báo lỗi; 503 → retry; timeout → inquiry | master plan §5.6 |
| RT7 | `getAccount` (Báo có), `post` | Ref `-C{id}` / `-R{id}`, `@Version` | Lỗi nghiệp vụ → về `SUSPENDED`, hồ sơ báo lỗi | master plan §5.6 |
| RT8 | Lại chặng đang dở | `current_posting_ref` | Backoff 1–30 phút; hết 5 lần → điện về hàng chờ của chặng | — |
| RT9 | `inquire`, có thể `post` lại | `current_posting_ref` | Inquiry lỗi → giữ `POSTING_UNKNOWN` | §6.3 |
| RT10 | Gián tiếp | Trạng thái + `@Version` | — | — |
| RT11 | Không | `@Version` + partial unique index (M2) | Hồ sơ chưa chắc chắn chưa hạch toán → 409 `NOT_TRANSFERABLE` | master plan §6.4 |
| RT15 | Không | `version` so tường minh (G3) + partial unique index `uq_one_pending_param_change` (G4) | 409 `PARAMETER_CHANGE_PENDING` / `CONCURRENT_MODIFICATION`; giá trị sai → 400 `INVALID_PARAMETER_VALUE` | master plan §6.9 |
| RT16 | **Không** (R6) | `version` so tường minh (TS4) + partial unique index `uq_one_open_investigation_per_payment` (TS2) | 409 / 403 cho người dùng; điện không đổi trạng thái | master plan §6.10 |
| RT12 | `getBalance` ×4 kênh | — | T24 lỗi → "không lấy được số dư", **không** báo lệch | — |
| RT13 | Không | — | — | — |
| RT14 | Như RT6 / RT7 | Dòng `QUEUED` + `@Version` + ref theo hồ sơ | Dòng hỏng → `SKIPPED`; sập trước publish → `RecoveryJob` phát lại | master plan §6.8 |

### 6.2 Nhận điện qua `ingest-service`, Outbox và Kafka (Sprint 10, ADR 0012)

```mermaid
sequenceDiagram
    autonumber
    participant CH as Kênh / Simulator
    participant GW as gateway (:8000)
    participant ING as ingest-service (:8070)
    participant IDB as ingestdb
    participant RL as OutboxRelay
    participant K as Kafka<br/>clearing.payments.received
    participant CORE as clearing-core consumer
    participant CDB as coredb
    participant STP as StpService

    CH->>GW: POST /api/simulator/messages
    GW->>ING: chuyển tiếp (đã xác thực JWT)
    ING->>ING: parse theo kênh, Redis idem:*
    alt Bản tin lỗi định dạng
        ING-->>CH: 400 (hoặc đẩy clearing.incoming.raw.DLT nếu qua Kafka)
    else Hợp lệ
        ING->>IDB: TX: INSERT received_messages + INSERT outbox
        IDB-->>ING: commit
        ING-->>CH: 201 {receivedMessageId, channel, sourceRef}
        loop Mỗi 500ms (SKIP LOCKED)
            RL->>IDB: SELECT ... WHERE published_at IS NULL FOR UPDATE SKIP LOCKED
            RL->>K: publish key channel:sourceRef (acks=all)
            K-->>RL: ack
            RL->>IDB: UPDATE outbox SET published_at = now()
        end
        K->>CORE: record (PaymentReceived v1)
        alt Sự kiện sai schema / dữ liệu
            CORE->>K: đẩy clearing.payments.received.DLT + ack offset
        else Hợp lệ
            CORE->>CDB: TX REQUIRES_NEW: INSERT incoming_payments (RECEIVED, ingest_received_at) + payment_events
            opt Trùng (channel, source_ref)
                CORE-->>CORE: đọc lại bản ghi cũ, không kích STP
            end
            CORE->>K: ack sau commit
            CORE-->>STP: AFTER_COMMIT, @Async
        end
    end
```

Sập sau khi `ingestdb` commit trước khi `OutboxRelay` publish: dòng `outbox` vẫn còn `published_at IS NULL`, khi `ingest-service` lên lại sẽ publish bù (T34). Relay publish xong nhưng sập trước khi ghi `published_at`, hoặc core commit xong nhưng sập trước khi ack Kafka: sự kiện được gửi lại, `uq_payment_source` ở `coredb` chặn tạo điện trùng và consumer ack để đi tiếp (T35). Điện `RECEIVED` chưa kịp kích STP trong core vẫn được `RecoveryJob` quét lại sau 1 phút (dựa trên `received_at` của core, tách khỏi `ingest_received_at`).

### 6.3 Timeout khi hạch toán → inquiry

Áp dụng cho **mọi chặng**. Khi inquiry thấy đã hạch toán, đích đến tùy chặng: `POSTED_SUCCESS` (`DIRECT`, `HOLD` vào TK KH, `CUT_CREDIT`), `SUSPENDED` (`HOLD` vào TK TTTN), `RETURNED` (`CUT_RETURN`); chặng có hồ sơ thì cập nhật luôn `work_cases` trong cùng transaction. Không bao giờ `post` lại, cũng không cho chuyển xử lý lại, khi chưa có kết quả inquiry (P5).

```mermaid
sequenceDiagram
    autonumber
    participant J as RetryJob / Inquiry
    participant DB as PostgreSQL
    participant EXE as PostingExecutor
    participant T24 as Mock T24

    J->>DB: TX nhận việc (SKIP LOCKED), giữ chỗ next_retry_at
    J->>T24: GET /postings/{current_posting_ref}
    alt 200: đã hạch toán
        J->>DB: TX sang đích theo chặng, lưu ref
    else 404: chưa hạch toán
        J->>DB: TX sang PROCESSING
        J->>EXE: chạy lại cùng chặng, cùng ref
        EXE->>T24: POST /postings
    else Lỗi khi inquiry
        J->>DB: giữ POSTING_UNKNOWN, chờ lần sau
    end
```

### 6.4 Làm rõ thêm so với master plan

Các điểm dưới đây master plan chưa nói rõ; tài liệu này chốt cách làm. Khi viết code, coi như là một phần của đặc tả.

| # | Điểm | Cách làm |
|---|---|---|
| L1 | `RetryJob` "nhận việc" thế nào để hai lần quét không xử lý trùng một điện? | Trong TX nhận việc (có `SKIP LOCKED`): điện `POSTED_ERROR` chuyển luôn sang `PROCESSING` (đặt `processing_started_at`); điện `POSTING_UNKNOWN` giữ trạng thái nhưng đẩy `next_retry_at` lên theo backoff để làm "giữ chỗ". Sau đó mới gọi T24 ngoài TX (P2). |
| L2 | Inquiry gặp lỗi kỹ thuật thì sao? | Giữ `POSTING_UNKNOWN`, tăng `retry_count`; tuyệt đối không `post` lại (P5). Điện `POSTING_UNKNOWN` không bao giờ "hết lượt" sang hàng chờ. |
| L3 | Redis lỗi thì sao? | **Chốt ở buổi 59 (26/11/2026): fail-open ở cả ba chỗ dùng Redis.** Chặn trùng sớm `idem:*` và khóa mềm `lock:case:*` bắt `DataAccessException`, ghi log cảnh báo rồi đi tiếp (coi như "chưa thấy key" / "không ai giữ khóa"); cache dashboard dùng `CacheErrorHandler` nuốt lỗi nên rơi về truy vấn DB thay vì trả 500 (mặc định của Spring Cache là ném tiếp — phải khai báo). Lý do dám làm vậy: không chức năng nào coi Redis là nguồn sự thật (P4) — chống trùng cuối cùng là `uq_payment_source`, giữ hồ sơ là M8 + `@Version`. Kiểm chứng bằng `RedisDownIntegrationTest` (Redis trỏ vào cổng chết): vẫn nhận điện, vẫn nhận / sửa / gửi duyệt hồ sơ, Dashboard vẫn trả số liệu. ShedLock thì khác: mất Redis nghĩa là job không khóa được và **không chạy** ở lượt đó — chấp nhận được vì job chạy lại sau 30–60 giây, và có thể tắt hẳn bằng `clearing.scheduler.lock.enabled=false`. |
| L4 | Thẻ đối soát gọi T24 lỗi thì hiển thị gì? | Trạng thái "không lấy được số dư", không tô đỏ "lệch". |
| L5 | Ràng buộc phụ thuộc giữa package | Thêm R2, R3, R5, R7 ở §4 thành rule ArchUnit nếu còn thời gian. R6 (`investigation` không có đường tới T24) làm **cùng lúc** với tính năng tra soát (prompt `docs/plans/2026-11-27-tra-soat-prompt.md`). |
| L6 | Chặng `DIRECT` gọi T24 ở đâu? | `StpService` chạy validation chain rồi giao cho `PostingExecutor` giống mọi chặng khác, để chỉ có **một** chỗ gọi `post` (R3). Sơ đồ ở master plan §3.3 vẽ gộp hai bước này vào `StpService`. |
| L7 | Khi một chặng kết thúc vừa phải đóng hồ sơ cũ vừa phải mở hồ sơ mới (Treo vào TK TTTN, Điện về chạy lại mà vẫn lỗi) thì làm theo thứ tự nào? | Trong cùng TX-b: đóng hồ sơ cũ trước, rồi mới gọi state machine đổi trạng thái điện; state machine mở hồ sơ mới. Làm ngược lại sẽ vi phạm partial unique index (M2). |

---

## 7. Góc nhìn triển khai

Môi trường duy nhất là **máy cá nhân**. Hạ tầng (Postgres ×2, Redis, Kafka, Jaeger) chạy bằng Docker Compose. Hai cách chạy backend tồn tại song song (ADR 0009 Quyết định 10 — "phân rã service không đồng nghĩa với topology đóng gói"), chọn tùy mục đích:

- **Chạy trực tiếp từ IDE / terminal (giai đoạn 1 và phát triển hàng ngày của giai đoạn 2):** `t24-service`, `clearing-app` và (từ buổi 76) `gateway` là ba process Java riêng trên cùng máy, mỗi process một `mvnw spring-boot:run`, nói chuyện qua `localhost`.
- **`docker compose --profile ms` (buổi 71 trở đi, dùng để kiểm chứng "nhiều process thật", demo, system test):** cả ba app build image từ cùng `Dockerfile` (`ARG MODULE` chọn jar), chạy trong container riêng, cộng thêm Jaeger để xem trace phân tán.

```mermaid
flowchart LR
    subgraph RUN["Chạy trực tiếp từ IDE / terminal"]
        direction TB
        NG["Angular dev server<br/>:4200"]
        GWAPP["gateway :8000<br/>/api/** → clearing-app"]
        T24APP["t24-service :8090<br/>/mock-t24/api/**<br/>/actuator/**"]
        COREAPP["clearing-app :8080<br/>/api/**<br/>/actuator/**"]
        NG -->|"HTTP + Bearer, CORS<br/>(buổi 76: qua gateway)"| GWAPP
        GWAPP -->|"HTTP, X-Correlation-Id"| COREAPP
        COREAPP -->|"HTTP, X-Internal-Key<br/>CoreBankingClient + T24HealthIndicator"| T24APP
    end
    subgraph DC["Docker Compose (infra/docker-compose.yml)"]
        direction TB
        PGC[("postgres:16 · clearing_in · :5432<br/>profile core, full, ms")]
        PGT[("postgres:16 · t24db · :5433<br/>profile core, full, ms")]
        RD[("redis:7 · :6379<br/>profile full, ms")]
        KF[["Kafka KRaft · :9092<br/>profile full"]]
        KUI["kafka-ui · :8081<br/>profile full"]
        JG[["Jaeger all-in-one · UI :16686<br/>OTLP :4317/:4318 · profile ms"]]
        T24C["t24-service container · :8090<br/>profile ms"]
        COREC["clearing-app container · :8080<br/>profile ms"]
        GWC["gateway container · :8000<br/>profile ms"]
    end
    COREAPP --> PGC
    T24APP --> PGT
    COREAPP -.-> RD
    COREAPP -.-> KF
    KUI -.-> KF
    COREC --> PGC
    T24C --> PGT
    GWC -->|"HTTP, Bearer + X-Correlation-Id<br/>JWKS"| COREC
    GWC -.->|"rate limit Simulator"| RD
    GWAPP -.->|"rate limit Simulator"| RD
    COREC -->|"HTTP, X-Internal-Key"| T24C
    COREC -.->|"OTLP"| JG
    T24C -.->|"OTLP"| JG
```

| Profile | Lệnh | Dùng ở | `clearing.ingest.mode` |
|---|---|---|---|
| `core` | `docker compose --profile core up -d` | Sprint 1–4, Sprint 6, demo bản lõi; dựng `postgres` (`clearing_in`) **và** `postgres-t24` (`t24db`) từ buổi 69, các process chạy trực tiếp bằng `mvnw spring-boot:run` | `direct` |
| `full` | `docker compose --profile full up -d` | Sprint 5 trở đi | `direct` hoặc `kafka` |
| `ms` | `docker compose --profile ms up -d` (dựng `t24-service`, `clearing-app` **và** `gateway` làm container, kèm Jaeger và Redis) | Buổi 65 trở đi: tracing phân tán (`sampling.probability=1.0`); buổi 71 trở đi: toàn hệ nhiều process đóng gói container, dùng để kiểm chứng/demo thay vì chạy `mvnw spring-boot:run` trên host; buổi 76: thêm `gateway` làm cổng vào duy nhất; buổi 78: Redis cho rate limit của gateway | `direct` |

| Cấu hình nhạy cảm | Biến môi trường | Mặc định dev | Ghi chú |
|---|---|---|---|
| Khóa ký JWT (RS256, buổi 77) | `clearing.security.keys[n].{kid,private-key-pem,public-key-pem}` (biến môi trường `CLEARING_SECURITY_KEYS_0_KID`, `…_PRIVATEKEYPEM`, `…_PUBLICKEYPEM`) và `JWT_ACTIVE_KEY_ID` | Không cấu hình → `clearing-app` tự sinh cặp RSA-2048 tạm lúc khởi động | Thay `JWT_SECRET` (HS256) đã xóa. Khóa tạm nghĩa là khởi động lại thì mọi token cũ mất hiệu lực (K15). Xoay khóa: thêm khóa mới, trỏ `JWT_ACTIVE_KEY_ID` sang, giữ khóa cũ ≥ 30 phút (ADR 0011). Không commit khóa riêng — system test sinh khóa lúc chạy (buổi 79) |
| JWKS mà gateway dùng | `JWKS_URI` | `{CLEARING_APP_URL}/.well-known/jwks.json` | Gateway chỉ cần khóa **công khai**, không giữ bí mật nào để ký |
| Ngưỡng rate limit Simulator (gateway) | `SIMULATOR_RATE_LIMIT_REPLENISH_RATE`, `SIMULATOR_RATE_LIMIT_BURST_CAPACITY` | 2 token/giây, dồn tối đa 10 | Buổi 78, T33. Redis của gateway: `REDIS_HOST` / `REDIS_PORT` (compose `ms`: `redis`) |
| Khóa nội bộ gọi Mock T24 (phía `clearing-app`) | `T24_INTERNAL_KEY` | `dev-internal-key` | Header `X-Internal-Key`, gửi bởi `CoreBankingClient` |
| Khóa nội bộ gọi Mock T24 (phía `t24-service`) | `T24_SERVICE_INTERNAL_KEY` | `dev-internal-key` | Từ buổi 71 (ADR 0010): tên biến khác nhau ở hai phía, **giá trị bắt buộc phải khớp** (shared secret tĩnh, chưa đổi sang OAuth2 — xem ADR 0010) |
| Đích định tuyến của gateway | `CLEARING_APP_URL` | `http://localhost:8080` | Buổi 76: trong `docker compose --profile ms` đổi thành `http://clearing-app:8080` (tên service trong mạng Docker) |
| Origin Angular được phép qua CORS | `CORS_ALLOWED_ORIGINS` | `http://localhost:4200` | Buổi 76: dời từ `clearing-app` lên `gateway` — chỉ gateway còn khai CORS |
| TK nội bộ theo kênh | — (từ V7 không còn ở cấu hình) | 12 TK seed trong `V7__system_parameters.sql` | Đổi qua menu Quản trị tham số, không cần khởi động lại; thiếu kênh / vai trò nào → app không khởi động (G5) |

**Kiểm thử** dùng Testcontainers: một container PostgreSQL (`clearing_in`) dùng chung cho toàn bộ integration test của `clearing-app`; Kafka container chỉ cho test Sprint 5. Từ buổi 70, `t24-service` **không còn chạy trong cùng Spring context** — `T24TestServer` khởi động nó như một tiến trình con thật (JAR riêng), nói qua HTTP tới một `t24db` Testcontainers riêng; test tích hợp của `clearing-app` vì vậy đã là một dạng test 2-process thu nhỏ, không phải chỉ test một monolith.

**Contract test (T28, buổi 66):** `t24-service` là provider verifier (10 contract Groovy, MockMvc trên context riêng); `clearing-app` là consumer, dùng stub WireMock sinh từ chính contract đó (`spring-cloud-starter-contract-stub-runner`) — không gọi `t24-service` thật, bổ sung cho test tích hợp chạy T24 thật.

**System test hộp đen** (module `system-tests`, buổi 67–68, T1/T2/T11/T13/T19/T24/T25/T44; T32 và đi qua gateway từ buổi 79): tách khỏi reactor của pom cha và khỏi `infra/docker-compose.yml` — có `docker-compose.system-test.yml` riêng (build 3 image từ cùng `Dockerfile` ở gốc repo, `ARG MODULE` chọn `gateway`, `clearing-app` hay `t24-service`, trên Postgres sạch, kèm Redis cho rate limit của gateway), dựng qua Testcontainers `ComposeContainer`. Mọi lời gọi `/api/**` đi qua **gateway** như Angular thật; `/mock-t24/api/**` gọi thẳng `t24-service` (gateway không định tuyến lối này); riêng T32 gọi thêm thẳng `clearing-app` để chứng minh service vẫn tự kiểm token khi bị gọi vòng qua gateway. Khóa ký JWT của `clearing-app` do test sinh lúc chạy và truyền vào qua biến môi trường (không commit khóa), để ký được token hết hạn nhưng đúng chữ ký. Chỉ gọi qua HTTP, không import code `clearing-app`/`mockt24`/`common`/`gateway`. Chạy bằng một lệnh riêng, không lẫn vào `./mvnw test` ở gốc: `./mvnw -f system-tests/pom.xml test` (Windows: `mvnw.cmd -f system-tests\pom.xml test`). Lần chạy đầy đủ gần nhất (buổi 79, 3 tiến trình qua gateway): 18 test xanh, 11 phút 22 giây (khoảng 9,5 phút là build 3 image từ cache lạnh).

*Bổ sung buổi 86 (T34, T35 — ADR 0012):* compose hệ thống nay có thêm `ingest-service` + `postgres-ingest` + Kafka (từ buổi 84) và một proxy TCP `kafka-ingest` (`alpine/socat`) — ingest đi tới Kafka qua listener `INGEST` riêng xuyên proxy này, `clearing-app` vẫn dùng listener thường. `OutboxCrashSystemTest` dựng sự cố thật bằng Docker (`ComposeFaults`): kill proxy để cắt riêng đường ingest → Kafka, `docker kill` ingest, đặt lại `published_at` trong `ingestdb`; kết quả nghiệp vụ vẫn kiểm qua API. Không tách Kafka sang mạng Docker riêng vì ambassador `socat` của Testcontainers không nối được service nằm ở hai mạng. Lần chạy đầy đủ 08/12/2026 (4 app + Kafka, image có cache): 20 test xanh, 4 phút 41 giây.

**Baseline hiệu năng** (`infra/baseline/run-baseline.sh`, buổi 63 và 73): bắn 1.000 điện `VALID` qua `clearing-app`, đo thông lượng và p95 độ trễ, đối chiếu bút toán ở `t24db` (biến `PGC_T24`, lọc theo mốc `posted_at` — không còn `JOIN` được bằng một câu SQL như bản lõi một DB). Kết quả ghi ở `docs/baseline.md`: bản lõi một JVM (buổi 63) ~53.6 điện/giây, p95 4.1s; hệ hai process trong Docker (buổi 73) ~22.3 điện/giây, p95 10.9s — xấu đi rõ nhưng không vọt bất thường, đúng dự đoán khi tách (ADR 0009: mục tiêu là học, không phải throughput).

---

## 8. Các cơ chế xuyên suốt

### 8.1 Ranh giới transaction

| Quy tắc | Nội dung |
|---|---|
| P2 | Không gọi T24 bên trong `@Transactional`. Mỗi lần ghi DB là một TX ngắn; lời gọi HTTP nằm **giữa** hai TX. |
| Gọi nhiều TX trong một luồng | Dùng `TransactionTemplate`, không gọi nội bộ method `@Transactional` (không qua proxy). |
| Bất đồng bộ | STP chạy sau khi TX1 commit (`AFTER_COMMIT` + `@Async`), nên STP luôn thấy bản ghi đã lưu. |
| Streaming | `StreamingResponseBody` chạy ở luồng khác, sau khi controller return → tự mở TX read-only bên trong. |
| Cache tham số | Duyệt thay đổi tham số xóa cache `parameters` **sau khi** TX duyệt commit (G8). Xóa trước commit thì một luồng khác có thể nạp lại đúng giá trị cũ chưa commit và giữ nó suốt TTL. |

### 8.2 Bảng cơ chế chống tranh chấp

| Tình huống tranh chấp | Cơ chế | Tầng | Test |
|---|---|---|---|
| Hai bản tin trùng đến cùng lúc | `UNIQUE (channel, source_ref)` (+ Redis chặn sớm) | DB | T2, T3, T17 |
| Nhiều bút toán vào cùng một TK | `SELECT … FOR UPDATE`, khóa **theo thứ tự `id`** | Mock T24 | T5, T26, buổi 12 |
| Gọi `post` lặp lại cùng ref | Idempotency theo `postingRef` | Mock T24 | T13, T24 |
| Hai Maker cùng nhận một hồ sơ | `UPDATE … WHERE assignee_id IS NULL` + `@Version` | DB / JPA | T10 |
| Hai Checker cùng duyệt một hồ sơ | `@Version` trên `work_cases` | JPA | T8 |
| Hai hồ sơ mở cho cùng một điện (vd hai Operator chuyển xử lý lại cùng lúc) | Partial unique index `WHERE closed_at IS NULL` | DB | T44 |
| Hai luồng cùng đổi trạng thái một điện | `@Version` trên `incoming_payments` + state machine | JPA | T6 |
| Hai lần quét job cùng nhặt một điện | `FOR UPDATE SKIP LOCKED` + nhận việc (L1) | DB | T12 |
| Hai người cùng mở một hồ sơ để sửa / duyệt | Khóa mềm Redis `lock:case:*` (`SET NX PX`) | Redis | buổi 59 |
| Hai đề xuất thay đổi cùng một dòng tham số | Partial unique index `uq_one_pending_param_change` (G4) | DB | master plan §11.2 (dòng "—" dưới T48) |
| Checker duyệt đề xuất tham số đã bị đổi | `version` so tường minh (G3) | Service | master plan §11.2 |
| Hai Maker cùng lập tra soát cho một điện | Partial unique index `uq_one_open_investigation_per_payment` (`WHERE status IN ('PENDING','RETURNED')`) | DB | T50 |
| Checker duyệt trong lúc Maker sửa và gửi lại tra soát | `version` so tường minh (TS4) | JPA | T51 |

### 8.3 Chống trùng và idempotency theo lớp

```mermaid
flowchart TB
    A["Bản tin đến ingest-service"] --> B{"Lớp 1 (ingest): Redis idem:*<br/>channel:sourceRef?"}
    B -->|"đã có"| X["Bỏ qua sớm, trả bản ghi cũ"]
    B -->|"chưa có / Redis lỗi"| C{"Lớp 2 (ingestdb): INSERT<br/>UNIQUE (channel, source_ref)"}
    C -->|"vi phạm"| Y["Trả bản ghi cũ, không ghi outbox mới"]
    C -->|"OK + ghi outbox"| D["OutboxRelay → Kafka → clearing-core"]
    D --> E{"Lớp 3 (coredb): INSERT<br/>UNIQUE (channel, source_ref)"}
    E -->|"vi phạm (relay lặp / chưa ack)"| Z["Ack offset, không kích STP"]
    E -->|"OK"| F["STP với posting_ref<br/>tất định theo chặng"]
    F --> G{"Lớp 4 (t24db): đã có<br/>bút toán cùng posting_ref?"}
    G -->|"có"| W["Trả kết quả cũ<br/>duplicated = true"]
    G -->|"chưa"| H["Hạch toán T24"]
```

Mỗi lớp có thể lọt (Redis mất dữ liệu, `OutboxRelay` gửi lặp at-least-once); lớp sau vẫn chặn được. Hai chốt bắt buộc đúng là `UNIQUE (channel, source_ref)` ở DB (`ingestdb` chặn kênh gửi lặp ngay ở cửa; `coredb` chặn trùng do Kafka at-least-once) và idempotency theo `posting_ref` ở `t24db`.

### 8.4 Phân loại lỗi và cách xử lý

| Loại | Ví dụ | Chắc chắn chưa hạch toán? | Đi đâu | Người xử lý |
|---|---|---|---|---|
| Người hưởng (chặng DIRECT) | Sai tên, TK khóa / đóng / không tồn tại / không phải TK KH | Có | `HOLDING` → menu **Treo**: ghi Có TK KH hoặc chuyển vào TK TTTN | Maker, Checker |
| Dữ liệu (chặng DIRECT) | Số TK sai định dạng, sai tiền tệ | Có | `REPAIR` → menu **Điện về**: sửa, duyệt, chạy lại STP | Maker, Checker |
| Kỹ thuật | 503, COB, connection refused, circuit breaker mở | Có | `POSTED_ERROR` → `RetryJob` + backoff; hết lượt → Điện về (chặng DIRECT) hoặc hồ sơ báo lỗi (Treo / Cắt treo) | Hệ thống; sau đó Maker–Checker / Operator |
| Không rõ | Read timeout khi `post`, kẹt `PROCESSING` | **Không** | `POSTING_UNKNOWN` → inquiry trước; **không** được chuyển xử lý lại | Hệ thống, Operator |
| Cần kiểm tra | `INVALID_DEBIT_ACCOUNT`, `INSUFFICIENT_BALANCE`, `409` | Có | Chặng DIRECT → Điện về ngay; Treo / Cắt treo → hồ sơ báo lỗi; không retry tự động | Operator, Admin, rồi Maker–Checker |
| Lỗi khi duyệt Treo / Cắt treo | TK đích bị khóa sau khi gửi duyệt | Có | Điện về lại `HOLDING` / `SUSPENDED`, hồ sơ báo lỗi → Monitoring → **chuyển xử lý lại** | Operator, rồi Maker–Checker |
| Bản tin hỏng | Không parse được | — | DLT (Sprint 5); Sprint 1–4 trả `ProblemDetail` cho Simulator | Operator |

Circuit breaker `t24` bọc cả 4 phương thức của `CoreBankingClient`, chỉ đếm lỗi kỹ thuật; retry tự động chỉ áp dụng cho lời gọi **đọc** (`getAccount`, `getBalance`, `inquire`). Không có nút retry thủ công: lỗi nào cần người quyết định thì luôn nằm ở một hàng chờ (Điện về) hoặc ở danh sách chờ chuyển xử lý lại (Monitoring).

### 8.5 Bảo mật

Từ Sprint 9 (ADR 0011) có **hai lớp** kiểm tra độc lập. Lớp 1 ở `gateway` chỉ trả lời "token có thật và còn hạn không". Lớp 2 ở `clearing-app` xác thực lại token và quyết định "người này có được làm việc này không". Service **không** tin rằng request đã qua gateway.

```mermaid
flowchart TB
    B["Angular"] --> GW{"gateway :8000<br/>đường dẫn?"}
    GW -->|"OPTIONS, POST /api/auth/login,<br/>/actuator/health/** của gateway"| GP["Công khai"]
    GW -->|"/api/** khác"| L1["Lớp 1 — OAuth2 Resource Server<br/>chữ ký RS256 theo JWKS (theo kid) · exp<br/>chỉ nhận RS256 (chặn HS256 / alg none)"]
    L1 -->|"thiếu / sai chữ ký / sửa nội dung / hết hạn"| E401["401 UNAUTHORIZED<br/>ProblemDetail, không chuyển xuống service"]
    L1 -->|"hợp lệ"| RL{"/api/simulator/** ?"}
    RL -->|"vượt ngưỡng (bucket theo sub)"| E429["429 TOO_MANY_REQUESTS"]
    RL -->|"còn token / không phải Simulator"| FWD["Chuyển tiếp nguyên Authorization<br/>+ X-Correlation-Id"]

    FWD --> APP{"clearing-app :8080<br/>đường dẫn?"}
    X["Gọi vòng qua gateway<br/>(mạng nội bộ, service khác)"] -.-> APP
    APP -->|"/api/auth/login, /.well-known/jwks.json,<br/>/actuator/health/**"| AP["Công khai"]
    APP -->|"/api/** khác"| L2["Lớp 2 — JwtAuthenticationFilter<br/>kiểm lại chữ ký RS256 + exp<br/>chỉ lấy sub, nạp user + vai trò từ DB"]
    L2 -->|"token không hợp lệ"| A401["401 UNAUTHORIZED"]
    L2 --> MS["@PreAuthorize theo vai trò<br/>MAKER · CHECKER · OPERATOR · ADMIN"]
    MS -->|"sai vai trò"| A403["403 FORBIDDEN"]
    MS --> BR["Quy tắc nghiệp vụ<br/>M3 / G2 / TS3: người duyệt ≠ người gửi duyệt<br/>M8: chỉ người giữ hồ sơ được sửa"]
    APP -->|"/actuator/** khác"| AD["Chỉ ADMIN"]

    T["t24-service :8090<br/>/mock-t24/api/**"] --- IK["X-Internal-Key tĩnh<br/>(ADR 0010, không qua gateway)"]
```

| Mối quan tâm | Cách làm |
|---|---|
| Phát hành token | Chỉ `clearing-app` (`POST /api/auth/login`): JWT **RS256**, hạn 30 phút, header có `kid`, claim `sub`, `roles`, `fullName`; mật khẩu BCrypt. Chỉ `clearing-app` giữ khóa riêng; mọi bên khác chỉ cần khóa công khai qua `GET /.well-known/jwks.json` (buổi 77) |
| Xoay khóa | Thêm khóa mới vào `clearing.security.keys`, trỏ `active-key-id` sang khóa mới, giữ khóa cũ trong JWKS ≥ TTL token rồi mới gỡ; gateway gặp `kid` lạ thì tự tải lại JWKS. Không cấu hình khóa → khóa tạm sinh lúc khởi động (K15) |
| Xác thực — lớp 1 (gateway) | Kiểm chữ ký theo JWKS và `exp`; sai → 401 `ProblemDetail` ngay tại rìa, kèm CORS và `correlationId`, request không tới service. Không phân quyền theo vai trò |
| Xác thực — lớp 2 (service) | `JwtAuthenticationFilter` kiểm lại chữ ký và `exp` bằng chính tập khóa của mình (không gọi mạng), **không tin claim `roles`**: nạp vai trò từ DB mỗi request, nên khóa user / thu hồi quyền có hiệu lực ngay |
| Vì sao kiểm hai lớp | Cổng 8080 vẫn gọi được trong mạng nội bộ và route ở gateway có thể cấu hình sai; phân quyền cần dữ liệu nghiệp vụ (M3, M8) chỉ service có; vai trò phải là dữ liệu sống. Gateway vẫn kiểm để chặn token rác trước khi tốn tài nguyên service và để rate limit theo user thật (ADR 0011) |
| Kiểm chứng | T32 hộp đen (`system-tests/GatewaySecuritySystemTest`): 6 loại token sai → 401 cả qua gateway lẫn gọi thẳng `clearing-app`; đúng token sai vai trò → 403 từ service; claim `roles` giả trong token đúng chữ ký vẫn 403. "Không chuyển xuống service" kiểm bằng WireMock ở `gateway/JwtValidationIntegrationTest` |
| Giới hạn tốc độ | `/api/simulator/**`: `RequestRateLimiter` + Redis, bucket theo `sub`, 429 `TOO_MANY_REQUESTS`; Redis lỗi thì cho qua (fail-open) — chỉ bảo vệ tải, không bảo vệ dữ liệu (T33) |
| CORS | Chỉ ở `gateway` (buổi 76); `clearing-app` tắt CORS để trình duyệt không thấy hai `Access-Control-Allow-Origin` |
| Lưu token ở frontend | `sessionStorage` (chỉ token): F5 giữ phiên, đóng tab là mất; lúc khởi động gọi `/api/auth/me` để dựng lại người dùng. Không dùng `localStorage`. Đánh đổi XSS: K9 |
| Phân quyền | Menu theo vai trò ở frontend; vai trò ở tầng method + quy tắc nghiệp vụ ở tầng service. Cả ba khung Maker–Checker có `CHECK` người duyệt ≠ người gửi ở DB: M3 (`work_cases`), G2 (`parameter_changes`), TS3 (`payment_investigations`). Tham số: chỉ ADMIN đề xuất, CHECKER duyệt, hai vai trò còn lại không thấy menu |
| Dịch vụ nội bộ | `clearing-app` → `t24-service` dùng `X-Internal-Key` tĩnh, không dùng JWT, không đi qua gateway (ADR 0010) |
| Dữ liệu nhạy cảm | Che số TK trong log (`190****789`); nên tránh log nguyên bản tin ở mức INFO |
| Ngoài phạm vi | Refresh token, SSO / Keycloak / authorization server riêng (JWKS chuẩn nên đổi sau chỉ cần trỏ `jwk-set-uri`), HTTPS thật (chạy local), mTLS giữa các service |

### 8.6 Quan sát và truy vết

`correlationId` đi xuyên suốt một điện:

| Chặng | Cách truyền |
|---|---|
| Request HTTP vào | `CorrelationIdFilter` đọc hoặc sinh `X-Correlation-Id`, đặt vào MDC |
| Sang luồng `@Async` | `TaskDecorator` sao chép MDC |
| Sang Mock T24 | Header `X-Correlation-Id` |
| Qua Kafka | Record header → consumer đặt lại vào MDC |
| Trả về client | Header response + trường `correlationId` trong `ProblemDetail` |

| Tín hiệu | Nguồn | Dùng để |
|---|---|---|
| Timeline điện | `payment_events` (1 event / lần đổi trạng thái, `detail` có `leg`, `postingRef`; event `CASE_*` cho thao tác hồ sơ, `INVESTIGATION_*` cho tra soát) | Audit, drawer chi tiết |
| Nhật ký tham số | `parameter_changes` (ai đề xuất, ai duyệt, giá trị cũ → mới); không ghi vào `payment_events` vì không gắn với điện nào | Cột *Lịch sử* trên màn tham số, truy vết khi STP đổi hành vi |
| Sức khỏe | Actuator health + trạng thái circuit breaker + HikariCP + heap (+ consumer lag ở Sprint 5) | Màn hình Monitoring |
| Đối soát | Thẻ đối soát TK TTTN | Phát hiện lệch tiền |
| Log | Pattern có `%X{correlationId}` và `paymentId` | Lần vết một điện |

### 8.7 Tiền và thời gian

`BigDecimal` / `NUMERIC(19,4)`, so sánh bằng `compareTo`, JSON tiền dạng chuỗi (P6). Thời điểm lưu `TIMESTAMPTZ` ↔ `Instant`, ngày giá trị `DATE` ↔ `LocalDate`, múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`; `Clock` là bean để test điều khiển thời gian (P7).

---

## 9. Quyết định kiến trúc (ADR)

ADR đặt trong `docs/adr/`. Bảng dưới là danh mục và nơi viết theo lộ trình.

| ADR | Quyết định | Phương án đã loại | Viết ở |
|---|---|---|---|
| 0000 | Chốt phiên bản Spring Boot và thư viện đi kèm | — | Buổi 1 |
| 0001 | Mock T24 là package riêng, schema riêng, chỉ gọi qua HTTP | Gọi thẳng repository / cộng số dư trong app | Buổi 8 |
| 0002 | Timeout khi hạch toán = chưa rõ kết quả, inquiry trước khi làm lại | Coi timeout là lỗi và retry ngay | Buổi 36 |
| 0003 | Treo là hàng chờ **chưa hạch toán**, Checker duyệt mới quyết định tiền đi đâu (TK KH hoặc TK TTTN); cắt treo chỉ trên TK TTTN; mỗi lần duyệt một `posting_ref` theo hồ sơ; duyệt bằng 2 transaction | Hạch toán treo tự động ngay khi lỗi; một ref cho mọi chặng | Buổi 32 |
| 0004 | Retry dựa trên DB + scheduler + `SKIP LOCKED`; hết lượt thì đưa điện về hàng chờ, không có retry thủ công | DLQ + bảng retry riêng + scheduler chồng nhau; nút retry thủ công | Buổi 44 |
| 0005 | Chống trùng bằng `UNIQUE` ở DB; Redis chỉ chặn sớm, ghi key sau commit | Chỉ dùng Redis `SETNX` | Buổi 44 |
| 0006 | Ack Kafka ngay sau khi TX1 commit | Ack sau khi STP xong; auto-commit | Buổi 57 |
| 0007 | Báo cáo Excel streaming bằng JDBC + `fetchSize` | Đọc toàn bộ vào `List` rồi ghi | Buổi 52 |
| 0008 | Modular monolith, một ranh giới HTTP với Mock T24; chưa tách microservice (§1.4) | Tách `ingest`, `stp`, `casework` thành service riêng | Buổi 44 |
| 0009 | Giai đoạn 2: tách dần theo Strangler Fig, giữ `clearing-core` không tách (§12) | Viết lại từ đầu thành microservice | Buổi 63 |
| 0010 | Tách `t24-service`, DB riêng, giữ key tĩnh giữa service | OAuth2 client credentials ngay từ đầu | Buổi 75 |
| 0011 | API Gateway; JWT RS256 + JWKS, kiểm quyền ở cả gateway và service; rate limit Simulator (Redis, fail-open); retry ở rìa chỉ GET khi lỗi kết nối | Chỉ kiểm ở gateway; giữ HS256 dùng chung secret; retry mọi method; rate limit trong bộ nhớ | Buổi 80 (phần retry nháp buổi 78) |
| 0012 | `ingest-service` + Transactional Outbox (polling), consumer idempotent; quan sát backlog & UI nhất quán trễ | Publish thẳng sau commit; Debezium; đồng bộ `rawMessage` qua REST | Buổi 90 (nháp buổi 81, hoàn thiện buổi 82–90) |
| 0013 | `reporting-service` theo CQRS, `payment_events` làm outbox | Đọc thẳng DB của core | Buổi 98 |
| 0014 | Kubernetes, ShedLock, graceful shutdown (tùy chọn) | Giữ docker compose | Buổi 108 |
| 0015 | Một khung hồ sơ Maker–Checker (`work_cases`) cho Điện về, Treo, Cắt treo; tách trạng thái quy trình khỏi kết quả T24; "chuyển xử lý lại" tạo hồ sơ mới | Ba bảng và ba quy trình riêng; mở lại chính hồ sơ cũ (dùng lại ref) | Buổi 31 |
| 0016 | Tra soát điện đã hạch toán là bảng riêng `payment_investigations`, có Maker–Checker riêng, gửi lại trên chính bản ghi, không di chuyển tiền | Dùng lại `work_cases` (thêm `case_type = TRA_SOAT`); dùng lại `parameter_changes`; mỗi lần gửi lại một bản ghi mới | 27/11/2026 (bổ sung, master plan v4.2) |

Mẫu một ADR: *Bối cảnh → Quyết định → Phương án đã cân nhắc → Hệ quả (tốt / xấu) → Cách kiểm chứng (test nào)*.

---

## 10. Rủi ro, nợ kỹ thuật và hướng mở rộng

| # | Rủi ro / nợ | Ảnh hưởng | Giảm thiểu hiện tại | Hướng xử lý sau |
|---|---|---|---|---|
| K1 | Chỉ 1 instance, scheduler không phân tán | Chạy 2 instance sẽ chạy job trùng (vẫn an toàn nhờ `SKIP LOCKED` + `@Version`, nhưng lãng phí) | C1 | ShedLock (giai đoạn 2, Sprint 12) |
| K2 | `@TransactionalEventListener` mất sự kiện nếu sập ngay sau commit | Điện nằm ở `RECEIVED` trong core (khe `ingest → core` đã đóng bằng Outbox ở Sprint 10) | `RecoveryJob` quét sau 1 phút | Outbox cho `payment_events` → reporting (Sprint 11, ADR 0013) |
| K3 | TK TTTN là điểm nóng khóa | Bút toán vào / ra TK TTTN cùng kênh xếp hàng | Số điện phải vào TK TTTN nhỏ | Tách TK TTTN theo lý do / ngày |
| K4 | Mock T24 chung JVM | Không mô phỏng được mạng chập chờn thật, T24 sập kéo app sập | Lỗi được giả lập qua chế độ `SLOW`, `RANDOM_FAIL`… | Tách thành `t24-service` + Toxiproxy (giai đoạn 2, Sprint 8) |
| K5 | Nostro không theo dõi số dư | Không đối soát được phía Nostro | Ghi đủ bút toán | Đối soát cuối ngày (Spring Batch) |
| K6 | Thông tin chặng nằm trên bảng điện | Không xem được lịch sử từng lần thử của mỗi chặng ngoài `payment_events` và `work_cases` | `payment_events.detail` có `leg`, `postingRef`; mỗi lần duyệt một hồ sơ | Bảng `payment_postings` |
| K7 | JWT không có refresh token | Phải đăng nhập lại sau 30 phút | Chấp nhận cho demo | Refresh token / Keycloak |
| K8 | Trả lại dừng ở TK chờ hoàn trả | Chưa có điện đi | Ghi nhận đủ bút toán | Clearing Out |
| K9 | JWT lưu ở `sessionStorage` (đổi từ "chỉ trong bộ nhớ" để F5 không phải đăng nhập lại) | Script XSS chạy được trên trang đọc được token, dùng được tới khi hết hạn | Token chỉ sống 30 phút và mất khi đóng tab; Angular tự escape dữ liệu khi hiển thị | Refresh token trong cookie `HttpOnly`, access token chỉ giữ trong bộ nhớ |
| K10 | Điện ở Điện về / Treo chưa có bút toán, tiền vẫn ở Nostro | Không đối soát được phần này bằng số dư; hàng chờ bị bỏ quên thì tiền "lơ lửng" | Hàng chờ có số ngày treo và tổng theo kênh; I4 kiểm trong test | Đối soát cuối ngày phía Nostro (K5), SLA và cảnh báo hồ sơ quá hạn |
| K11 | Hồ sơ báo lỗi chờ Operator chuyển xử lý lại | Chậm xử lý nếu không ai theo dõi Monitoring | Nhóm lỗi riêng trên Monitoring (Maker, Checker cũng xem được), số liệu trên Dashboard | Cảnh báo, SLA, phân công tự động |
| K12 | Cache tham số ở bộ nhớ khi `clearing.cache.type=memory` | Chạy nhiều instance thì instance không xử lý request duyệt vẫn dùng tham số cũ tới hết TTL (≤ 30 giây) | Một instance (C1); G8 xóa cache sau commit ở instance duyệt; profile `full` có thể dùng Redis làm cache chung | Cache Redis bắt buộc khi chạy nhiều bản, hoặc phát sự kiện xóa cache qua Kafka |
| K13 | Ba khung Maker–Checker riêng (`work_cases`, `parameter_changes`, `payment_investigations`) | Kiểm người duyệt ≠ người gửi và kiểm `version` viết lại ở ba service, dễ lệch nhau | Mỗi khung có `CHECK` ở DB và test riêng (T47, T51); lý do không gộp ở ADR 0015, 0016 | Gom phần kiểm chung vào một helper ở `common` nếu thêm khung thứ tư |
| K14 | `clearing-app` không kết nối được (sập, đang khởi động lại) thì `gateway` trả **500** với thân lỗi mặc định của Spring Boot, không phải 502 / 503 dạng `ProblemDetail` có `code` | Angular nhận lỗi không đúng định dạng §10.1, khó phân biệt "service tạm vắng" với lỗi nghiệp vụ | GET được retry 2 lần khi lỗi kết nối (ADR 0011); thấy trong log của `GetOnlyRetryIntegrationTest` | `WebExceptionHandler` ở gateway đổi lỗi kết nối / `TimeoutException` thành 502 / 504 `ProblemDetail` (`UPSTREAM_UNAVAILABLE`); frontend báo "chưa rõ kết quả" cho POST |
| K15 | Không cấu hình `clearing.security.keys` (dev, `docker compose --profile ms`) thì khóa ký JWT sinh tạm mỗi lần `clearing-app` khởi động | Khởi động lại là mọi token đang dùng mất hiệu lực, người dùng phải đăng nhập lại | Chấp nhận ở dev; system test cấu hình khóa cố định (buổi 79) | Cấu hình khóa PEM cố định từ secret store ở môi trường thật; chạy nhiều bản `clearing-app` thì **bắt buộc** dùng chung khóa |

Các hướng mở rộng khác: master plan §13.

---

## 11. Thuật ngữ

| Thuật ngữ | Nghĩa trong dự án |
|---|---|
| Điện (điện về) | Một lệnh chuyển tiền đến từ một kênh |
| Kênh | Nguồn điện: CITAD HO, CITAD HCM, VCB, BIDV |
| STP | Straight-Through Processing — xử lý tự động không cần người |
| T24 | Core banking (ở đây là mock), nơi duy nhất thay đổi số dư |
| Nostro | Tài khoản của ngân hàng tại kênh / ngân hàng đối tác, nguồn tiền về |
| Menu **Điện về** | Hàng chờ điện lỗi dữ liệu / cần kiểm tra / hết lượt retry: Maker sửa, Checker duyệt, hệ thống chạy lại STP. Có thêm tab tra cứu toàn bộ điện |
| **Treo** | Hàng chờ điện không ghi Có tự động được vì lỗi người hưởng, **chưa hạch toán**. Checker duyệt thì ghi Nợ Nostro / Có TK KH hoặc Có TK TTTN |
| TK trung gian (TTTN) | TK nội bộ loại `SUSPENSE` của từng kênh, giữ tiền của điện Treo đã chuyển vào, chờ cắt treo |
| **Cắt treo** | Xử lý điện đang ở TK TTTN: **Báo có** (Nợ TTTN / Có TK KH) hoặc **Trả lại** (Nợ TTTN / Có TK chờ hoàn trả) |
| Hồ sơ xử lý (`work_cases`) | Một lần xử lý một điện ở một hàng chờ; quy trình `ORIGINAL → PENDING → PROCESSING → AUTHORISED`, kết quả T24 ở `t24_status` |
| Nhận GD | Maker nhận giữ một hồ sơ; chỉ người giữ được sửa và gửi duyệt |
| Trả về | Checker trả hồ sơ `PENDING` về `ORIGINAL` cho Maker sửa (bắt buộc ghi chú) |
| Chuyển xử lý lại | Operator đưa hồ sơ Treo / Cắt treo bị lỗi hạch toán về hàng chờ dưới dạng hồ sơ mới; chỉ khi chắc chắn chưa hạch toán |
| Chặng (`posting_leg`) | Một bút toán trong vòng đời điện: `DIRECT`, `HOLD`, `CUT_CREDIT`, `CUT_RETURN` |
| `posting_ref` | Mã tham chiếu gửi sang T24, tất định theo chặng và hồ sơ, dùng để chống ghi trùng |
| Inquiry | Hỏi T24 xem một `posting_ref` đã được hạch toán chưa |
| COB | Close of Business — T24 chạy cuối ngày, tạm từ chối giao dịch |
| Maker / Checker | Người gửi duyệt / người duyệt; không được là cùng một người cho cùng một hồ sơ |
| DLT | Dead Letter Topic — nơi chứa bản tin Kafka không xử lý được |
| Đối soát | So khớp số dư TK TTTN trên T24 với danh sách điện đang ở TK TTTN |
| Quản trị tham số | Menu thứ 7 (V7): TK hạch toán, Convert tên, Black list, Tham số kiểm tra điện. ADMIN đề xuất, CHECKER duyệt; có hiệu lực ngay sau khi duyệt |
| TK hạch toán | TK Nostro / TTTN / chờ hoàn trả của từng kênh dùng để dựng bút toán; có ngày hiệu lực |
| Black list | Danh sách người hưởng / TK / ngân hàng gửi bị chặn; khớp thì điện vào Treo với lý do `BLACKLISTED` (rule 6) |
| Convert tên | Quy tắc đổi cách viết tên (ví dụ `CTY TNHH` → `CONG TY TNHH`) trước khi so tên người hưởng |
| Tra soát | Văn bản tra soát gắn với một điện đã hạch toán thành công, có mã KBNN 4 số và mã đơn vị, qua Maker–Checker; chỉ ghi nhận, không di chuyển tiền |

---

## 12. Kiến trúc đích giai đoạn 2 (microservice)

Đây là **đích** của giai đoạn 2 trong lộ trình (buổi 63–108, sau tag `v1.0`). Từ §0 đến §11 vẫn mô tả hệ thống đang chạy; mỗi lần tách xong một service thì cập nhật các mục đó cho khớp. Cách tách: nhánh `microservices` từ `v1.0`, tách dần (Strangler Fig), không viết lại (ADR 0009).

![Kiến trúc đích giai đoạn 2](images/architecture-target-microservices.svg)

### 12.1 Các service

| Service | Sở hữu | DB riêng | Tách ở |
|---|---|---|---|
| `gateway` | Định tuyến, xác thực JWT (RS256 + JWKS), rate limit, truyền trace | Không | Sprint 9 |
| `ingest-service` | Bản tin gốc, parse 4 kênh, chống trùng lần đầu, Simulator | `ingestdb`: `received_messages`, `outbox` | Sprint 10 |
| `clearing-core` | Vòng đời điện: STP, Điện về, Treo, Cắt treo (khung hồ sơ), retry, inquiry, chuyển xử lý lại | `coredb`: như schema `clearing` của v1.0 | Giữ nguyên |
| `t24-service` | Tài khoản, bút toán, inquiry, chế độ giả lập | `t24db`: như schema `t24` của v1.0 | Sprint 8 |
| `reporting-service` | Mô hình đọc, dashboard, báo cáo Excel, đối soát TK TTTN | `reportdb`: `payment_view`, thống kê | Sprint 11 |

`clearing-core` cố ý **không tách**: `payment`, `stp`, `casework` (cùng `repair`, `holding`, `suspense`) cùng đổi trạng thái điện và hồ sơ trong một transaction; `monitoring` dùng chính các module đó để retry và chuyển xử lý lại (§1.4). `parameter` (V7) và `investigation` (V8) cũng ở lại `clearing-core`: `stp` đọc tham số trên mọi điện nên không thể đặt sau một lời gọi mạng, còn tra soát gắn với `incoming_payments` của `coredb`.

### 12.2 Các service nói chuyện với nhau thế nào

| Từ → Đến | Kiểu | Vì sao |
|---|---|---|
| `gateway` → các service | HTTP, định tuyến theo đường dẫn | Một cổng vào cho Angular; bảo mật ở rìa |
| `clearing-core` → `t24-service` | HTTP đồng bộ, `X-Internal-Key` | Cần kết quả hạch toán ngay; đúng tiền nhờ idempotency theo ref + inquiry (như v1.0) |
| `reporting-service` → `t24-service` | HTTP đồng bộ, chỉ đọc số dư | Đối soát TK TTTN |
| `ingest-service` → `clearing-core` | Kafka `clearing.payments.received`, Transactional Outbox | Không mất điện khi core tạm dừng; tách tải nhận điện |
| `clearing-core` → `reporting-service` | Kafka `clearing.payments.events`; `payment_events` làm outbox | Phía đọc không truy vấn DB của core; chấp nhận nhất quán trễ |

### 12.3 Thay đổi so với v1.0

| Hạng mục | v1.0 (monolith) | v2.0 (microservice) |
|---|---|---|
| Nhận điện | `IngestService` trong app | `ingest-service` + Outbox + Kafka |
| Chống trùng | `UNIQUE (channel, source_ref)` trong một DB | `UNIQUE` ở `ingestdb` **và** ở `coredb` (consumer idempotent) |
| Mất sự kiện khi sập (K2) | `RecoveryJob` quét lại | Outbox ở cả `ingest-service` và `clearing-core` |
| Xác thực | JWT HS256, kiểm trong app | RS256 + JWKS, kiểm ở gateway **và** ở service |
| Dashboard, báo cáo | Đọc thẳng bảng điện | Mô hình đọc riêng, có độ trễ |
| Đối soát TK TTTN | So ngay | Chỉ kết luận "lệch" khi consumer lag = 0 |
| Lỗi mạng với T24 | Giả lập trong Mock T24 | Mạng thật giữa hai process + Toxiproxy |
| Kiểm thử | `@SpringBootTest` trong một JVM | Thêm contract test (T28) và system test hộp đen (T29) |
| Chạy nhiều bản (K1) | Không | 2 replica `clearing-core` + ShedLock (Sprint 12, tùy chọn) |

### 12.4 Điều không được thay đổi

Mục tiêu chất lượng QG1–QG6 và bất biến I1–I4 giữ nguyên. Sau mỗi lần tách, bản hộp đen của T13, T24, T25, T44 phải xanh trên hệ thống nhiều service: không ghi tiền hai lần, số dư TK TTTN khớp danh sách điện đang ở TK TTTN.
