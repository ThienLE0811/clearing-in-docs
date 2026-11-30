# Lộ trình từng ngày — Clearing In

> Bản Markdown của file PDF "Lộ trình từng ngày" (v4, 17/11/2026), dùng cho Claude và để tìm kiếm trong repo. Bản PDF là bản để người đọc; khi sửa lộ trình, sửa cả hai.
> **v4.1 (27/11/2026):** chèn khối **Quản trị tham số** (buổi P1–P5) sau buổi 62, trước khi tách microservice — theo Master Plan v4.1 §6.9. Điểm tách nhánh `microservices` dời từ tag `v1.0` sang commit mới nhất của `main` sau khối này.
> **v4 (17/11/2026):** theo Master Plan v4 — tách Điện về, Treo, Cắt treo, Monitoring thành 4 menu riêng. Sprint 3 thành *Treo & Cắt treo* (buổi 22–32), Sprint 4 thành *Điện về & Monitoring* (buổi 33–43), lấy 3 trong 4 buổi dự phòng trước Tết; mốc `v1.0` không đổi. Sprint 5 bổ sung duyệt theo lô, ShedLock và phân loại lỗi consumer (đã có trong master plan v3.1 nhưng lộ trình cũ chưa xếp buổi).
> Học thứ Hai – thứ Sáu, ~3 giờ/buổi. Ngày nghỉ: 01/01/2027; 04/02–10/02/2027 (Tết, chưa chốt); 16/04/2027 (Giỗ Tổ); 30/04/2027; 03/05/2027 (nghỉ bù 01/05).
> **(tự làm)** / **Tự viết** = người học tự viết code; Claude chỉ gợi ý, review, chỉ lỗi (xem `CLAUDE.md`).

## Tổng quan các sprint

| Sprint | Buổi | Ngày | Definition of Done |
|---|---|---|---|
| Sprint 1 — Nền móng & xác thực | 1–8 | 01/12/2026 – 10/12/2026 | Đăng nhập được bằng 7 user mẫu, menu 6 mục hiển thị đúng theo role; test `@WebMvcTest` cho 401/403 xanh. |
| Sprint 2 — Mock T24 & lõi STP | 9–21 | 11/12/2026 – 29/12/2026 | T1–T6, T27 xanh; bắn lô 20 điện từ UI và thấy đủ các trạng thái (điện lỗi dừng ở `HOLDING` / `REPAIR`; hồ sơ xử lý làm ở Sprint 3). |
| Sprint 3 — Treo & Cắt treo (Maker–Checker) | 22–32 | 30/12/2026 – 14/01/2027 | T4 (bản Sprint 3), T8–T11, T19–T22, T26 xanh; demo trên UI: điện sai tên → Treo → Maker chuyển vào TK TTTN → Checker duyệt → Cắt treo → Maker Báo có → Checker duyệt → số dư TK TTTN về 0. |
| Sprint 4 — Điện về & Monitoring | 33–43 | 15/01/2027 – 29/01/2027 | T7, T12–T15, T23–T25, T43, T44 xanh; demo được `POSTED_THEN_TIMEOUT` trên UI ở chặng Treo và Cắt treo; demo Điện về (sửa → chạy lại) và chuyển xử lý lại. |
| Chốt bản lõi — README, ADR & demo | 44–45 | 01/02/2027 – 02/02/2027 | Toàn bộ test T1–T15, T19–T27, T43, T44 xanh; chạy được kịch bản demo bản lõi trong 10 phút; có video demo. |
| Dự phòng — Trước Tết | 46 | 03/02/2027 | Bù phần chậm; viết mục dự án trong CV; tag `v1.0-core`. |
| Sprint 6 — Dashboard & Báo cáo (sau Tết) | 47–52 | 11/02/2027 – 18/02/2027 | T18 xanh; thẻ đối soát TK TTTN hiển thị đúng (I1); tải được 4 báo cáo từ UI. |
| Sprint 5 — Kafka & Redis (sau Tết) | 53–62 | 19/02/2027 – 04/03/2027 | T16–T17, T41–T42 xanh; T2–T3 xanh khi `clearing.ingest.mode=kafka`. |
| **GIAI ĐOẠN 2 — MICROSERVICE** | | | |
| Sprint 7 — Chuẩn bị tách | 63–68 | 08/03/2027 – 15/03/2027 | Multi-module chạy như cũ; trace một điện trên Jaeger; contract T24 xanh (T28); bộ system test hộp đen chạy trên docker compose (T29). |
| Sprint 8 — Tách t24-service | 69–75 | 16/03/2027 – 24/03/2027 | Mock T24 chạy thành `t24-service` riêng với DB riêng; T13, T24 xanh qua mạng thật có Toxiproxy (T30, T31); system test xanh với 2 process. |
| Sprint 9 — API Gateway | 76–80 | 25/03/2027 – 31/03/2027 | Angular chỉ gọi qua gateway; JWT RS256 kiểm ở gateway và ở service (T32); rate limit Simulator (T33). |
| Sprint 10 — Tách ingest-service + Outbox | 81–90 | 01/04/2027 – 14/04/2027 | `ingest-service` nhận và chống trùng điện, gửi sang `clearing-core` qua Kafka bằng Transactional Outbox; không mất, không trùng điện khi sập giữa chừng (T34, T35); T1–T27, T41–T44 bản hộp đen xanh. |
| Sprint 11 — Tách reporting-service (CQRS) | 91–98 | 15/04/2027 – 27/04/2027 | Dashboard, báo cáo và đối soát chạy trên `reporting-service` từ mô hình đọc riêng; read model idempotent, dựng lại được, đối soát đúng khi có độ trễ (T36–T38); T18 xanh trên service mới. |
| Kết thúc giai đoạn 2 — README, demo & v2.0 | 99–101 | 28/04/2027 – 04/05/2027 | Hệ thống 5 app chạy bằng một lệnh; toàn bộ test (T1–T44) xanh; demo 15 phút; tag `v2.0`. |
| Sprint 12 — Kubernetes & vận hành (tùy chọn) | 102–108 | 05/05/2027 – 13/05/2027 | 5 app chạy trên Kubernetes local; 2 replica `clearing-core` không chạy job trùng (T39); cập nhật cuốn chiếu giữa lô không mất điện (T40); dashboard Grafana. |

## Kịch bản test → buổi

| Mã | Buổi |
|---|---|
| T1 | 18 |
| T2 | 16 |
| T3 | 16 |
| T4 | 19 / 23 |
| T5 | 21 |
| T6 | 15 |
| T7 | 36 |
| T8 | 27 |
| T9 | 27 |
| T10 | 25 |
| T11 | 28 |
| T12 | 35 |
| T13 | 34 |
| T14 | 33 |
| T15 | 36 |
| T16 | 56 |
| T17 | 57 |
| T18 | 51 |
| T19 | 27 |
| T20 | 28 |
| T21 | 28 |
| T22 | 25 |
| T23 | 36 |
| T24 | 40 |
| T25 | 40 |
| T26 | 28 |
| T27 | 12 |
| T28 | 66 |
| T29 | 68 |
| T30 | 72 |
| T31 | 72 |
| T32 | 79 |
| T33 | 78 |
| T34 | 86 |
| T35 | 86 |
| T36 | 93 |
| T37 | 97 |
| T38 | 96 |
| T39 | 105 |
| T40 | 106 |
| T41 | 61 |
| T42 | 61 |
| T43 | 38 |
| T44 | 39 |

## Sprint 1 — Nền móng & xác thực

Buổi 1–8 · 01/12/2026 – 10/12/2026 · Tham chiếu: Master plan §2, §7.2, §9, §10.1–10.3

**Definition of Done:** Đăng nhập được bằng 7 user mẫu, menu 6 mục hiển thị đúng theo role; test `@WebMvcTest` cho 401/403 xanh.

### Buổi 1 — Thứ Ba 01/12/2026 — Đọc master plan, dựng repo (≈3h)

- [60′] Đọc kỹ master plan **v4** §1–§6 (đặc biệt **§5.6 Chặng hạch toán và định tuyến lỗi**, **§5.7 Hồ sơ xử lý**, **§6.0 Menu và vai trò**) và §7. Ghi các chỗ chưa hiểu vào `docs/questions.md`.
- [30′] Chốt phiên bản Spring Boot: tháng Spring + DB học trên 4.x, còn master plan ghi 3.x (kèm artifact `resilience4j-spring-boot3`). Chọn một bản, kiểm tra Resilience4j, springdoc, jjwt có bản tương thích, ghi lại vào `docs/adr/0000-versions.md`.
- [45′] Tạo repo `clearing-in/` theo §9.1 (backend, frontend, infra, docs). Đưa `CLAUDE.md` vào gốc repo; `docs/` gồm `master_plan_v4.md`, `architecture.md`, `roadmap.md`. Tạo backend trên start.spring.io: Web, Validation, Data JPA, Security, Actuator, Flyway, PostgreSQL, Lombok. Commit đầu tiên.
- [45′] `infra/docker-compose.yml` profile `core` (postgres:16) — AI viết, bạn review. `application.yml`: `open-in-view: false`, `ddl-auto: validate`. Chạy app kết nối được DB.
- **Xong khi:** App khởi động và kết nối được PostgreSQL · Repo đúng cấu trúc §9.1, đã chốt phiên bản

### Buổi 2 — Thứ Tư 02/12/2026 — Flyway V1–V2, entity Auth (≈3h)

- [30′] `V1__create_schemas.sql`; cấu hình `spring.flyway.schemas=clearing,t24`.
- [60′] **Tự viết** `V2__auth_tables.sql`: users, roles, user_roles và seed 4 role (§7.3).
- [60′] Entity `User`, `Role` (quan hệ n-n qua user_roles), repository; fetch role cùng user bằng `@EntityGraph`.
- [30′] `DevDataSeeder` (`@Profile("dev")`, `CommandLineRunner`) tạo 7 user mẫu, mật khẩu mã hóa bằng `PasswordEncoder`.
- **Xong khi:** Flyway chạy V1–V2 không lỗi · DB có 7 user, lead01 có cả MAKER và CHECKER

### Buổi 3 — Thứ Năm 03/12/2026 — common: xử lý lỗi, correlation id, cấu hình (≈3h)

- [60′] `GlobalExceptionHandler` trả `ProblemDetail` kèm `code` và `correlationId` theo bảng §10.1.
- [45′] `CorrelationIdFilter`: đọc hoặc sinh `X-Correlation-Id`, đặt vào MDC, trả lại trong header; pattern log có `%X{correlationId}`.
- [45′] `@ConfigurationProperties` dạng record có `@Validated` cho `clearing.*` (§9.5); bean `Clock` (§10.5).
- [30′] `MaskingUtils` che số tài khoản trong log (`1903456789` → `190****789`) + unit test.
- **Xong khi:** Mọi lỗi trả ProblemDetail có correlationId · Log hiển thị correlationId và số TK đã được che

### Buổi 4 — Thứ Sáu 04/12/2026 — JWT (tự làm) (≈3h)

- [30′] Đọc tài liệu Spring Security phần kiến trúc: filter chain, `SecurityFilterChain`, `SecurityContext`.
- [30′] Vẽ luồng: login → cấp token → request kèm `Authorization: Bearer` → filter → `SecurityContext` → `@PreAuthorize`.
- [90′] **Tự viết** `JwtTokenProvider` (jjwt, HS256, claim sub/roles/fullName, hạn 30 phút, dùng `Clock`) và `CustomUserDetailsService`.
- [30′] Unit test token: hợp lệ, hết hạn (`Clock` giả), sai chữ ký.
- **Xong khi:** Test JwtTokenProvider xanh · Giải thích được luồng JWT bằng sơ đồ

### Buổi 5 — Thứ Hai 07/12/2026 — SecurityConfig và API đăng nhập (≈3h)

- [90′] `JwtAuthenticationFilter extends OncePerRequestFilter`; `SecurityConfig`: stateless, tắt CSRF cho `/api/**`, CORS cho `localhost:4200`, `@EnableMethodSecurity`; `AuthenticationEntryPoint`/`AccessDeniedHandler` trả ProblemDetail 401/403.
- [45′] `POST /api/auth/login`, `GET /api/auth/me`.
- [15′] `/actuator/health` public, các endpoint actuator khác chỉ ADMIN.
- [30′] Postman: đăng nhập 7 user; gọi `/me` có và không có token.
- **Xong khi:** Login trả token; /me không token → 401 dạng ProblemDetail

### Buổi 6 — Thứ Ba 08/12/2026 — Swagger và hạ tầng test (≈3h)

- [30′] springdoc-openapi, Swagger UI có nút nhập Bearer token.
- [60′] Testcontainers PostgreSQL dùng chung (singleton + `@ServiceConnection`) theo §11.1 — AI dựng, bạn review.
- [60′] `@WebMvcTest` + spring-security-test: không token → 401, sai role → 403, đúng role → 200 (dùng một endpoint thử có `@PreAuthorize`).
- [30′] 1 integration test `@SpringBootTest` đăng nhập thật qua HTTP.
- **Xong khi:** mvn test xanh, chạy trên Testcontainers

### Buổi 7 — Thứ Tư 09/12/2026 — Angular: khung ứng dụng và đăng nhập (≈3h)

- [30′] Tạo project Angular (standalone components), cài NG-ZORRO.
- [60′] Layout `nz-layout` + **menu 6 mục** theo role (Dashboard, Điện về, Treo, Cắt treo, Monitoring, Báo cáo — bảng §6.0, lấy role từ `/me`); trang trống cho từng menu; trang đăng nhập.
- [60′] `core/`: auth.service, jwt.interceptor, error.interceptor (hiện ProblemDetail bằng `nz-message`), auth.guard, role.guard.
- [30′] Đăng nhập thử bằng cả 7 user, kiểm tra menu (maker01 thấy Treo, Cắt treo và Monitoring; operator01 thấy Monitoring, không thấy Treo).
- **Xong khi:** Đăng nhập từ UI được; menu khác nhau theo role

### Buổi 8 — Thứ Năm 10/12/2026 — Hoàn thiện Sprint 1, tài liệu kiến trúc (≈3h)

- [45′] Rà Definition of Done; xử lý token hết hạn (401 → quay về trang đăng nhập); sửa lỗi.
- [30′] README: cách chạy (docker compose, backend, frontend), danh sách user mẫu.
- [30′] **Tự viết** `docs/adr/0001-mock-t24-boundary.md` dựa trên §3.1 và P1.
- [45′] Đưa `docs/architecture.md` (kèm `docs/images/architecture-overview.svg`) vào repo. Đọc §0–§4, rồi **tự vẽ lại** sơ đồ ngữ cảnh và sơ đồ container ra giấy mà không nhìn tài liệu; đối chiếu và ghi chỗ sai vào `docs/questions.md`. Kiểm tra §8.5 (bảo mật) khớp code Sprint 1.
- [30′] Tự kiểm tra: trình bày luồng JWT trong 5 phút. Gắn tag `sprint-1`.
- **Xong khi:** Đạt DoD Sprint 1 · Repo có tag sprint-1 và docs/architecture.md

## Sprint 2 — Mock T24 & lõi STP

Buổi 9–21 · 11/12/2026 – 29/12/2026 · Tham chiếu: Master plan §3.3, §4, §5.1–5.5, §6.1

**Definition of Done:** T1–T6, T27 xanh; bắn lô 20 điện từ UI và thấy đủ các trạng thái (điện lỗi dừng ở `HOLDING` / `REPAIR`; hồ sơ xử lý làm ở Sprint 3).

### Buổi 9 — Thứ Sáu 11/12/2026 — Mock T24: schema và tra cứu tài khoản (≈3h)

- [45′] **Tự viết** `V3__t24_tables.sql` (§7.4): `t24.accounts` có `account_type` + 2 CHECK (`chk_customer_cif`, `chk_balance_not_neg`); `ledger_entries` có cả TK Nợ và TK Có. Seed **12 TK nội bộ** ngay trong V3 (4 Nostro, 4 TK TTTN, 4 TK chờ hoàn trả); `dev/R__seed_t24_accounts.sql` 20 TK KH — AI sinh dữ liệu, bạn kiểm tra đủ 15 ACTIVE / 3 LOCKED / 2 CLOSED.
- [60′] Package `mockt24`: entity `Account` (enum `AccountType`), `LedgerEntry`, repository; `GET /accounts/{accountNo}` (trả cả `accountType`), `GET /admin/accounts`.
- [45′] `SecurityFilterChain` riêng `@Order(1)` cho `/mock-t24/api/**`, kiểm tra header `X-Internal-Key`.
- [30′] Viết 2 rule ArchUnit ở §9.2 để giữ ranh giới P1.
- **Xong khi:** Tra cứu được cả TK KH và TK nội bộ qua Postman (có X-Internal-Key) · ArchUnit xanh

### Buổi 10 — Thứ Hai 14/12/2026 — Mock T24: hạch toán Nợ/Có idempotent (tự làm) (≈3h)

- [30′] Đọc lại 5 bước hạch toán ở §4.2, vẽ ra giấy. Chú ý bước 2: khóa **theo thứ tự `id`**, bỏ qua Nostro.
- [120′] **Tự viết** `POST /postings` trong một transaction: nạp TK Nợ và TK Có; `SELECT … FOR UPDATE` (`@Lock(PESSIMISTIC_WRITE)`) các TK có theo dõi số dư, theo `id` tăng dần; trùng `postingRef` → trả kết quả cũ, `duplicated = true`; trùng ref khác số tiền hoặc khác cặp TK → 409; TK Nợ không phải nội bộ → 422 `INVALID_DEBIT_ACCOUNT`; TK Có LOCKED/CLOSED → 422; số dư TK Nợ không đủ → 422 `INSUFFICIENT_BALANCE`; trừ Nợ, cộng Có bằng `BigDecimal`; ledger lưu số dư trước/sau của cả hai bên; sinh `t24Ref = FT + yyMMdd + seq`.
- [30′] `GET /postings/{postingRef}` (inquiry).
- **Xong khi:** Gửi 2 lần cùng postingRef chỉ hạch toán 1 lần · Bút toán Nợ TK TTTN / Có TK KH trừ và cộng đúng hai bên

### Buổi 11 — Thứ Ba 15/12/2026 — Mock T24: chế độ giả lập, test đồng thời (≈3h)

- [60′] `SimulationConfig` trong `AtomicReference`; `GET/PUT /admin/simulation`; đủ 5 chế độ ở §4.3 và cờ `idempotencyEnabled`.
- [90′] Test đồng thời (`ExecutorService` + `CountDownLatch`): 50 bút toán cùng lúc vào một TK → số dư đúng; 10 luồng cùng `postingRef` → đúng 1 bút toán.
- [30′] Thử bỏ `FOR UPDATE`, chạy lại test để thấy số dư sai; ghi kết quả rồi khôi phục.
- **Xong khi:** Test đồng thời xanh · Đã thấy tận mắt lỗi khi bỏ lock

### Buổi 12 — Thứ Tư 16/12/2026 — Mock T24: TK nội bộ, chống âm và thứ tự khóa · T27 (≈3h)

- [45′] `GET /accounts/{accountNo}/balance`: chỉ cho TK `SUSPENSE` / `RETURN_PENDING`, TK khác → 422 `NOT_INTERNAL_ACCOUNT`; test.
- [60′] Test T27: ép bút toán Nợ TK TTTN vượt số dư → 422 `INSUFFICIENT_BALANCE`. Thử tạm bỏ kiểm tra ở service để thấy `chk_balance_not_neg` chặn ở DB (chốt chặn I3, P4); ghi kết quả rồi khôi phục.
- [75′] Test "âm tính" thứ tự khóa: hai nhóm luồng hạch toán ngược chiều giữa hai TK TTTN (`VND-SUSP-CITAD-HO` ↔ `VND-SUSP-VCB`). Tạm đổi sang khóa "TK Nợ trước, TK Có sau" để thấy PostgreSQL báo deadlock; khôi phục khóa theo `id` và chạy lại → không deadlock. Ghi kết luận vào sổ tay.
- **Xong khi:** T27 xanh · Đã thấy deadlock khi khóa sai thứ tự và hết khi khóa theo id

### Buổi 13 — Thứ Năm 17/12/2026 — CoreBankingClient và ánh xạ lỗi (≈3h)

- [30′] Đọc §4.4 và tài liệu Spring `RestClient`.
- [90′] Interface `CoreBankingClient` (4 phương thức, thêm `getBalance`); `HttpCoreBankingClient`: connect 2s, read 5s, header `X-Internal-Key` và `X-Correlation-Id`. **Tự viết** phần ánh xạ lỗi sang `T24BusinessException` (có cờ `needsInvestigation()` cho `INVALID_DEBIT_ACCOUNT`, `INSUFFICIENT_BALANCE`, `409`) / `T24UnavailableException` / `T24TimeoutException`.
- [60′] Integration test gọi Mock T24 thật (`RANDOM_PORT`): 200, 404, 422 phía TK Có, 422 phía TK Nợ, 409, 503 COB, read timeout (chế độ `SLOW`).
- **Xong khi:** Mỗi dòng của bảng ánh xạ §4.4 có một test

### Buổi 14 — Thứ Sáu 18/12/2026 — Parser 4 kênh và Simulator formatter (≈3h)

- [30′] Enum `Channel`, record `IncomingMessage`, `MessageParseException`.
- [90′] Tự liệt kê test case trước (thiếu trường, số tiền sai, ngày sai, ký tự đặc biệt), rồi để AI viết `CitadPipeParser`, `VcbJsonParser`, `BidvXmlParser`, `ParserRegistry`; bạn review và chạy test.
- [45′] `ChannelMessageFormatter` cho Simulator + test round-trip `parse(format(x)) == x`.
- [15′] Ghi các lỗi AI vào nhật ký review.
- **Xong khi:** Test parser và round-trip xanh cho cả 4 kênh

### Buổi 15 — Thứ Hai 21/12/2026 — Payment và State machine (tự làm) · T6 (≈3h15)

- [60′] **Tự viết** `V4__payment_tables.sql`: thêm `posting_leg`, `current_posting_ref`, `credit_account` / `credit_name` / `posting_narrative`, nhóm cột Treo / TK TTTN (`hold_reason_code`, `held_at`, `suspense_account`, `suspense_t24_ref`, `suspended_at`, `cleared_at`), 3 CHECK và partial index `idx_payment_suspense_outstanding`; entity `IncomingPayment` (`BigDecimal`, `Instant`, `LocalDate`, `@Version`), `PaymentEvent` (detail JSONB), enum `PostingLeg`.
- [75′] `PaymentStatus` **9 trạng thái** (có `REPAIR`, `HOLDING`, `SUSPENDED`) với bảng `ALLOWED` và `canTransitionTo`; `PaymentStateMachine.transition(...)` cập nhật trạng thái, ghi đúng 1 `payment_events` và kiểm tra **đích đến khớp với chặng** (§5.5); sai → `InvalidStateTransitionException` → 409.
- [60′] Unit test toàn bộ cặp chuyển trạng thái hợp lệ / không hợp lệ và các tổ hợp trạng thái – chặng (T6).
- **Xong khi:** T6 xanh (gồm cả kiểm tra chặng)

### Buổi 16 — Thứ Ba 22/12/2026 — IngestService và chống trùng · T2, T3 (≈3h)

- [30′] Đọc §3.3 và bước 1 của §6.1 Backend.
- [75′] `IngestService.receive`: parse → TX1 insert `RECEIVED` + event; trùng `uq_payment_source` → trả bản ghi cũ; `posting_ref = channel + "-" + sourceRef`, `current_posting_ref = posting_ref`, `posting_leg = DIRECT`, `credit_account` / `credit_name` / `posting_narrative` lấy từ điện gốc.
- [60′] Test T2 (gửi 2 lần) và T3 (10 luồng cùng mã) ở tầng ingest: chỉ 1 bản ghi điện.
- [15′] Kiểm tra: bắt exception trùng xong, transaction có bị đánh dấu rollback-only không? Ghi lại cách xử lý đã chọn.
- **Xong khi:** T2, T3 xanh ở tầng ingest

### Buổi 17 — Thứ Tư 23/12/2026 — Validation chain và chuẩn hóa tên (≈3h)

- [30′] `NameNormalizer` + unit test ("Trần  Thị B." → `TRAN THI B`, chữ đ/Đ).
- [105′] `PaymentRule`, `PaymentContext`; `FormatRule`, `AccountExistsRule`, **`AccountTypeRule`** (TK nhận phải là `CUSTOMER` → `ACC_NOT_CUSTOMER`), `AccountStatusRule`, `NameMatchRule` (bỏ qua ở chặng `HOLD` và `CUT_CREDIT`); dừng ở rule đầu tiên vi phạm, đúng mã lỗi §5.3.
- [45′] Unit test từng rule với dữ liệu tài khoản giả, gồm điện ghi thẳng vào số TK TTTN.
- **Xong khi:** Test các rule xanh, đúng reason code

### Buổi 18 — Thứ Năm 24/12/2026 — StpService và luồng bất đồng bộ (tự làm) · T1 (≈3h)

- [30′] Đọc §3.3, §10.4; nhắc lại P2: không gọi T24 bên trong `@Transactional`.
- [30′] `AsyncConfig`: `stpExecutor` (core 4, max 8, queue 500, `CallerRunsPolicy`) + `TaskDecorator` sao chép MDC.
- [90′] **Tự viết** `StpService.process` cho chặng `DIRECT`: TX2 `RECEIVED → PROCESSING`; ngoài TX gọi `getAccount` → rules → `post`; TX3 ghi kết quả theo §4.4 và §5.3 (lỗi người hưởng → `HOLDING`, lỗi dữ liệu / Cần kiểm tra → `REPAIR`; hồ sơ xử lý nối vào ở Sprint 3); dùng `TransactionTemplate` cho các TX ngắn. `StpEventListener`: `@TransactionalEventListener(AFTER_COMMIT)` + `@Async`.
- [30′] Test T1 (điện hợp lệ → `POSTED_SUCCESS`, số dư tăng đúng, có `t24_ref`) dùng Awaitility.
- **Xong khi:** T1 xanh

### Buổi 19 — Thứ Sáu 25/12/2026 — Simulator API và API tra cứu điện · T4 (≈3h)

- [60′] `POST /api/simulator/messages`, `/batches` với tỷ lệ kịch bản (VALID, NAME_MISMATCH, ACC_NOT_FOUND, ACC_LOCKED, BAD_ACCOUNT_FORMAT, DUPLICATE) — AI viết, bạn review.
- [75′] `GET /api/payments` (Specification + Pageable, bộ lọc ở §8), `/{id}`, `/{id}/events`; DTO qua MapStruct; đếm số câu SQL để chắc không N+1.
- [45′] Test T4 (bản Sprint 2): sai tên / TK khóa / TK đóng / TK không tồn tại → `HOLDING`; số TK sai định dạng → `REPAIR`; đúng `reason_code`, không có bút toán.
- **Xong khi:** T4 (bản Sprint 2) xanh · API danh sách không bị N+1

### Buổi 20 — Thứ Hai 28/12/2026 — Angular: menu Điện về – tab Tra cứu điện, Simulator (≈3h15)

- [90′] Menu Điện về, tab *Tra cứu điện*: `nz-table` phân trang phía server, bộ lọc, status-tag theo màu §10.6 (đủ 9 trạng thái, gồm `REPAIR`, `HOLDING`, `SUSPENDED`), money pipe. Tab *Điện lỗi cần sửa* để trống tới Sprint 4.
- [60′] Drawer chi tiết: thông tin chuẩn hóa, bản tin gốc, dòng thời gian `nz-timeline` từ events.
- [45′] Modal Simulator: bắn 1 điện (sửa được TK/tên/số tiền) và bắn lô.
- **Xong khi:** Bắn lô 20 điện từ UI và thấy đủ các trạng thái

### Buổi 21 — Thứ Ba 29/12/2026 — Test lõi và hoàn thiện Sprint 2 · T5 (≈3h)

- [60′] T5: 50 điện đồng thời vào cùng 1 TK (đi qua cả ingest) → số dư cuối = số dư đầu + tổng tiền.
- [30′] T2, T3 end-to-end: chỉ 1 bút toán trong `t24.ledger_entries`.
- [45′] Rà code theo P1–P8, sửa chỗ vi phạm.
- [45′] README cập nhật; tự giải thích luồng STP trong 5 phút. Gắn tag `sprint-2`.
- **Xong khi:** T1–T6, T27 xanh · Đạt DoD Sprint 2

## Sprint 3 — Treo & Cắt treo (Maker–Checker)

Buổi 22–32 · 30/12/2026 – 14/01/2027 · Tham chiếu: Master plan §5.3–5.7, §6.0–6.3, §7.3, §8, §9.5

**Definition of Done:** T4 (bản Sprint 3), T8–T11, T19–T22, T26 xanh; demo trên UI: điện sai tên → Treo → Maker chuyển vào TK TTTN → Checker duyệt → Cắt treo → Maker Báo có → Checker duyệt → số dư TK TTTN về 0.

### Buổi 22 — Thứ Tư 30/12/2026 — Nghiệp vụ Treo / Cắt treo, chặng hạch toán và cấu hình (≈3h)

- [45′] Đọc §5.3–§5.7 và §6.0–§6.3; vẽ ra giấy 3 hàng chờ (Điện về, Treo, Cắt treo), bảng 4 chặng (Nợ / Có, `posting_ref`, đích đến) và vòng đời hồ sơ `ORIGINAL → PENDING → PROCESSING → AUTHORISED`.
- [45′] Cấu hình `suspense-accounts` (TK TTTN), `return-pending-accounts` vào `@ConfigurationProperties` + validator lúc khởi động (thiếu TK cho kênh nào → app không lên) + test.
- [45′] `PostingLeg`, `PostingCommandFactory`: suy ra cặp TK và `posting_ref` theo chặng và hồ sơ (`-D`, `-H`, `-C`, `-R{caseId}`), luôn dùng `payment.amount` (M6), TK TTTN / chờ hoàn trả lấy từ cấu hình (M9) + unit test cả 4 chặng.
- [45′] `LegResultMapper` theo bảng ánh xạ §5.6 + unit test từng ô của bảng.
- **Xong khi:** Unit test factory và mapper phủ đủ 4 chặng × 5 loại kết quả · App không khởi động khi thiếu cấu hình TK TTTN

### Buổi 23 — Thứ Năm 31/12/2026 — Schema V5 và hồ sơ xử lý (tự làm) · T4 (≈3h)

- [60′] **Tự viết** `V5__work_cases.sql` (§7.3): partial unique index `uq_one_open_case_per_payment` (`WHERE closed_at IS NULL`), `UNIQUE (posting_ref)`, các CHECK (`chk_maker_ne_checker`, `chk_action_by_type`, `chk_credit_account`, `chk_submitted`, `chk_t24_status`, `chk_closed`).
- [75′] Entity `WorkCase` (`@Version`), enum `CaseType`, `CaseStatus`; `WorkCaseLedger` (`ensureOpen`, `complete`, `close`). `PaymentStateMachine` gọi `ensureOpen` khi điện vào `REPAIR` / `HOLDING` / `SUSPENDED` — từ nay STP tự tạo hồ sơ `TREO` / `DIEN_VE` trong cùng transaction.
- [45′] Nâng T4 lên bản Sprint 3 (kèm đúng 1 hồ sơ `ORIGINAL` cùng loại). Thử chèn hồ sơ mở thứ hai cho cùng một điện → DB chặn (M2).
- **Xong khi:** Flyway V5 chạy · T4 bản Sprint 3 xanh

### Buổi 24 — Thứ Hai 04/01/2027 — PostingExecutor cho mọi chặng (tự làm) (≈3h)

- [30′] Đọc lại P2, P5; vẽ luồng TX-a → gọi T24 ngoài TX → TX-b, và quy tắc "đóng hồ sơ cũ trước, rồi mới đổi trạng thái điện" (architecture L7).
- [120′] **Tự viết** `PostingExecutor.execute(paymentId)` chạy một chặng bất kỳ: TX-a (`PROCESSING`, `posting_leg`, `current_posting_ref`); ngoài TX gọi T24 (chặng `HOLD` đích TK KH và `CUT_CREDIT` kiểm tra lại M5 bằng `getAccount`); TX-b ghi kết quả theo `LegResultMapper`, cập nhật hồ sơ (`AUTHORISED` + `SUCCESS` / `ERROR`), Treo vào TK TTTN thì lưu `suspense_*` và state machine mở hồ sơ `CAT_TREO`. Chuyển `StpService` sang giao chặng `DIRECT` cho `PostingExecutor` (L6).
- [30′] Chạy lại T1, T4 sau khi chuyển.
- **Xong khi:** `PostingExecutor` chạy được cả 4 chặng (test gọi trực tiếp) · T1, T4 vẫn xanh

### Buổi 25 — Thứ Ba 05/01/2027 — Khung casework: nhận GD, sửa, gửi duyệt, trả về · T10, T22 (≈3h)

- [90′] `CaseWorkflowService` dùng chung cho 3 menu: nhận GD (`UPDATE … WHERE assignee_id IS NULL`, M8 → 409 `CASE_ALREADY_ASSIGNED`), trả lại hàng chờ, sửa (chỉ người giữ, chỉ `ORIGINAL`), gửi duyệt (M5 → 400 `INVALID_CREDIT_ACCOUNT`), trả về (bắt buộc ghi chú); ghi event `CASE_*`. `GET /api/accounts/lookup/{accountNo}`.
- [45′] `HoldingController`, `SuspenseController` (prefix `/api/holding/**`, `/api/suspense/**`): hàng chờ theo tab, `summary` tổng theo kênh, các thao tác trên; `PUT` nhận `action` riêng của từng menu.
- [45′] Test T10 (hai Maker cùng nhận một hồ sơ; Maker không giữ mà sửa → 403) và T22 (TK đích là TK TTTN / Nostro → 400).
- **Xong khi:** T10, T22 xanh

### Buổi 26 — Thứ Tư 06/01/2027 — Duyệt hồ sơ = thực hiện chặng (tự làm) (≈3h)

- [120′] **Tự viết** `CaseApprovalService.approve`: TX1 khóa optimistic theo `version`; kiểm tra M3 (→ 403 `SELF_APPROVAL_NOT_ALLOWED`); hồ sơ `PROCESSING`, sinh `posting_ref` `-H{id}` (Treo) / `-C{id}` (Báo có) / `-R{id}` (Trả lại); điện sang `PROCESSING` với chặng tương ứng, chép TK đích sang điện. Sau commit gọi `PostingExecutor`. `ObjectOptimisticLockingFailureException` → 409 `CONCURRENT_MODIFICATION`.
- [45′] Postman: duyệt Treo → TK KH; Treo → TK TTTN (thấy hồ sơ `CAT_TREO` mới); Báo có; Trả lại; Checker trả về rồi Maker gửi lại.
- [15′] Ghi vào sổ tay: vì sao không gọi T24 trong TX1; vì sao ref theo `caseId`.
- **Xong khi:** Duyệt được cả 4 hướng qua Postman · Thấy bút toán Nợ Nostro / Có TK TTTN và Nợ TK TTTN trong `t24.ledger_entries`

### Buổi 27 — Thứ Năm 07/01/2027 — Test Maker–Checker · T8, T9, T19 (≈3h)

- [60′] T8: hai Checker duyệt cùng một hồ sơ Treo → 1 thành công, 1 nhận 409, chỉ **1 bút toán**.
- [30′] T9: `lead01` tự duyệt hồ sơ do mình gửi duyệt → 403.
- [60′] T19: Treo → TK KH (`POSTED_SUCCESS`, ref `-H{id}`) và Treo → TK TTTN (`SUSPENDED`, TK TTTN tăng, hồ sơ `TREO` đóng, đúng 1 hồ sơ `CAT_TREO`).
- [30′] Kiểm tra `payment_events`: mỗi lần đổi trạng thái điện đúng 1 event `STATUS_CHANGED` có `leg`, `postingRef` (P3); mỗi thao tác hồ sơ có event `CASE_*`.
- **Xong khi:** T8, T9, T19 xanh

### Buổi 28 — Thứ Sáu 08/01/2027 — Test cắt treo, lỗi khi duyệt, đồng thời · T11, T20, T21, T26 (≈3h)

- [45′] T11: Báo có → `POSTED_SUCCESS`, TK TTTN giảm, TK KH tăng, `suspense_t24_ref ≠ t24_ref`. T20: Trả lại → `RETURNED`, TK chờ hoàn trả tăng, `cleared_at` có giá trị.
- [45′] T21: khóa TK KH sau khi Maker gửi duyệt Treo → điện về `HOLDING`, không có bút toán, hồ sơ `AUTHORISED` + `ERROR` chưa đóng, không còn hiện ở hàng chờ Treo.
- [75′] T26: 50 luồng đồng thời cùng kênh, một nửa duyệt Treo vào TK TTTN, một nửa Báo có → không deadlock, số dư TK TTTN cuối đúng.
- [15′] Ghi kết quả và các lỗi phát hiện vào sổ tay.
- **Xong khi:** T11, T20, T21, T26 xanh

### Buổi 29 — Thứ Hai 11/01/2027 — Angular: menu Treo (≈3h)

- [60′] holding-queue: ô lọc Status *Chờ xử lý* / *Chờ duyệt* / *Đang hạch toán* (thay cho tab — chốt 19/11/2026, xem master plan §6.2); lý do treo, ngày treo / số ngày treo, người giữ, tình trạng hồ sơ; đầu trang số điện và tổng tiền đang treo theo kênh; nút *Nhận GD* / *Trả lại hàng chờ*.
- [75′] holding-form: *Ghi Có TK KH* (tra cứu TK → tên, loại, trạng thái) hoặc *Chuyển vào TK TTTN*; khối xem trước bút toán (component `posting-preview` dùng chung); *Gửi duyệt*.
- [45′] holding-compare cho Checker: 2 cột *Điện gốc + lý do treo* ↔ *Hướng xử lý + bút toán xem trước*; *Duyệt* / *Trả về* (gửi kèm `version`, bắt buộc ghi chú khi trả về); hiển thị lỗi 400/403/409 thân thiện.
- **Xong khi:** Maker và Checker xử lý trọn một hồ sơ Treo trên UI

### Buổi 30 — Thứ Ba 12/01/2027 — Angular: menu Cắt treo và drawer (≈3h)

- [60′] suspense-queue: TK TTTN, bút toán vào TTTN, ngày vào TTTN / số ngày, lý do treo gốc, người giữ; đầu trang tổng theo kênh.
- [60′] suspense-form (*Báo có* nhập TK KH / *Trả lại* ghi lý do, kèm xem trước bút toán) và suspense-compare; tách component `case-actions` dùng chung với Treo.
- [60′] Drawer chi tiết điện thêm khối "Hồ sơ xử lý" và "Bút toán". Chạy trọn luồng với maker01, checker01 và lead01.
- **Xong khi:** Chạy trọn Treo → Cắt treo trên UI · Drawer hiển thị đủ 2 bút toán và 2 hồ sơ

### Buổi 31 — Thứ Tư 13/01/2027 — Rà nghiệp vụ, refactor, ADR 0015 (≈3h)

- [45′] So từng màn hình với §6.0–§6.3: Treo và Cắt treo có thao tác khác nhau; menu và nút đúng vai trò; Maker không giữ hồ sơ thì không thấy nút sửa.
- [60′] Refactor phần trùng giữa `holding` và `suspense` (backend lẫn frontend), giữ R5: hai package không gọi nhau.
- [45′] **Tự viết** `docs/adr/0015-casework.md`: một khung hồ sơ cho 3 menu, tách trạng thái quy trình khỏi kết quả T24, "chuyển xử lý lại" tạo hồ sơ mới.
- [30′] Chạy lại toàn bộ test Sprint 2–3.
- **Xong khi:** Toàn bộ test Sprint 3 xanh sau refactor · Có ADR 0015

### Buổi 32 — Thứ Năm 14/01/2027 — Hoàn thiện Sprint 3 (≈3h)

- [60′] Rà DoD, chạy toàn bộ test, sửa lỗi.
- [45′] **Tự viết** `docs/adr/0003-holding-and-suspense.md`: vì sao Treo là hàng chờ chưa hạch toán và Checker mới quyết định tiền đi đâu, vì sao mỗi lần duyệt một `posting_ref` theo hồ sơ, vì sao duyệt bằng 2 transaction.
- [45′] Demo trên UI: điện sai tên → Treo → Maker chuyển vào TK TTTN → Checker duyệt → Cắt treo → Maker Báo có → Checker duyệt; xem số dư TK TTTN về 0 (DBeaver / Postman `getBalance`).
- [30′] Tự kiểm tra: M1–M9 được cưỡng chế ở DB hay ở service, vì sao; giải thích P8. README; gắn tag `sprint-3`.
- **Xong khi:** T4, T8–T11, T19–T22, T26 xanh · Đạt DoD Sprint 3

## Sprint 4 — Điện về & Monitoring

Buổi 33–43 · 15/01/2027 – 29/01/2027 · Tham chiếu: Master plan §4.3–4.4, §5.6, §6.1, §6.4, §9.5

**Definition of Done:** T7, T12–T15, T23–T25, T43, T44 xanh; demo được trọn kịch bản `POSTED_THEN_TIMEOUT` trên UI ở chặng Treo và Cắt treo; demo một điện lỗi → Điện về → sửa → thành công, và một hồ sơ Treo lỗi → chuyển xử lý lại → thành công.

### Buổi 33 — Thứ Sáu 15/01/2027 — Resilience4j: circuit breaker và retry · T14 (≈3h)

- [30′] Đọc tài liệu Resilience4j: các trạng thái circuit breaker, retry.
- [90′] Circuit breaker `t24` bọc cả **4** phương thức; retry `t24-read` chỉ cho `getAccount`, `getBalance` và `inquire` (`post` không retry); cấu hình theo §9.5; `CallNotPermittedException` → `T24UnavailableException` (`T24_CIRCUIT_OPEN`).
- [60′] Test T14: `RANDOM_FAIL 100%` → circuit breaker OPEN, lời gọi sau đó fail nhanh.
- **Xong khi:** T14 xanh (phần circuit breaker)

### Buổi 34 — Thứ Hai 18/01/2027 — InquiryService và POSTING_UNKNOWN (tự làm) · T13 (≈3h)

- [30′] Đọc lại P5; vẽ luồng timeout → `POSTING_UNKNOWN` → inquiry, **cho từng chặng**.
- [90′] **Tự viết** `InquiryService`: inquire `current_posting_ref`; 200 → đích đến theo chặng (`POSTED_SUCCESS` / `SUSPENDED` / `RETURNED`), lưu `t24_ref` hoặc `suspense_t24_ref`; chặng có hồ sơ thì cập nhật hồ sơ trong cùng TX (tìm theo `posting_ref`, Treo vào TTTN thì mở hồ sơ `CAT_TREO`); 404 → về `PROCESSING` và hạch toán lại cùng chặng, cùng ref; ghi event `INQUIRY`.
- [60′] Test T13: chế độ `POSTED_THEN_TIMEOUT` → `POSTING_UNKNOWN` → inquiry → `POSTED_SUCCESS`, số dư tăng đúng 1 lần.
- **Xong khi:** T13 xanh

### Buổi 35 — Thứ Ba 19/01/2027 — RetryJob với SKIP LOCKED và hết lượt · T12 (≈3h)

- [30′] Đọc tài liệu PostgreSQL về `FOR UPDATE SKIP LOCKED`.
- [90′] `RetryJob` (`@Scheduled(fixedDelay = 30s)`): bỏ qua khi circuit breaker OPEN; lấy tối đa 50 điện đến hạn bằng `FOR UPDATE SKIP LOCKED` trong một TX ngắn chỉ để "nhận việc" (L1), gọi T24 ở ngoài TX (P2); UNKNOWN → inquiry trước, ERROR → `PostingExecutor` chạy lại **đúng chặng** đang dở; backoff 1m, 2m, 5m, 10m, 30m; **hết lượt** (quá 5 lần) → điện về hàng chờ của chặng (`DIRECT` → `REPAIR` + hồ sơ `DIEN_VE` `RETRY_EXHAUSTED`; `HOLD` → `HOLDING`; `CUT_*` → `SUSPENDED`; hồ sơ báo lỗi).
- [60′] Test T12 (`COB_RUNNING` → `ONLINE` → RetryJob → `POSTED_SUCCESS`) và unit test backoff với `Clock` giả.
- **Xong khi:** T12 xanh · Backoff đúng theo bảng

### Buổi 36 — Thứ Tư 20/01/2027 — RecoveryJob, hết lượt và test "âm tính" T7 · T7, T15, T23 (≈3h)

- [45′] `RecoveryJob` (60s): `RECEIVED` quá 1 phút → đẩy lại STP; `PROCESSING` quá 5 phút (mọi chặng) → `POSTING_UNKNOWN` (`PROCESSING_STUCK`). Test T15: lùi `processing_started_at` 10 phút → `POSTING_UNKNOWN`.
- [60′] Test T23: (a) `COB_RUNNING` kéo dài ở chặng `DIRECT` → hết lượt → `REPAIR` + hồ sơ `DIEN_VE`; (b) chặng `HOLD` hết lượt → `HOLDING`, hồ sơ báo lỗi; (c) `INSUFFICIENT_BALANCE` (ép bằng cấu hình sai) → vào hàng chờ ngay, không retry.
- [45′] T7: tắt idempotency, bỏ qua inquiry, chế độ `POSTED_THEN_TIMEOUT` rồi retry → số dư tăng 2 lần. Viết kết luận vào `docs/adr/0002-timeout-inquiry.md`.
- [30′] Tự giải thích: vì sao điện `POSTING_UNKNOWN` không bao giờ "hết lượt" sang hàng chờ.
- **Xong khi:** T7, T15, T23 xanh · Có ADR 0002

### Buổi 37 — Thứ Năm 21/01/2027 — Điện về: sửa và chạy lại STP (tự làm) (≈3h)

- [30′] Đọc §6.1; vẽ luồng duyệt Điện về: TX1 (ref `-D{caseId}`, chép TK / tên / nội dung đã sửa sang điện) → STP chạy lại đủ validation chain ngoài TX → TX2 đóng hồ sơ `DIEN_VE`.
- [105′] **Tự viết** `RepairCaseService` trên khung `casework` (trường được sửa: TK có, tên, nội dung; TK Nợ không sửa) và phần duyệt; khi điện rơi lại vào Treo / Điện về thì đóng hồ sơ cũ `ERROR` trước, state machine mở hồ sơ mới. `RepairController` (`/api/repair/**`).
- [45′] Postman: điện sai định dạng TK → sửa → duyệt → `POSTED_SUCCESS`; sửa nhưng tên vẫn sai → sang Treo.
- **Xong khi:** Duyệt Điện về chạy lại STP đúng, có bút toán ref `-D{id}`

### Buổi 38 — Thứ Sáu 22/01/2027 — Test Điện về và Angular tab "Điện lỗi cần sửa" · T43 (≈3h)

- [60′] T43: (a) sửa TK đúng → `POSTED_SUCCESS`, hồ sơ `SUCCESS`; (b) tên vẫn sai → `HOLDING` + hồ sơ `TREO` mới, hồ sơ `DIEN_VE` đóng `ERROR`; (c) Checker trả về rồi Maker gửi lại.
- [90′] Menu Điện về: tab *Điện lỗi cần sửa* (repair-queue, repair-form có tra cứu TK, repair-compare tô màu ô đã sửa), dùng lại `case-actions`; tab *Tra cứu điện* giữ như Sprint 2.
- [30′] Chạy thử trên UI với maker01 / checker01.
- **Xong khi:** T43 xanh · Sửa và chạy lại một điện lỗi được từ UI

### Buổi 39 — Thứ Hai 25/01/2027 — Monitoring API và chuyển xử lý lại (tự làm) · T44 (≈3h)

- [90′] `GET /api/monitoring/items?group=…` (4 nhóm: hồ sơ báo lỗi + điện `POSTED_ERROR` / `POSTING_UNKNOWN`, trả `posting_leg`, `current_posting_ref`, nhãn); `POST /payments/{id}/inquiry`; **tự viết** `CaseTransferService` (`POST /cases/transfer`): mỗi hồ sơ một TX, kiểm M7 (→ 409 `NOT_TRANSFERABLE`), đóng hồ sơ cũ, tạo hồ sơ mới cùng loại, ghi `superseded_by`, event `CASE_TRANSFERRED`.
- [45′] `GET/PUT /api/monitoring/t24-simulation` (chuyển tiếp), `GET /api/monitoring/health` gộp Actuator + circuit breaker + HikariCP + heap — AI viết, bạn review. Phân quyền: các API `GET` cho cả 4 vai trò; Inquiry, chuyển xử lý lại, đổi chế độ chỉ OPERATOR / ADMIN — MAKER gọi → 403.
- [45′] T44: (a) chuyển hồ sơ Treo lỗi ở T21, sửa TK khác, duyệt → `POSTED_SUCCESS` ref `-H{id mới}`; (b) 2 Operator chuyển cùng lúc → 1 thành công, 1 nhận 409.
- **Xong khi:** T44 xanh · Các API Monitoring chạy đúng quyền

### Buổi 40 — Thứ Ba 26/01/2027 — Lỗi kỹ thuật ở chặng Treo và cắt treo · T24, T25 (≈3h)

- [60′] T24: `POSTED_THEN_TIMEOUT` ở chặng `HOLD` (vào TK TTTN) và ở chặng `CUT_CREDIT` → `POSTING_UNKNOWN` → inquiry đúng `current_posting_ref` → `SUSPENDED` / `POSTED_SUCCESS`; TK TTTN tăng / giảm **đúng 1 lần**; hồ sơ `SUCCESS`; trong lúc `POSTING_UNKNOWN` thì chuyển xử lý lại → 409.
- [90′] T25: bắn lô 200 điện (có lỗi) + xử lý ngẫu nhiên ở Điện về, Treo, Cắt treo + `RANDOM_FAIL` rồi về `ONLINE` và chạy `RetryJob` tới khi hết điện lỗi → kiểm I1 cho cả 4 kênh, I2, I4, không TK TTTN nào âm. Viết helper `InvariantChecker` để dùng lại cho thẻ đối soát sau Tết.
- [30′] Rà P2, P5, P8 trong `RetryJob`, `RecoveryJob`, `InquiryService`, `CaseTransferService`.
- **Xong khi:** T24, T25 xanh

### Buổi 41 — Thứ Tư 27/01/2027 — Angular: màn hình Monitoring (≈3h)

- [45′] Thanh điều khiển Mock T24: chọn chế độ, tham số, công tắc idempotency.
- [90′] Danh sách lỗi 4 tab (Ghi Có tự động / Treo / Báo có / Trả lại): chặng, mã lỗi, `retry_count`, `next_retry_at`, nhãn *Đang tự retry* / *Chưa rõ kết quả* / *Lỗi – chờ chuyển xử lý lại*; cảnh báo *tiền đang ở TK TTTN* với Báo có / Trả lại; nút Inquiry; chọn nhiều → **Chuyển xử lý lại**, hiện kết quả từng dòng.
- [45′] Thẻ sức khỏe (circuit breaker, DB pool, heap), tự làm mới định kỳ. Đăng nhập maker01 / checker01: xem được cả màn hình nhưng không thấy nút Inquiry, Chuyển xử lý lại, không đổi được chế độ Mock T24.
- **Xong khi:** Điều khiển Mock T24, inquiry và chuyển xử lý lại được từ UI · Phân biệt được lỗi ở từng chặng · Maker, Checker chỉ xem

### Buổi 42 — Thứ Năm 28/01/2027 — Chạy các kịch bản lỗi trên UI (≈3h)

- [120′] Lần lượt trên UI: `COB_RUNNING` → `ONLINE`; COB kéo dài tới hết lượt → điện vào Điện về; `POSTED_THEN_TIMEOUT` (ghi Có trực tiếp, lúc duyệt Treo **và** lúc duyệt Báo có); TK bị khóa sau khi gửi duyệt → Monitoring → chuyển xử lý lại; `RANDOM_FAIL 100%`; `SLOW`. Mỗi kịch bản ghi timeline điện, hồ sơ và số dư TK KH / TK TTTN trong t24 vào `docs/demo-scenarios.md`.
- [60′] Sửa các lỗi phát hiện được.
- **Xong khi:** Demo được `POSTED_THEN_TIMEOUT` trên UI, số dư chỉ thay đổi 1 lần ở mọi chặng · Demo được chuyển xử lý lại

### Buổi 43 — Thứ Sáu 29/01/2027 — Hoàn thiện Sprint 4 (≈3h)

- [60′] Chạy toàn bộ test; T7, T12–T15, T23–T25, T43, T44 xanh.
- [45′] README phần Điện về và Monitoring; gắn tag `sprint-4`.
- [45′] Tự kiểm tra: vì sao `post` không được retry tự động; `SKIP LOCKED` giải quyết vấn đề gì; circuit breaker mở thì RetryJob làm gì; vì sao hồ sơ có điện `POSTING_UNKNOWN` không được chuyển xử lý lại; vì sao chuyển xử lý lại tạo hồ sơ mới thay vì mở lại hồ sơ cũ.
- [30′] Rà lại menu theo từng vai trò (6 menu, §6.0).
- **Xong khi:** Đạt DoD Sprint 4

## Chốt bản lõi — README, ADR & demo

Buổi 44–45 · 01/02/2027 – 02/02/2027 · Tham chiếu: Master plan §3.1, §5.6, §6.0

**Definition of Done:** Toàn bộ test T1–T15, T19–T27, T43, T44 xanh; chạy được kịch bản demo bản lõi trong 10 phút; có video demo.

### Buổi 44 — Thứ Hai 01/02/2027 — README, ADR và tài liệu kiến trúc (≈3h)

- [60′] README: cách chạy, user mẫu, 6 menu và ai dùng menu nào, kịch bản demo có Điện về / Treo / Cắt treo / chuyển xử lý lại; phần kiến trúc chỉ tóm tắt và trỏ sang `docs/architecture.md`.
- [45′] Hoàn thiện ADR 0004 (retry bằng DB, hết lượt thì vào hàng chờ), 0005 (chống trùng bằng UNIQUE) và 0008 (modular monolith thay vì microservice, dựa trên `architecture.md` §1.4); rà lại 0001–0003, 0015. ADR 0006, 0007 viết sau Tết.
- [45′] Cập nhật `docs/architecture.md` theo code thực tế: sơ đồ thành phần (§4), bảng luồng chạy (§6.1), mục "Làm rõ thêm" (§6.4), trạng thái ADR (§9), rủi ro (§10); xuất bản PDF.
- [30′] Nhờ AI review toàn repo; ghi góp ý nào đúng, nào sai.
- **Xong khi:** README, ADR và tài liệu kiến trúc đủ để người khác tự chạy và hiểu thiết kế · architecture.md khớp code bản lõi

### Buổi 45 — Thứ Ba 02/02/2027 — Demo 10 phút — chốt bản lõi (≈3h)

- [60′] Chạy từ đầu: `docker compose --profile core up` → backend → frontend; toàn bộ test xanh.
- [75′] Tập demo 10 phút: bắn lô 20 điện → điện lỗi vào Điện về và Treo → Maker–Checker xử lý (sửa và chạy lại; Treo → TK KH; Treo → TK TTTN → Báo có / Trả lại) → `POSTED_THEN_TIMEOUT` lúc Báo có → một hồ sơ lỗi được chuyển xử lý lại → số dư TK TTTN khớp danh sách điện đang ở TK TTTN. Quay video màn hình.
- [45′] Tự kiểm tra: giải thích P1–P8 bằng lời; trình bày kiến trúc, luồng STP và 3 hàng chờ trong 5 phút. Gắn tag `core-demo`.
- **Xong khi:** Toàn bộ test lõi xanh · Có video demo

## Dự phòng — Trước Tết

Buổi 46 · 03/02/2027 · Tham chiếu: Không có bài mới

**Definition of Done:** Bù phần chậm; viết mục dự án trong CV; tag `v1.0-core`.

### Buổi 46 — Thứ Tư 03/02/2027 — Bù chậm, CV và chốt phiên bản lõi (≈3h)

- [90′] Bù sprint đang chậm, ưu tiên các kịch bản test chưa xanh; nếu đã xong thì refactor những chỗ ghi trong nhật ký review, chạy lại toàn bộ test.
- [45′] Viết phần dự án trong CV: bài toán, kiến trúc, 2–3 quyết định thiết kế (ví dụ: Treo chưa hạch toán và khung hồ sơ Maker–Checker; chỉ làm lại khi chắc chắn chưa hạch toán), 1 lỗi AI đã bắt.
- [45′] Dọn repo, gắn tag `v1.0-core`; ghi kế hoạch sau Tết: Sprint 6 (Dashboard, Báo cáo) rồi Sprint 5 (Kafka, Redis). Ôn phỏng vấn dời sang sau `v1.0` (buổi 62) hoặc làm khi bù xong sớm.
- **Xong khi:** Repo có tag v1.0-core · CV có mục dự án

## Sprint 6 — Dashboard & Báo cáo (sau Tết)

Buổi 47–52 · 11/02/2027 – 18/02/2027 · Tham chiếu: Master plan §6.5, §6.6 · làm trước Sprint 5

**Definition of Done:** T18 xanh; thẻ đối soát TK TTTN hiển thị đúng (I1); tải được 4 báo cáo từ UI.

### Buổi 47 — Thứ Năm 11/02/2027 — Khởi động lại và Dashboard backend (≈3h)

- [45′] Chạy lại dự án sau Tết, toàn bộ test xanh.
- [30′] Viết 3 câu SQL ở §6.5 trong DBeaver trước; `EXPLAIN` xem có dùng `idx_payment_value_date` và `idx_payment_suspense_outstanding`.
- [75′] Projection record; `GET /api/dashboard/summary?date`, `/hourly?date`; gom nhóm Thành công / Điện về chờ sửa / **Đang treo** / Ở TK trung gian / Lỗi / Đang xử lý / Đã trả lại; `@Cacheable(cacheNames = "dashboard", key = "#date")` với cache trong bộ nhớ (`ConcurrentMapCacheManager`) — Sprint 5 chỉ đổi cấu hình sang Redis.
- [30′] Bắn lô 500 điện để có dữ liệu.
- **Xong khi:** 2 API dashboard đúng số liệu, có cache

### Buổi 48 — Thứ Sáu 12/02/2027 — Đối soát TK TTTN (tự làm) (≈3h)

- [30′] Đọc lại bất biến I1, I4 ở §5.6.
- [90′] **Tự viết** `SuspenseReconciliationService`: số dư TK TTTN từng kênh (`getBalance`) ↔ Σ điện đang ở TK TTTN; `GET /api/dashboard/suspense-reconciliation`, **không cache**; T24 lỗi thì trả "không lấy được số dư" thay vì báo lệch. Dùng lại `InvariantChecker` từ T25.
- [60′] Test: cố ý làm lệch số dư TK TTTN trong test → API báo lệch đúng số chênh; sau T25 → khớp cả 4 kênh.
- **Xong khi:** API đối soát báo đúng khớp / lệch

### Buổi 49 — Thứ Hai 15/02/2027 — Angular: Dashboard (≈3h)

- [60′] Thẻ thống kê `nz-statistic`: tổng số điện, tổng tiền, tỷ lệ theo nhóm (có *Điện về chờ sửa*, *Đang treo*, *Ở TK trung gian*); chọn ngày.
- [75′] Biểu đồ số điện theo giờ, tách 4 kênh (chọn một thư viện biểu đồ cho Angular).
- [45′] Thẻ đối soát TK TTTN theo kênh: xanh khi khớp, đỏ kèm số chênh khi lệch.
- **Xong khi:** Dashboard hiển thị đúng với dữ liệu đã bắn · Thẻ đối soát đổi màu khi lệch

### Buổi 50 — Thứ Ba 16/02/2027 — Báo cáo Excel streaming (tự làm) (≈3h)

- [30′] Đọc §6.6: vì sao trong `StreamingResponseBody` không còn transaction.
- [120′] **Tự viết** báo cáo `payments`: `TransactionTemplate` read-only + `JdbcTemplate` với `setFetchSize(1000)` và `RowCallbackHandler`; FastExcel ghi từng dòng, flush mỗi 5.000 dòng; header `Content-Disposition`.
- [30′] Xuất thử 1.000 dòng, mở file kiểm tra.
- **Xong khi:** Xuất được báo cáo payments ra .xlsx

### Buổi 51 — Thứ Tư 17/02/2027 — Ba báo cáo còn lại và T18 · T18 (≈3h)

- [90′] `suspense-outstanding` (điện đang ở TK TTTN, số ngày, dòng tổng theo kênh), `suspense-movements` (bút toán vào TK TTTN / cắt treo trong kỳ) và `posting-journal` — AI viết theo khung đã có, bạn review; tự kiểm tra dòng tổng của `suspense-outstanding` khớp thẻ đối soát.
- [30′] Sinh 100.000 điện bằng `generate_series`.
- [60′] T18: chạy với `-Xmx256m`, xuất 100.000 dòng không `OutOfMemoryError`; đo thời gian. Nếu dư giờ: thử đọc toàn bộ vào `List` để thấy OOM, rồi khôi phục.
- **Xong khi:** T18 xanh · Dòng tổng báo cáo TK TTTN khớp thẻ đối soát

### Buổi 52 — Thứ Năm 18/02/2027 — Angular: Báo cáo, rà giao diện, hoàn thiện Sprint 6 (≈3h)

- [60′] Màn hình Báo cáo: bộ lọc, tải file (`responseType: 'blob'`, lấy tên file từ `Content-Disposition`).
- [60′] Rà toàn bộ giao diện theo từng role, sửa lỗi hiển thị; nhờ AI review frontend, bạn phân loại góp ý đúng/sai.
- [30′] ADR 0007 báo cáo streaming.
- [30′] Thêm dashboard + đối soát + xuất Excel vào kịch bản demo và README. Gắn tag `sprint-6`.
- **Xong khi:** Tải được 4 báo cáo từ UI · Đạt DoD Sprint 6

## Sprint 5 — Kafka & Redis (sau Tết)

Buổi 53–62 · 19/02/2027 – 04/03/2027 · Tham chiếu: Master plan §3.2, §6.7, §6.8, §9.4

**Definition of Done:** T16–T17, T41–T42 xanh; T2–T3 xanh khi `clearing.ingest.mode=kafka`.

### Buổi 53 — Thứ Sáu 19/02/2027 — Kafka cơ bản và hạ tầng (≈3h)

- [60′] Đọc Kafka cơ bản: topic, partition, key, consumer group, offset, ack.
- [60′] docker compose profile `full` (Kafka KRaft, Kafka UI, Redis) — AI viết, bạn review; tạo topic `clearing.incoming.raw` (3 partition) và DLT.
- [60′] Chạy lại toàn bộ test với profile `full` (chưa bật kafka) để chắc hạ tầng mới không làm vỡ gì.
- **Xong khi:** Kafka và Redis chạy bằng profile full

### Buổi 54 — Thứ Hai 22/02/2027 — Producer (≈3h)

- [90′] `KafkaMessageIngestGateway` (`@ConditionalOnProperty("clearing.ingest.mode")`), envelope JSON, key `channel:sourceRef`, correlationId trong header.
- [60′] Simulator bắn qua Kafka; xem message trên Kafka UI.
- [30′] Tự giải thích: vì sao key là `channel:sourceRef`.
- **Xong khi:** Điện bắn từ Simulator xuất hiện trên topic

### Buổi 55 — Thứ Ba 23/02/2027 — Consumer với manual ack (tự làm) (≈3h)

- [120′] **Tự viết** consumer `AckMode.MANUAL_IMMEDIATE`, concurrency 3: gọi `IngestService.receive`, ack ngay sau khi TX1 commit; gặp trùng thì coi như đã xử lý và ack.
- [60′] Thử dừng app sau commit nhưng trước ack → Kafka gửi lại → không sinh bản ghi trùng.
- **Xong khi:** Luồng Kafka → STP chạy đến POSTED_SUCCESS (và tới HOLDING / REPAIR với điện lỗi)

### Buổi 56 — Thứ Tư 24/02/2027 — Dead Letter Topic và phân loại lỗi consumer · T16 (≈3h)

- [45′] Hai lớp gốc `RetryableException` / `NonRetryableException` trong `common`; `MessageParseException` kế thừa `NonRetryableException` (§6.7).
- [75′] `DefaultErrorHandler` + `DeadLetterPublishingRecoverer` + `FixedBackOff(1s, 2)`; khai báo non-retryable theo lớp gốc.
- [60′] Test T16 với Testcontainers Kafka: bản tin hỏng vào DLT, consumer vẫn chạy tiếp; xem DLT trên Kafka UI.
- **Xong khi:** T16 xanh

### Buổi 57 — Thứ Năm 25/02/2027 — Test luồng Kafka và consumer lag · T17 (≈3h)

- [75′] T17 (gửi trùng qua Kafka cùng key); chạy lại T2–T3 với `mode=kafka`.
- [30′] Truyền correlationId từ Kafka header sang consumer và luồng `@Async`.
- [45′] Monitoring thêm Kafka consumer lag vào thẻ sức khỏe.
- [30′] ADR 0006: vì sao ack ngay sau khi TX1 commit.
- **Xong khi:** T17 xanh; T2–T3 xanh với mode=kafka · Thấy consumer lag trên Monitoring

### Buổi 58 — Thứ Sáu 26/02/2027 — Redis: chặn trùng sớm và cache (≈3h)

- [30′] Đọc Redis cơ bản: `SET NX PX`, TTL.
- [75′] Key `idem:{channel}:{sourceRef}`: kiểm tra trước khi insert; ghi key sau khi TX1 commit (TTL 24h); DB `UNIQUE` vẫn là chốt chặn cuối (P4).
- [45′] Test "âm tính": ghi key trước commit rồi cho TX lỗi → điện hợp lệ gửi lại bị chặn nhầm; ghi kết luận.
- [30′] Đổi cache dashboard sang `RedisCacheManager` TTL 30 giây (chỉ đổi cấu hình); thẻ đối soát TK TTTN vẫn **không** cache.
- **Xong khi:** Chặn trùng sớm chạy; hiểu vì sao ghi key sau commit · Dashboard dùng cache Redis

### Buổi 59 — Thứ Hai 01/03/2027 — Redis: khóa mềm hồ sơ và ShedLock (≈3h)

- [90′] `lock:case:{caseId}`: `SET NX PX 300000` khi mở hồ sơ để sửa hoặc duyệt (cả 3 menu), value = username; nhả bằng Lua compare-and-delete; gửi duyệt / duyệt kiểm tra người gọi đang giữ khóa; UI hiện "Đang được xử lý bởi maker01"; test hai Maker mở cùng một hồ sơ.
- [60′] ShedLock (provider Redis) cho `RetryJob`, `RecoveryJob`, bật bằng `clearing.scheduler.lock.enabled`; profile `core` vẫn chạy không cần Redis.
- [30′] Thử dừng Redis: app có còn nhận điện, còn xử lý hồ sơ không? Chốt cách xử lý khi Redis lỗi (fail-open, L3) và ghi lại.
- **Xong khi:** Người thứ hai thấy thông báo khóa · ShedLock bật / tắt được bằng cấu hình

### Buổi 60 — Thứ Ba 02/03/2027 — Duyệt theo lô (tự làm) (≈3h)

- [30′] Đọc §6.8; vẽ luồng nhận lô → publish sau commit → consumer gọi `CaseApprovalService.approve` → ghi kết quả dòng → ack.
- [120′] **Tự viết** `V6__approval_batches.sql`; `POST /api/holding/cases/approve-batch` và `/api/suspense/cases/approve-batch` (kiểm hình thức, trả `202`); publish mỗi dòng một message (key `paymentId`) bằng `@TransactionalEventListener(AFTER_COMMIT)`; `ApprovalBatchConsumer` với 3 nhánh (dòng không còn `QUEUED`; hồ sơ đã được chính Checker của lô duyệt; bình thường).
- [30′] `GET /api/approval-batches/{id}` (tiến độ, kết quả từng dòng đọc từ hồ sơ).
- **Xong khi:** Duyệt lô 5 hồ sơ Cắt treo qua Postman, lô báo `done = true`

### Buổi 61 — Thứ Tư 03/03/2027 — Duyệt theo lô: phục hồi, giao diện, test · T41, T42 (≈3h)

- [45′] `RecoveryJob` phát lại dòng `QUEUED` quá 1 phút, tối đa 3 lần; quá thì `SKIPPED` với `DISPATCH_FAILED` (B4).
- [75′] T41 (lô 20 hồ sơ có version cũ, tự duyệt, TK bị khóa; lặp lại với lô Treo) và T42 (message trùng, bỏ qua publish, sập sau TX1).
- [60′] UI: tab *Chờ duyệt* của Treo và Cắt treo có chọn nhiều + **Duyệt đã chọn**; `nz-modal` tiến độ hỏi lại mỗi 2 giây.
- **Xong khi:** T41, T42 xanh · Duyệt lô được từ UI

### Buổi 62 — Thứ Năm 04/03/2027 — Chạy lại toàn bộ với Kafka, hoàn thiện Sprint 5 (≈3h)

- [90′] Chạy lại toàn bộ **T1–T27, T41–T44** với profile `full` và `mode=kafka`; sửa lỗi.
- [30′] Thêm phần Kafka vào kịch bản demo (bắn lô qua Kafka, bản tin hỏng vào DLT, điện lỗi vẫn vào Điện về / Treo, duyệt lô).
- [30′] README và `docs/architecture.md` phần Kafka / Redis (RT2, RT14, L3, sơ đồ triển khai profile `full`), đánh dấu ADR 0006, 0007 đã viết.
- [30′] Tập lại demo bản đầy đủ trong 10 phút; gắn tag `v1.0`.
- **Xong khi:** Đạt DoD Sprint 5 · Repo có tag v1.0

---

## Chen giữa — Quản trị tham số (migration V7)

Chèn sau buổi 62, trước khi tách microservice: tham số thuộc `clearing-core` (không tách ở giai đoạn 2), làm trước thì không phải nghĩ tới chuyện đồng bộ tham số giữa các service. Nhánh `main`. Tham chiếu: master plan §6.9, §5.2, §7.3, §8, §10.1.

**Definition of Done:** T46–T48 xanh; đổi số TK Nostro và thêm một dòng black list qua UI mà không khởi động lại app; toàn bộ test cũ vẫn xanh.

### Buổi P1 — Schema V7 và tầng đọc có cache (≈3h)

- [60′] Migration `V7__system_parameters.sql`: `posting_accounts`, `name_convert_rules`, `blacklist_entries`, `validation_parameters`, `parameter_changes`; seed giữ nguyên giá trị đang chạy (12 TK nội bộ từ `application.yml`, 3 tham số từ `FormatRule` / `AccountTypeRule`).
- [60′] Entity + repository; `ParameterSnapshots` (nơi **duy nhất** có `@Cacheable`, tách khỏi bên dùng để không rơi vào bẫy gọi nội bộ không qua proxy); `PostingAccountDirectory`, `ValidationParameterCatalog`, `BlacklistCatalog`.
- [30′] `PostingAccountValidator`: fail-fast lúc khởi động thay cho `T24ClientProperties` (G5).
- [30′] `@DataJpaTest` cho `uq_posting_account_active`, `uq_blacklist_active` và dữ liệu seed.
- **Xong khi:** Test schema xanh, chưa đổi hành vi gì

### Buổi P2 — Nối tham số vào luồng chạy (≈3h)

- [60′] `PostingCommandFactory`, `PaymentHistoryService`, `SuspenseReconciliationService`, `GET /api/casework/posting-accounts` đọc `PostingAccountDirectory`; bỏ 3 map TK khỏi `T24ClientProperties` và `application.yml`.
- [45′] `FormatRule`, `AccountTypeRule` đọc `ValidationParameterCatalog`; `PaymentContext` thêm `channel` và `senderBankCode`.
- [45′] Tách chuẩn hóa cơ bản sang `common.TextNormalizer`; `stp.NameNormalizer` thành bean áp bảng convert tên.
- [30′] Sửa test cũ theo chữ ký mới (các rule nhận tham số qua constructor).
- **Xong khi:** Toàn bộ test cũ xanh, hành vi không đổi so với trước V7

### Buổi P3 — Black list và Maker–Checker cho tham số · T46–T48 (≈3h)

- [45′] `BlacklistRule` (order 6) + `ReasonCode.BLACKLISTED` (`needsReview() = false` → vào hàng chờ **Treo**).
- [90′] `ParameterChangeService`: đề xuất (thân lưu JSON ở `new_value`), duyệt / trả về, M3 + `version`, các guard G5–G7; xóa cache **sau khi** transaction duyệt commit (G8). `ParameterController` (`/api/parameters/**`).
- [45′] T46 (đề xuất → duyệt → tham số đổi), T47 (tự duyệt → 403), T48 (duyệt black list → điện kế tiếp vào Treo ngay).
- **Xong khi:** T46–T48 xanh · `./mvnw test` toàn bộ xanh

### Buổi P4 — Giao diện Quản trị tham số (Angular) (≈3h)

- [120′] 4 màn hình (TK hạch toán, Convert tên, Black list, Tham số kiểm tra điện) + hàng chờ duyệt; so sánh `old_value` ↔ `new_value` khi duyệt.
- [60′] Route guard theo ma trận §8 (ADMIN đề xuất, CHECKER duyệt), thử trên trình duyệt.
- **Xong khi:** Đổi được một tham số trọn vòng trên UI

### Buổi P5 — ADR và tài liệu (≈3h)

- [60′] **Tự viết** ADR: vì sao tham số hóa quy tắc nghiệp vụ, và cách xử lý tham số đổi giữa lúc một hồ sơ đang chờ duyệt.
- [60′] README mục Quản trị tham số; thêm bước vào kịch bản demo.
- [60′] Rà lại master plan §5.2, §6.9, §7, §8, §10.1 cho khớp code.
- **Xong khi:** Tài liệu khớp code · ADR đã viết

---

# Giai đoạn 2 — Chuyển sang microservice

Nhánh `microservices` tách từ **commit mới nhất của `main` sau khối Quản trị tham số** (không còn là tag `v1.0`, vì tham số thuộc `clearing-core` và phải có mặt trước khi tách); tách dần (Strangler Fig), không viết lại. Kiến trúc đích: `docs/architecture.md` §12. Cuối mỗi sprint: toàn bộ test + system test hộp đen xanh (nhất là T13, T24, T25), viết ADR, cập nhật `architecture.md`, gắn tag `gd2-sprint-N`.

## Sprint 7 — Chuẩn bị tách

Buổi 63–68 · 08/03/2027 – 15/03/2027 · Tham chiếu: architecture.md §1.4, §12 · nhánh `microservices` từ tag `v1.0`

**Definition of Done:** Multi-module chạy như cũ; trace một điện trên Jaeger; contract T24 xanh (T28); bộ system test hộp đen chạy trên docker compose (T29).

### Buổi 63 — Thứ Hai 08/03/2027 — Khởi động giai đoạn 2, kiến trúc đích (≈3h)

- [45′] Tạo nhánh `microservices` từ tag `v1.0` (giữ nguyên `v1.0` làm bản cho CV). Đọc lại `architecture.md` §1.4 và §12 (kiến trúc đích).
- [45′] Vẽ lại kiến trúc đích ra giấy: 5 app, ai sở hữu DB nào, gọi nhau đồng bộ hay qua Kafka. Đối chiếu với §12.
- [60′] **Tự viết** ADR 0009: tách dần theo Strangler Fig, giữ `clearing-core` (payment, stp, casework, repair, holding, suspense, monitoring) không tách, thứ tự tách T24 → gateway → ingest → reporting.
- [30′] Chạy toàn bộ test trên `v1.0`, ghi số liệu nền vào `docs/baseline.md`: thời gian xử lý lô 1.000 điện, độ trễ trung bình một điện.
- **Xong khi:** Có ADR 0009 · Có số liệu nền để so sánh sau mỗi lần tách

### Buổi 64 — Thứ Ba 09/03/2027 — Maven multi-module (≈3h)

- [30′] Đọc về Maven multi-module (parent POM, `dependencyManagement`, thứ tự build).
- [90′] Tách thành `common` (ProblemDetail, correlation id, masking, kiểu tiền), `mockt24` (module riêng nhưng vẫn chạy chung app) và `clearing-app`. Chọn bản Spring Cloud khớp với Spring Boot đã chốt (ADR 0000).
- [60′] Chạy lại toàn bộ test và ArchUnit sau khi tách module; sửa import vòng nếu có.
- **Xong khi:** mvn test xanh, hành vi không đổi

### Buổi 65 — Thứ Tư 10/03/2027 — Tracing phân tán (≈3h)

- [30′] Đọc Micrometer Tracing + OpenTelemetry: trace, span, propagation.
- [90′] Bật tracing (exporter OTLP) + Jaeger trong docker compose profile `ms`; trace đi qua HTTP sang Mock T24, luồng `@Async`, Kafka. Đưa `correlationId` vào baggage để log và trace khớp nhau.
- [60′] Bắn 1 điện sai tên, xem trên Jaeger đủ chuỗi: ingest → STP → T24 (lỗi) → vào hàng chờ Treo.
- **Xong khi:** Thấy trọn trace của một điện trên Jaeger

### Buổi 66 — Thứ Năm 11/03/2027 — Contract test cho API T24 (tự làm) · T28 (≈3h)

- [30′] Đọc Spring Cloud Contract: contract, verifier phía provider, stub phía consumer.
- [105′] **Tự viết** contract cho 4 API của T24 (tra cứu TK, số dư, hạch toán, inquiry) gồm cả 404, 422 phía TK Có / TK Nợ, 409, 503. Verifier chạy trên module `mockt24`.
- [45′] Test của `HttpCoreBankingClient` chuyển sang dùng stub sinh từ contract thay cho Mock T24 thật.
- **Xong khi:** T28 xanh ở cả phía provider và consumer

### Buổi 67 — Thứ Sáu 12/03/2027 — System test hộp đen (1) (≈3h)

- [45′] Lý do cần: sau khi tách, test `@SpringBootTest` trong một JVM không còn phủ được toàn hệ thống. Thiết kế module `system-tests`: chỉ gọi REST API qua HTTP và đọc kết quả qua API, không import code ứng dụng.
- [75′] Hạ tầng: Testcontainers `ComposeContainer` dựng toàn bộ docker compose; helper đăng nhập, bắn điện, chờ trạng thái bằng Awaitility.
- [60′] Viết bản hộp đen của T1 (điện hợp lệ), T2 (gửi trùng), T19 (Treo → TK TTTN).
- **Xong khi:** 3 system test đầu tiên xanh trên docker compose

### Buổi 68 — Thứ Hai 15/03/2027 — System test hộp đen (2), hoàn thiện Sprint 7 · T29 (≈3h)

- [90′] Bản hộp đen của T11 (Báo có), T13 (`POSTED_THEN_TIMEOUT`), T24 (timeout lúc duyệt Treo và Báo có), T25 (bất biến đối soát), T44 (chuyển xử lý lại).
- [45′] Đưa `system-tests` vào một lệnh chạy riêng (`mvn -pl system-tests verify`); ghi thời gian chạy.
- [45′] Cập nhật `architecture.md` (§7 thêm profile `ms`, Jaeger). Gắn tag `gd2-sprint-7`.
- **Xong khi:** T29: 7 system test hộp đen xanh · Đạt DoD Sprint 7

## Sprint 8 — Tách t24-service

Buổi 69–75 · 16/03/2027 – 24/03/2027 · Tham chiếu: architecture.md §12 · ADR 0010

**Definition of Done:** Mock T24 chạy thành `t24-service` riêng với DB riêng; T13, T24 xanh qua mạng thật có Toxiproxy (T30, T31); system test xanh với 2 process.

### Buổi 69 — Thứ Ba 16/03/2027 — Dựng t24-service (≈3h)

- [30′] Đọc lại P1, ADR 0001: vì sao ranh giới này tách được ngay.
- [90′] Tạo app Spring Boot `t24-service` (:8090) từ module `mockt24`; database riêng `t24db` (container PostgreSQL thứ hai hoặc database riêng); chuyển Flyway V3 + seed sang app mới.
- [60′] Chạy contract verifier (T28) trên `t24-service` độc lập.
- **Xong khi:** t24-service tự khởi động, contract verifier xanh

### Buổi 70 — Thứ Tư 17/03/2027 — Cắt kết nối và chuyển dữ liệu (tự làm) (≈3h)

- [60′] `clearing-app` bỏ phụ thuộc module `mockt24`, đổi `clearing.t24.base-url` sang `http://localhost:8090`; bỏ schema `t24` khỏi Flyway của clearing.
- [75′] **Tự viết** script chuyển dữ liệu dev: dump schema `t24` cũ sang `t24db`, rồi đối soát số dư từng TK trước và sau.
- [45′] Chạy system test với 2 process; sửa lỗi.
- **Xong khi:** System test xanh với 2 process · Số dư trước / sau chuyển khớp

### Buổi 71 — Thứ Năm 18/03/2027 — Đóng gói và bảo mật giữa service (≈3h)

- [75′] Dockerfile multi-stage (layered jar) cho `clearing-app` và `t24-service`; profile `ms` chạy cả hai cùng hạ tầng.
- [60′] Giữ `X-Internal-Key` nhưng lấy từ biến môi trường của từng service; tìm hiểu phương án OAuth2 client credentials và ghi lý do chưa dùng.
- [45′] `clearing-app` khởi động được khi `t24-service` chưa lên (không gọi T24 lúc khởi động; circuit breaker lo phần còn lại).
- **Xong khi:** docker compose --profile ms up chạy được cả hệ thống

### Buổi 72 — Thứ Sáu 19/03/2027 — Lỗi mạng thật với Toxiproxy (tự làm) · T30, T31 (≈3h)

- [30′] Đọc Toxiproxy: latency, timeout, reset_peer, bandwidth.
- [105′] **Tự viết** test với Testcontainers Toxiproxy giữa `clearing-app` và `t24-service`: thêm độ trễ 8 giây sau khi T24 đã commit → `POSTING_UNKNOWN` → inquiry → đúng 1 bút toán (T30). So sánh với chế độ giả lập `POSTED_THEN_TIMEOUT` cũ.
- [45′] T31: cắt kết nối hoàn toàn → circuit breaker mở; nối lại → `RetryJob` tự hoàn tất.
- **Xong khi:** T30, T31 xanh

### Buổi 73 — Thứ Hai 22/03/2027 — Health và monitoring nhiều service (≈3h)

- [60′] Readiness / liveness cho cả hai app; health của `clearing-app` hiển thị trạng thái `t24-service` (không làm app "down" khi T24 down).
- [60′] Màn hình Monitoring: chế độ giả lập giờ gọi sang `t24-service`; kiểm tra lại toàn bộ nút điều khiển.
- [60′] So sánh độ trễ và thời gian lô 1.000 điện với `docs/baseline.md`; ghi nhận xét.
- **Xong khi:** Monitoring hoạt động với t24-service · Có số liệu so sánh

### Buổi 74 — Thứ Ba 23/03/2027 — Chạy lại toàn bộ test (≈3h)

- [120′] Test tích hợp của `clearing-app` dùng stub từ contract; system test chạy 2 process; T1–T27, T41–T44 bản trong JVM vẫn xanh ở `t24-service` và `clearing-app`. Sửa lỗi.
- [60′] Rà P1–P8 sau khi tách: có chỗ nào còn "đi tắt" vào dữ liệu T24 không?
- **Xong khi:** Toàn bộ test xanh

### Buổi 75 — Thứ Tư 24/03/2027 — Hoàn thiện Sprint 8 (≈3h)

- [60′] **Tự viết** ADR 0010: tách t24-service, DB riêng, giữ key tĩnh.
- [60′] Cập nhật `architecture.md`: sơ đồ container, triển khai, bảng dữ liệu (§3, §5, §7).
- [60′] Tự kiểm tra: giải thích vì sao tách T24 không làm sai tiền (idempotency theo ref, inquiry). Gắn tag `gd2-sprint-8`.
- **Xong khi:** Đạt DoD Sprint 8

## Sprint 9 — API Gateway

Buổi 76–80 · 25/03/2027 – 31/03/2027 · Tham chiếu: architecture.md §12 · ADR 0011

**Definition of Done:** Angular chỉ gọi qua gateway; JWT RS256 kiểm ở gateway và ở service (T32); rate limit Simulator (T33).

### Buổi 76 — Thứ Năm 25/03/2027 — Spring Cloud Gateway (≈3h)

- [30′] Đọc Spring Cloud Gateway: route, predicate, filter.
- [90′] App `gateway` (:8000): route `/api/**` sang `clearing-app`; dời CORS lên gateway; Angular đổi base URL sang gateway.
- [60′] Truyền `X-Correlation-Id` và trace qua gateway; timeout cho từng route.
- **Xong khi:** Angular chạy hoàn toàn qua gateway

### Buổi 77 — Thứ Sáu 26/03/2027 — JWT RS256 và JWKS (tự làm) (≈3h)

- [30′] Đọc vì sao HS256 dùng chung secret không hợp với nhiều service; RS256 + JWKS hoạt động thế nào.
- [105′] **Tự viết**: `clearing-app` ký token RS256 và mở `/.well-known/jwks.json`; gateway xác thực token bằng JWKS; `clearing-app` vẫn giữ `@PreAuthorize` (kiểm hai lớp).
- [45′] Xoay khóa: thêm khóa mới vào JWKS, token cũ vẫn hợp lệ đến khi hết hạn.
- **Xong khi:** Gateway từ chối token sai chữ ký, hết hạn

### Buổi 78 — Thứ Hai 29/03/2027 — Rate limit và retry ở rìa · T33 (≈3h)

- [75′] Rate limit bằng Redis (`RequestRateLimiter`) cho `/api/simulator/**`; trả 429 dạng ProblemDetail.
- [60′] Retry ở gateway **chỉ** cho GET; giải thích vì sao không retry POST duyệt cắt treo.
- [45′] Test T33: bắn quá ngưỡng → 429.
- **Xong khi:** T33 xanh

### Buổi 79 — Thứ Ba 30/03/2027 — Test qua gateway · T32 (≈3h)

- [90′] T32: không token / sai chữ ký / hết hạn → 401 ngay tại gateway; đúng token nhưng sai vai trò → 403 từ service.
- [90′] Chuyển system test sang đi qua gateway; chạy lại toàn bộ.
- **Xong khi:** T32 xanh · System test xanh qua gateway

### Buổi 80 — Thứ Tư 31/03/2027 — Hoàn thiện Sprint 9 (≈3h)

- [60′] **Tự viết** ADR 0011: gateway, RS256 + JWKS, kiểm quyền hai lớp.
- [60′] Cập nhật `architecture.md` §8.5 (bảo mật) và sơ đồ container.
- [60′] Tự kiểm tra: nếu gateway sập thì sao; vì sao service vẫn phải kiểm quyền. Gắn tag `gd2-sprint-9`.
- **Xong khi:** Đạt DoD Sprint 9

## Sprint 10 — Tách ingest-service + Outbox

Buổi 81–90 · 01/04/2027 – 14/04/2027 · Tham chiếu: architecture.md §12 · ADR 0012

**Definition of Done:** `ingest-service` nhận và chống trùng điện, gửi sang `clearing-core` qua Kafka bằng Transactional Outbox; không mất, không trùng điện khi sập giữa chừng (T34, T35); T1–T27, T41–T44 bản hộp đen xanh.

### Buổi 81 — Thứ Năm 01/04/2027 — Thiết kế ranh giới ingest (≈3h)

- [60′] Chốt ranh giới: `ingest-service` sở hữu bản tin gốc, parse, chống trùng lần đầu, phát sự kiện `PaymentReceived` đã chuẩn hóa. `clearing-core` sở hữu điện từ lúc nhận sự kiện.
- [60′] Thiết kế sự kiện: topic `clearing.payments.received`, key `channel:sourceRef`, có `eventId`, `eventVersion`; JSON schema.
- [60′] Vẽ luồng thành công và các điểm sập (sau commit trước publish, sau publish trước ack); nháp ADR 0012.
- **Xong khi:** Có sơ đồ luồng và schema sự kiện

### Buổi 82 — Thứ Sáu 02/04/2027 — Dựng ingest-service (≈3h)

- [90′] Chuyển parser 4 kênh, `ParserRegistry`, formatter, Simulator sang `ingest-service` (:8070); DB riêng `ingestdb` với `received_messages` (`UNIQUE (channel, source_ref)`).
- [60′] Gateway route `/api/simulator/**` sang `ingest-service`.
- [30′] Test parser chạy lại ở service mới.
- **Xong khi:** ingest-service nhận và lưu được bản tin

### Buổi 83 — Thứ Hai 05/04/2027 — Transactional Outbox (tự làm) (≈3h)

- [30′] Đọc mẫu Transactional Outbox, at-least-once.
- [120′] **Tự viết**: trong cùng một TX ghi `received_messages` + `outbox`; `OutboxRelay` (scheduler, `SKIP LOCKED`) publish lên Kafka rồi đánh dấu `published_at`; backoff khi Kafka lỗi.
- [30′] So sánh với Debezium (CDC); ghi lý do chọn polling.
- **Xong khi:** Bản tin được publish đúng 1 lần trong điều kiện bình thường

### Buổi 84 — Thứ Ba 06/04/2027 — Consumer ở clearing-core (tự làm) (≈3h)

- [120′] **Tự viết** consumer `clearing.payments.received`: tạo `incoming_payments`, trùng `(channel, source_ref)` thì coi như đã xử lý; ack sau commit; STP chạy như cũ. Gỡ `IngestService` cũ khỏi core.
- [60′] Chạy lại T1, T2 bản hộp đen.
- **Xong khi:** Luồng Simulator → ingest → Kafka → core → POSTED_SUCCESS chạy được

### Buổi 85 — Thứ Tư 07/04/2027 — Thứ tự, poison message, phiên bản sự kiện (≈3h)

- [60′] Partition theo key; concurrency consumer; giải thích vì sao thứ tự giữa các điện khác nhau không quan trọng.
- [60′] Sự kiện hỏng → DLT ở phía core; thêm cảnh báo trên Monitoring.
- [60′] Đổi schema sự kiện (thêm trường) mà consumer cũ vẫn chạy (tương thích ngược).
- **Xong khi:** Poison message không chặn consumer

### Buổi 86 — Thứ Năm 08/04/2027 — Test "âm tính" Outbox · T34, T35 (≈3h)

- [75′] T34: dừng `ingest-service` ngay sau commit, trước khi relay publish → bật lại thì điện vẫn đến core.
- [75′] T35: relay publish 2 lần cùng sự kiện → core chỉ 1 bản ghi, 1 bút toán.
- [30′] Thử tạm bỏ outbox (publish thẳng sau commit) và cho sập giữa chừng để thấy mất điện; ghi kết luận rồi khôi phục.
- **Xong khi:** T34, T35 xanh

### Buổi 87 — Thứ Sáu 09/04/2027 — Độ trễ và quan sát (≈3h)

- [60′] Đo độ trễ từ lúc bắn điện đến `POSTED_SUCCESS` và thời gian lô 1.000 điện; so với baseline.
- [60′] Monitoring thêm: outbox chưa publish (backlog), consumer lag của core.
- [60′] Xem trace một điện đi qua Kafka trên Jaeger; sửa chỗ đứt trace.
- **Xong khi:** Có số liệu độ trễ sau khi tách · Thấy backlog outbox trên Monitoring

### Buổi 88 — Thứ Hai 12/04/2027 — Giao diện với nhất quán trễ (≈3h)

- [90′] Sau khi bắn điện, danh sách điện ở core có thể chưa có ngay: hiển thị "đã nhận, đang chuyển" dựa trên `ingest-service`; tự làm mới.
- [90′] Drawer chi tiết điện: thêm mốc "nhận ở ingest" và "vào core" trên timeline.
- **Xong khi:** Người dùng không thấy điện "biến mất" sau khi bắn

### Buổi 89 — Thứ Ba 13/04/2027 — Chạy lại toàn bộ test (≈3h)

- [150′] T1–T27, T41–T44 trong JVM của từng service + toàn bộ system test hộp đen trên 4 app (gateway, ingest, core, t24). Sửa lỗi.
- [30′] Rà P1–P8 và các bất biến I1–I4 sau khi có Kafka ở giữa.
- **Xong khi:** Toàn bộ test xanh

### Buổi 90 — Thứ Tư 14/04/2027 — Hoàn thiện Sprint 10 (≈3h)

- [60′] **Tự viết** ADR 0012: ingest-service, Outbox polling, consumer idempotent.
- [60′] Cập nhật `architecture.md` (§6 luồng nhận điện mới, §8.3 chống trùng theo lớp).
- [60′] Tự kiểm tra: kể lại 3 điểm sập và vì sao không mất / không trùng điện. Gắn tag `gd2-sprint-10`.
- **Xong khi:** Đạt DoD Sprint 10

## Sprint 11 — Tách reporting-service (CQRS)

Buổi 91–98 · 15/04/2027 – 27/04/2027 · Tham chiếu: architecture.md §12 · ADR 0013

**Definition of Done:** Dashboard, báo cáo và đối soát chạy trên `reporting-service` từ mô hình đọc riêng; read model idempotent, dựng lại được, đối soát đúng khi có độ trễ (T36–T38); T18 xanh trên service mới.

### Buổi 91 — Thứ Năm 15/04/2027 — Thiết kế phía đọc (≈3h)

- [60′] Sự kiện miền `PaymentStatusChanged` (từ `payment_events`): trường nào, ai dùng.
- [60′] Mô hình đọc: `payment_view`, `daily_stats`, `suspense_view`; vì sao không đọc thẳng DB của core.
- [60′] Nháp ADR 0013; vẽ luồng sự kiện core → Kafka → reporting.
- **Xong khi:** Có thiết kế mô hình đọc

### Buổi 92 — Thứ Hai 19/04/2027 — Outbox ở clearing-core (tự làm) (≈3h)

- [120′] **Tự viết**: dùng chính `payment_events` làm outbox (thêm `published_at`), vì state machine đã ghi đúng 1 event trong cùng TX (P3). Relay publish `clearing.payments.events`.
- [60′] Test: mỗi lần đổi trạng thái → đúng 1 sự kiện trên topic.
- **Xong khi:** Sự kiện trạng thái được publish đầy đủ

### Buổi 93 — Thứ Ba 20/04/2027 — reporting-service và read model (tự làm) · T36 (≈3h)

- [120′] **Tự viết** app `reporting-service` (:8060, DB `reportdb`): consumer cập nhật read model idempotent theo `eventId`, bỏ qua sự kiện cũ hơn dựa trên số thứ tự của điện.
- [60′] T36: gửi trùng và gửi sai thứ tự → read model vẫn đúng.
- **Xong khi:** T36 xanh

### Buổi 94 — Thứ Tư 21/04/2027 — Chuyển Dashboard (≈3h)

- [90′] API dashboard sang `reporting-service`; gateway route `/api/dashboard/**`; cache Redis.
- [60′] Hiển thị "dữ liệu tính đến hh:mm:ss" theo sự kiện mới nhất đã xử lý.
- [30′] So sánh số liệu dashboard cũ (đọc core) và mới.
- **Xong khi:** Dashboard chạy trên reporting-service

### Buổi 95 — Thứ Năm 22/04/2027 — Chuyển báo cáo Excel · T18 (≈3h)

- [120′] 4 báo cáo streaming đọc từ read model; giữ kỹ thuật `fetchSize` + `RowCallbackHandler`.
- [60′] T18 chạy lại trên `reporting-service`.
- **Xong khi:** T18 xanh trên reporting-service

### Buổi 96 — Thứ Sáu 23/04/2027 — Đối soát khi có độ trễ (tự làm) · T38 (≈3h)

- [30′] Vấn đề: số dư TK TTTN trên T24 là "bây giờ", read model có thể chậm vài giây.
- [120′] **Tự viết**: chỉ kết luận "lệch" khi consumer lag bằng 0 tại thời điểm so; nếu chưa thì hiển thị "đang đồng bộ". Test T38 (đối soát phân tán) với lô điện có lỗi.
- [30′] Ghi các trường hợp "lệch giả" đã gặp và cách xử lý.
- **Xong khi:** T38 xanh

### Buổi 97 — Thứ Hai 26/04/2027 — Dựng lại read model · T37 (≈3h)

- [90′] Xóa sạch `reportdb`, đọc lại topic từ đầu (hoặc phát lại từ `payment_events`) → read model khớp core (T37).
- [60′] Đo thời gian dựng lại với 100.000 điện.
- [30′] Ghi quy trình dựng lại vào README.
- **Xong khi:** T37 xanh

### Buổi 98 — Thứ Ba 27/04/2027 — Hoàn thiện Sprint 11 (≈3h)

- [60′] Chạy toàn bộ test trên 5 app; sửa lỗi.
- [60′] **Tự viết** ADR 0013 (CQRS, payment_events làm outbox); cập nhật `architecture.md`.
- [60′] Tự kiểm tra: nhất quán trễ ảnh hưởng gì đến người dùng và đến đối soát. Gắn tag `gd2-sprint-11`.
- **Xong khi:** Đạt DoD Sprint 11

## Kết thúc giai đoạn 2 — README, demo & v2.0

Buổi 99–101 · 28/04/2027 – 04/05/2027 · Tham chiếu: architecture.md (bản cuối)

**Definition of Done:** Hệ thống 5 app chạy bằng một lệnh; toàn bộ test (T1–T44) xanh; demo 15 phút; tag `v2.0`.

### Buổi 99 — Thứ Tư 28/04/2027 — Tài liệu bản microservice (≈3h)

- [90′] README bản microservice: cách chạy profile `ms`, sơ đồ, cổng của từng app, cách xem trace và Kafka.
- [90′] `architecture.md`: sơ đồ tổng thể mới thay cho bản monolith (giữ bản cũ ở mục lịch sử), bảng ADR 0009–0013, rủi ro còn lại.
- **Xong khi:** Người khác chạy được hệ thống từ README

### Buổi 100 — Thứ Năm 29/04/2027 — Demo và so sánh (≈3h)

- [90′] Tập demo 15 phút: bắn lô qua gateway → trace trên Jaeger → Điện về / Treo / Cắt treo → cắt mạng T24 bằng Toxiproxy → tự hồi phục → dashboard và đối soát. Quay video.
- [90′] Viết `docs/monolith-vs-microservices.md`: số liệu trước / sau, độ phức tạp tăng thêm, điều gì khó hơn hẳn.
- **Xong khi:** Có video demo · Có bài so sánh

### Buổi 101 — Thứ Ba 04/05/2027 — Phỏng vấn, CV và v2.0 (≈3h)

- [90′] Câu chuyện migration cho CV và phỏng vấn: vì sao tách theo thứ tự này, vì sao giữ `clearing-core`, một lỗi khó nhất đã gặp.
- [60′] Chạy lại toàn bộ test lần cuối; dọn repo.
- [30′] Gắn tag `v2.0`.
- **Xong khi:** Repo có tag v2.0 · CV có mục migration

## Sprint 12 — Kubernetes & vận hành (tùy chọn)

Buổi 102–108 · 05/05/2027 – 13/05/2027 · Tham chiếu: architecture.md §12 · ADR 0014

**Definition of Done:** 5 app chạy trên Kubernetes local; 2 replica `clearing-core` không chạy job trùng (T39); cập nhật cuốn chiếu giữa lô không mất điện (T40); dashboard Grafana.

### Buổi 102 — Thứ Tư 05/05/2027 — Kubernetes local (≈3h)

- [60′] Đọc khái niệm: Pod, Deployment, Service, ConfigMap, Secret, probe.
- [120′] Dựng cluster `kind`; Deployment + Service cho 5 app (hạ tầng dữ liệu có thể vẫn để ở docker compose).
- **Xong khi:** 5 app chạy trên kind

### Buổi 103 — Thứ Năm 06/05/2027 — Cấu hình và sức khỏe (≈3h)

- [90′] ConfigMap / Secret thay biến môi trường; readiness / liveness probe; giới hạn tài nguyên.
- [90′] Ingress trỏ vào gateway; Angular build tĩnh phục vụ qua Ingress.
- **Xong khi:** Truy cập được ứng dụng qua Ingress

### Buổi 104 — Thứ Sáu 07/05/2027 — Prometheus và Grafana (≈3h)

- [90′] Metrics nghiệp vụ bằng Micrometer: số điện theo trạng thái, tổng tiền đang treo, outbox backlog, consumer lag.
- [90′] Dashboard Grafana và 2–3 cảnh báo (backlog tăng, đối soát lệch).
- **Xong khi:** Có dashboard Grafana

### Buổi 105 — Thứ Hai 10/05/2027 — Hai replica và ShedLock (tự làm) · T39 (≈3h)

- [30′] Vấn đề K1: 2 replica `clearing-core` chạy `RetryJob`, `RecoveryJob`, `OutboxRelay` cùng lúc.
- [120′] **Tự viết**: ShedLock cho các job; kiểm chứng `SKIP LOCKED` vẫn chia việc đúng; T39: 2 replica, không bút toán trùng, I1 / I4 đúng.
- [30′] Ghi kết quả.
- **Xong khi:** T39 xanh

### Buổi 106 — Thứ Ba 11/05/2027 — Cập nhật cuốn chiếu · T40 (≈3h)

- [120′] T40: triển khai phiên bản mới của `clearing-core` trong lúc đang bắn lô 1.000 điện → không mất điện, không trùng, bất biến đúng.
- [60′] Graceful shutdown: consumer dừng nhận, xử lý nốt, ack; điện đang `PROCESSING` do `RecoveryJob` lo.
- **Xong khi:** T40 xanh

### Buổi 107 — Thứ Tư 12/05/2027 — Thử lỗi có chủ đích (≈3h)

- [120′] Xóa pod `t24-service` giữa lô; kill pod `clearing-core` đang xử lý; dừng Kafka 1 phút. Ghi timeline và cách hệ thống tự hồi phục.
- [60′] Sửa các lỗi phát hiện được.
- **Xong khi:** Có báo cáo thử lỗi

### Buổi 108 — Thứ Năm 13/05/2027 — Hoàn thiện Sprint 12 (≈3h)

- [60′] **Tự viết** ADR 0014 (Kubernetes, ShedLock, graceful shutdown); cập nhật `architecture.md` §7.
- [60′] Thêm phần Kubernetes vào README và demo.
- [60′] Gắn tag `v2.1`.
- **Xong khi:** Đạt DoD Sprint 12 · Repo có tag v2.1
