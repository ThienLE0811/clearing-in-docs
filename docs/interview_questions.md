# Bộ câu hỏi phỏng vấn — Clearing In

> **Đi kèm:** `master_plan_v2.md` (ký hiệu `§x.y` trỏ tới mục tương ứng trong plan)
> **Phiên bản:** 1.0 — 14/10/2026 · **Tác giả:** thien.lv

## Cách dùng

- Câu hỏi được nhóm theo chủ đề và gắn **sprint** nơi bạn sẽ "chạm tay" vào kiến thức đó. Học xong sprint nào thì ôn nhóm câu hỏi của sprint đó.
- Mức độ: `[CB]` cơ bản · `[TB]` trung bình · `[NC]` nâng cao.
- Mỗi câu có phần **Gợi ý trả lời** thu gọn. Hãy tự trả lời thành tiếng trước, rồi mới mở ra đối chiếu.
- Câu trả lời tốt nhất luôn gắn với **dự án của bạn**: "Trong Clearing In, mình xử lý chuyện này bằng…". Cột *Trong dự án* nhắc bạn chỗ để lấy ví dụ.
- Tự đánh dấu tiến độ: thay `[ ]` thành `[x]` khi đã trả lời trôi chảy không cần mở gợi ý.

## Mục lục

| Nhóm | Chủ đề | Sprint | Số câu |
|---|---|---|---|
| A | [Java core](#a-java-core) | 0 | 13 |
| B | [Spring core & Transaction](#b-spring-core--transaction) | 0–2 | 15 |
| C | [JPA / Hibernate](#c-jpa--hibernate) | 0–3 | 15 |
| D | [PostgreSQL & xử lý đồng thời](#d-postgresql--xử-lý-đồng-thời) | 2–4 | 6 |
| E | [Spring Security & JWT](#e-spring-security--jwt) | 1 | 10 |
| F | [Thiết kế nghiệp vụ & STP](#f-thiết-kế-nghiệp-vụ--stp) | 2 | 11 |
| G | [Maker–Checker](#g-makerchecker) | 3 | 5 |
| H | [Resilience, timeout, retry, scheduler](#h-resilience-timeout-retry-scheduler) | 4 | 11 |
| I | [Kafka](#i-kafka) | 5 | 9 |
| J | [Redis](#j-redis) | 5 | 5 |
| K | [Báo cáo & hiệu năng](#k-báo-cáo--hiệu-năng) | 6 | 5 |
| L | [Kiểm thử](#l-kiểm-thử) | 1–6 | 6 |
| M | [Câu hỏi mở & tình huống](#m-câu-hỏi-mở--tình-huống) | 6 | 6 |

---

## A. Java core

#### [ ] A01. Vì sao so sánh hai `BigDecimal` nên dùng `compareTo` thay vì `equals`? `[CB]` · §10.5

<details><summary>Gợi ý trả lời</summary>

- `equals` so sánh cả **giá trị và scale**: `new BigDecimal("2.0").equals(new BigDecimal("2.00"))` → `false`.
- `compareTo` chỉ so sánh giá trị → `0`.
- Hệ quả: dùng `BigDecimal` làm key `HashMap` / `HashSet` cũng dễ sai vì lý do tương tự.
- Tạo `BigDecimal` từ chuỗi hoặc `BigDecimal.valueOf(double)`, không dùng `new BigDecimal(0.1)` (ra `0.1000000000000000055…`).
- *Trong dự án:* số tiền lưu `NUMERIC(19,4)`, so sánh số dư trong test bằng `isEqualByComparingTo`.

</details>

#### [ ] A02. Vì sao không dùng `double` cho tiền? `[CB]` · §1.4 P6

<details><summary>Gợi ý trả lời</summary>

- `double` là số dấu phẩy động nhị phân, không biểu diễn chính xác được nhiều số thập phân (`0.1 + 0.2 != 0.3`).
- Sai số tích lũy khi cộng dồn hàng nghìn giao dịch → lệch số dư, lệch đối soát.
- Dùng `BigDecimal` + `RoundingMode` rõ ràng (thường `HALF_UP` hoặc `HALF_EVEN` tùy quy định).

</details>

#### [ ] A03. `record` là gì? Có dùng `record` làm JPA entity được không? `[TB]` · §5.1

<details><summary>Gợi ý trả lời</summary>

- `record` là lớp dữ liệu bất biến: field `final`, tự sinh constructor, accessor, `equals/hashCode/toString`.
- Rất hợp cho DTO, command, value object (`IncomingMessage`, `SimulationConfig`).
- **Không** làm JPA entity được: entity cần constructor không tham số, field có thể thay đổi, lớp không `final` (để Hibernate tạo proxy lazy).
- Dùng được cho **projection** trong JPQL (`SELECT new ...Dto(...)`) và DTO của Spring Data.

</details>

#### [ ] A04. Hợp đồng `equals`/`hashCode` là gì? Với JPA entity nên cài đặt thế nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Hai đối tượng `equals` thì phải cùng `hashCode`; `hashCode` không đổi khi đối tượng còn nằm trong `HashSet`.
- Entity: id do DB sinh → trước khi persist `id = null`. Nếu `hashCode` dựa vào id, entity đổi hash sau khi lưu → "mất" khỏi `HashSet`.
- Cách phổ biến: `equals` so sánh id (khác null) và lớp thực (lưu ý proxy Hibernate), `hashCode` trả về hằng số theo lớp; hoặc dùng natural key bất biến (ví dụ `username`).
- Không dùng `@Data` của Lombok cho entity (sinh `equals/hashCode/toString` trên mọi field, kể cả quan hệ lazy).

</details>

#### [ ] A05. Enum trong Java có thể chứa logic không? `EnumSet`/`EnumMap` có lợi gì? `[CB]` · §5.5

<details><summary>Gợi ý trả lời</summary>

- Enum là lớp đầy đủ: có field, method, thậm chí method trừu tượng cho từng hằng.
- `EnumSet`/`EnumMap` cài bằng bit vector / mảng theo `ordinal` → rất nhanh, gọn bộ nhớ.
- *Trong dự án:* `PaymentStatus.canTransitionTo()` dùng `Map<PaymentStatus, EnumSet<...>>` — luật chuyển trạng thái nằm ngay trong enum, dễ test.

</details>

#### [ ] A06. Dùng `Optional` thế nào cho đúng? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- Dùng làm **kiểu trả về** khi có thể không có kết quả (`findById`, `inquire(postingRef)`).
- Không dùng làm field, tham số method, hay phần tử collection.
- Tránh `get()` không kiểm tra; ưu tiên `orElseThrow`, `map`, `ifPresentOrElse`.

</details>

#### [ ] A07. Stream API: `map` khác `flatMap` thế nào? "Lazy evaluation" nghĩa là gì? Khi nào không nên dùng `parallelStream`? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- `map`: 1 → 1; `flatMap`: 1 → nhiều rồi làm phẳng.
- Thao tác trung gian (`filter`, `map`) không chạy cho tới khi có thao tác kết thúc (`collect`, `count`…).
- `parallelStream` dùng chung `ForkJoinPool.commonPool()`; không hợp với tác vụ I/O (gọi DB, HTTP), dữ liệu nhỏ, hoặc có side effect / thứ tự quan trọng.
- *Trong dự án:* `ParserRegistry` dùng stream/forEach để dựng `EnumMap` từ `List<ChannelMessageParser>`.

</details>

#### [ ] A08. `Instant`, `LocalDateTime`, `OffsetDateTime`, `LocalDate` khác nhau thế nào? Nên lưu thời gian vào DB ra sao? `[TB]` · §1.4 P7

<details><summary>Gợi ý trả lời</summary>

- `Instant`: một thời điểm tuyệt đối (UTC). `LocalDateTime`: ngày giờ **không** có múi giờ. `OffsetDateTime`: có độ lệch múi giờ. `LocalDate`: chỉ ngày.
- Thời điểm sự kiện (`received_at`) → `TIMESTAMPTZ` ↔ `Instant`: không mơ hồ khi server đổi múi giờ.
- Ngày giá trị là khái niệm nghiệp vụ "theo lịch" → `DATE` ↔ `LocalDate`.
- Tính "điện theo giờ" phải quy về múi giờ nghiệp vụ `Asia/Ho_Chi_Minh` (xem query dashboard §6.4).

</details>

#### [ ] A09. Checked và unchecked exception khác nhau thế nào? Liên quan gì tới rollback trong Spring? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Checked (kế thừa `Exception`) bắt buộc khai báo/bắt; unchecked (`RuntimeException`) thì không.
- `@Transactional` mặc định **chỉ rollback** với unchecked exception và `Error`; checked exception thì commit — trừ khi khai báo `rollbackFor`.
- *Trong dự án:* các exception nghiệp vụ (`T24BusinessException`, `InvalidStateTransitionException`) là unchecked.

</details>

#### [ ] A10. Viết một test kiểm tra xử lý đồng thời như thế nào? `[TB]` · §11.2 T3, T5, T8

<details><summary>Gợi ý trả lời</summary>

- Tạo `ExecutorService` N luồng; một `CountDownLatch(1)` làm "vạch xuất phát" để các luồng cùng chạy; một `CountDownLatch(N)` để chờ tất cả xong.
- Thu kết quả/exception vào collection thread-safe, rồi assert trạng thái cuối trong DB.
- Chạy với DB thật (Testcontainers) — H2 không mô phỏng đúng locking của PostgreSQL.

</details>

#### [ ] A11. `SimulationConfig` của Mock T24 được đọc/ghi từ nhiều luồng. Làm sao đảm bảo thread-safe? `[TB]` · §4.3

<details><summary>Gợi ý trả lời</summary>

- Cấu hình là `record` bất biến; lưu trong `AtomicReference<SimulationConfig>`; đổi cấu hình = thay nguyên object (`set`).
- Bất biến + tham chiếu atomic → luồng đọc luôn thấy một cấu hình nhất quán, không cần `synchronized`.
- So sánh: `volatile` đảm bảo visibility; `Atomic*` thêm các thao tác nguyên tử như `compareAndSet`, `updateAndGet`.

</details>

#### [ ] A12. `HashMap`, `Collections.synchronizedMap` và `ConcurrentHashMap` khác nhau thế nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- `HashMap` không thread-safe.
- `synchronizedMap` khóa toàn bộ map ở mỗi thao tác → tranh chấp cao; duyệt vẫn phải tự khóa.
- `ConcurrentHashMap` khóa mịn theo bucket/CAS, đọc gần như không khóa, có `computeIfAbsent`, `merge` nguyên tử; không cho key/value `null`.

</details>

#### [ ] A13. Hàm chuẩn hóa tên tiếng Việt hoạt động thế nào? Vì sao phải xử lý chữ "đ" riêng? `[CB]` · §5.2

<details><summary>Gợi ý trả lời</summary>

- `Normalizer.normalize(s, NFD)` tách ký tự có dấu thành ký tự gốc + dấu tổ hợp; `replaceAll("\\p{M}", "")` xóa các dấu tổ hợp.
- "đ/Đ" là **ký tự riêng** trong Unicode, không phải "d" + dấu, nên NFD không tách được → phải `replace` thủ công.
- Sau đó: in hoa với `Locale.ROOT`, bỏ ký tự đặc biệt, gộp khoảng trắng.

</details>

---

## B. Spring core & Transaction

#### [ ] B01. IoC và DI là gì? Vì sao nên dùng constructor injection? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- IoC: container tạo và quản lý vòng đời đối tượng; DI: phụ thuộc được "tiêm" vào thay vì tự `new`.
- Constructor injection: field `final` (bất biến), không thể tạo bean thiếu phụ thuộc, dễ unit test (truyền mock qua constructor), lộ rõ class có quá nhiều phụ thuộc.

</details>

#### [ ] B02. Các bean scope trong Spring? Singleton bean có state thì nguy hiểm gì? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- `singleton` (mặc định), `prototype`, và các scope web (`request`, `session`…).
- Singleton được dùng chung giữa mọi luồng → field có thể thay đổi sẽ gây race condition. Bean service nên stateless; nếu cần state chung thì dùng cấu trúc thread-safe (như `AtomicReference` ở A11).

</details>

#### [ ] B03. Spring AOP dùng proxy như thế nào? JDK dynamic proxy khác CGLIB ra sao? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Các annotation như `@Transactional`, `@Async`, `@Cacheable`, `@PreAuthorize`, `@Retry` hoạt động nhờ Spring bọc bean bằng **proxy**; logic thêm chạy khi lời gọi đi **qua proxy**.
- JDK proxy: dựa trên interface. CGLIB: tạo lớp con (Spring Boot mặc định dùng CGLIB) → không áp dụng được cho method `final`/`private`.

</details>

#### [ ] B04. Vì sao gọi một method `@Transactional` từ method khác trong cùng class lại không có transaction? Khắc phục thế nào? `[TB]` · §10.4

<details><summary>Gợi ý trả lời</summary>

- Lời gọi nội bộ dùng `this.method()`, không đi qua proxy → không có advice transaction (gọi là self-invocation).
- Cách khắc phục: tách sang bean khác; dùng `TransactionTemplate` (lập trình transaction tường minh); hoặc tự inject chính bean (ít khuyến khích).
- *Trong dự án:* STP và luồng phê duyệt cần nhiều transaction ngắn xen giữa lời gọi T24 → dùng `TransactionTemplate`.

</details>

#### [ ] B05. `Propagation.REQUIRED` khác `REQUIRES_NEW` thế nào? Khi nào dùng `REQUIRES_NEW`? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- `REQUIRED`: tham gia transaction đang có, chưa có thì tạo mới. `REQUIRES_NEW`: luôn tạo transaction mới, tạm treo transaction bên ngoài.
- Dùng `REQUIRES_NEW` khi một việc phải được lưu **dù** transaction chính rollback (ví dụ ghi log lỗi/audit).
- Lưu ý: `REQUIRES_NEW` chiếm thêm một connection → lạm dụng dễ cạn pool.

</details>

#### [ ] B06. Các mức cô lập (isolation level) là gì? PostgreSQL mặc định mức nào? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- READ UNCOMMITTED, READ COMMITTED, REPEATABLE READ, SERIALIZABLE — chống dần dirty read, non-repeatable read, phantom read.
- PostgreSQL mặc định **READ COMMITTED** (và READ UNCOMMITTED trên Postgres thực chất hoạt động như READ COMMITTED).
- READ COMMITTED **không** chống lost update khi "đọc → tính → ghi" → cần optimistic/pessimistic lock hoặc `UPDATE … SET balance = balance + ?` (xem D06).

</details>

#### [ ] B07. Làm sao để transaction rollback với checked exception? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- `@Transactional(rollbackFor = Exception.class)` hoặc khai báo exception cụ thể.
- Hoặc gọi `TransactionAspectSupport.currentTransactionStatus().setRollbackOnly()`.
- Bắt exception rồi "nuốt" trong method transaction → Spring không biết để rollback.

</details>

#### [ ] B08. `@Transactional(readOnly = true)` có tác dụng gì? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Spring đặt Hibernate session ở chế độ chỉ đọc / flush `MANUAL` → bỏ dirty checking và flush, tiết kiệm CPU/bộ nhớ.
- Gợi ý cho driver/DB (`Connection.setReadOnly`), có thể dùng để định tuyến sang replica.
- Không phải cơ chế bảo mật — vẫn có thể chạy native `UPDATE`.

</details>

#### [ ] B09. Vì sao không nên gọi HTTP sang hệ thống khác bên trong `@Transactional`? `[TB]` · §1.4 P2

<details><summary>Gợi ý trả lời</summary>

- Transaction giữ một DB connection (và có thể cả row lock) suốt thời gian chờ HTTP → T24 chậm 5 giây là connection bị giữ 5 giây → **cạn connection pool**, cả hệ thống treo.
- Rollback DB **không** hoàn tác được việc hệ thống ngoài đã làm → dữ liệu hai bên lệch nhau.
- *Trong dự án:* TX ngắn → gọi T24 ngoài transaction → TX ngắn ghi kết quả (§3.3).

</details>

#### [ ] B10. `@EventListener` khác `@TransactionalEventListener(phase = AFTER_COMMIT)` thế nào? Nếu dùng nhầm thì sao? `[NC]` · §3.3

<details><summary>Gợi ý trả lời</summary>

- `@EventListener` chạy ngay khi `publishEvent`, tức là **trước** khi transaction commit.
- Nếu kết hợp `@Async` + `@EventListener`, luồng STP có thể đọc DB khi bản ghi `RECEIVED` chưa commit → không tìm thấy, hoặc xử lý một điện mà transaction sau đó rollback.
- `AFTER_COMMIT` chỉ chạy khi commit thành công. Lưu ý: nếu app sập ngay sau commit, sự kiện mất → `RecoveryJob` (§6.3) nhặt lại điện `RECEIVED`. Giải pháp triệt để hơn là Transactional Outbox (§13).

</details>

#### [ ] B11. `@Async` cần lưu ý những gì? `[TB]` · §10.4

<details><summary>Gợi ý trả lời</summary>

- Cần `@EnableAsync`; nên khai báo executor riêng (`ThreadPoolTaskExecutor`) thay vì mặc định.
- Bị ảnh hưởng bởi self-invocation như `@Transactional`.
- Exception của method `void` không về caller → cần `AsyncUncaughtExceptionHandler`.
- Luồng mới **không** mang theo MDC (correlationId) và `SecurityContext` → dùng `TaskDecorator` để sao chép.
- Cần chọn chính sách khi hàng đợi đầy (`CallerRunsPolicy` tạo backpressure tự nhiên).

</details>

#### [ ] B12. `@ConfigurationProperties` có gì hơn `@Value`? `[CB]` · §9.5

<details><summary>Gợi ý trả lời</summary>

- Gom cấu hình theo nhóm, có kiểu dữ liệu rõ (`Duration`, `List`, `Map`), validate được bằng `@Validated`, dễ test, IDE gợi ý.
- `@Value` rải rác, khó tìm, dễ gõ sai key.

</details>

#### [ ] B13. Làm sao chuyển giữa nhận điện đồng bộ và nhận qua Kafka mà không sửa code nghiệp vụ? `[CB]` · §3.2

<details><summary>Gợi ý trả lời</summary>

- Nghiệp vụ chỉ phụ thuộc interface `MessageIngestGateway`.
- Hai implementation với `@ConditionalOnProperty(name = "clearing.ingest.mode", havingValue = "direct" | "kafka")`.
- Đây là áp dụng Dependency Inversion: phụ thuộc vào trừu tượng, không vào chi tiết.

</details>

#### [ ] B14. Spring Profile dùng để làm gì trong dự án? `[CB]` · §7.2

<details><summary>Gợi ý trả lời</summary>

- Bật/tắt bean và cấu hình theo môi trường: `DevDataSeeder` chỉ chạy với `@Profile("dev")`; dữ liệu mẫu Flyway chỉ nạp ở `dev`.
- Tránh để dữ liệu mẫu/mật khẩu mặc định lọt lên môi trường thật.

</details>

#### [ ] B15. `spring.jpa.open-in-view` là gì? Vì sao nên tắt? `[TB]` · §9.5

<details><summary>Gợi ý trả lời</summary>

- Bật (mặc định) → persistence context mở suốt request, kể cả lúc render response → lazy loading "chạy được" ở controller/serializer.
- Hệ quả: query bất ngờ ngoài tầng service (N+1 ẩn), giữ connection lâu hơn.
- Tắt đi để buộc tải đủ dữ liệu trong service và map sang DTO trước khi trả về.

</details>

---

## C. JPA / Hibernate

#### [ ] C01. Các trạng thái vòng đời của entity? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- **Transient** (mới `new`, chưa gắn persistence context) → **Managed** (sau `persist`/`find`) → **Detached** (context đóng hoặc `detach`) → **Removed** (sau `remove`, xóa khi flush).
- Chỉ entity managed mới được dirty checking.

</details>

#### [ ] C02. Dirty checking là gì? Vì sao cập nhật entity không cần gọi `save()`? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Hibernate giữ snapshot entity lúc tải; khi flush (trước commit) so sánh với trạng thái hiện tại và tự sinh `UPDATE` cho field thay đổi.
- Với entity managed trong transaction, đổi field là đủ; gọi `save()` thừa nhưng vô hại.

</details>

#### [ ] C03. Vấn đề N+1 là gì? Phát hiện và khắc phục thế nào? `[TB]` · §6.1

<details><summary>Gợi ý trả lời</summary>

- 1 query lấy danh sách + N query lấy quan hệ lazy cho từng phần tử.
- Phát hiện: bật log SQL, Hibernate statistics, hoặc assert số query trong test.
- Khắc phục: `JOIN FETCH`, `@EntityGraph`, `@BatchSize`/`default_batch_fetch_size`, hoặc query thẳng ra DTO projection.

</details>

#### [ ] C04. `LazyInitializationException` xảy ra khi nào? Gặp ở đâu trong dự án? `[TB]` · §10.3

<details><summary>Gợi ý trả lời</summary>

- Truy cập quan hệ lazy khi persistence context đã đóng (entity detached).
- *Trong dự án:* nạp `User` để tạo `UserDetails` trong filter JWT, rồi truy cập `user.getRoles()` ngoài transaction.
- Khắc phục: `@EntityGraph(attributePaths = "roles")` trên `findByUsername`, hoặc `JOIN FETCH`. Không "chữa" bằng `open-in-view` hay đổi sang `EAGER` toàn cục.

</details>

#### [ ] C05. FetchType mặc định của các loại quan hệ? Vì sao nên để LAZY? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- `@ManyToOne`, `@OneToOne`: **EAGER**; `@OneToMany`, `@ManyToMany`: **LAZY**.
- EAGER khiến mọi lần tải entity đều kéo theo quan hệ (kể cả khi không cần) và dễ sinh N+1 với JPQL.
- Quy ước: đặt LAZY hết, tải chủ động bằng fetch join/entity graph khi cần.

</details>

#### [ ] C06. Với `@ManyToMany` users–roles, nên dùng `Set` hay `List`? Owning side là gì? `[NC]` · §7.3

<details><summary>Gợi ý trả lời</summary>

- Với `List` (bag), khi thêm/xóa một phần tử Hibernate có thể **xóa toàn bộ** dòng trong bảng nối rồi chèn lại. `Set` thì chỉ chèn/xóa dòng thay đổi.
- Owning side là phía có `@JoinTable` (ví dụ `User.roles`); chỉ thay đổi ở owning side mới được ghi xuống DB. Phía kia dùng `mappedBy`.

</details>

#### [ ] C07. Optimistic locking với `@Version` hoạt động thế nào? `[TB]` · §6.2 M4

<details><summary>Gợi ý trả lời</summary>

- Mỗi `UPDATE` thêm điều kiện `WHERE id = ? AND version = ?` và tăng version.
- Nếu 0 dòng bị ảnh hưởng (người khác đã cập nhật trước) → `OptimisticLockException` → Spring dịch thành `ObjectOptimisticLockingFailureException` → API trả `409`.
- Không khóa gì khi đọc → hợp với tình huống ít xung đột (hai Checker hiếm khi duyệt cùng lúc).

</details>

#### [ ] C08. Pessimistic lock trong JPA dùng thế nào? Khi nào chọn pessimistic thay vì optimistic? `[TB]` · §4.2

<details><summary>Gợi ý trả lời</summary>

- `@Lock(LockModeType.PESSIMISTIC_WRITE)` trên method repository → `SELECT … FOR UPDATE`; có thể đặt `jakarta.persistence.lock.timeout`.
- Chọn pessimistic khi xung đột **thường xuyên** và chi phí retry cao: cộng tiền vào cùng một tài khoản từ nhiều điện đồng thời.
- Chọn optimistic khi xung đột hiếm và có thể báo lỗi để người dùng thử lại.

</details>

#### [ ] C09. Một tài khoản nhận hàng nghìn giao dịch mỗi phút ("hot account"). Lock thế nào cho hợp lý? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Optimistic lock sẽ thất bại liên tục → retry storm.
- Pessimistic lock đúng nhưng xếp hàng tuần tự → nghẽn.
- Các hướng: `UPDATE … SET balance = balance + :amt` (nguyên tử, giữ lock ngắn nhất); gom bút toán theo lô; tách sub-account rồi cộng dồn định kỳ.
- *Trong dự án:* dùng `FOR UPDATE` là đủ; test T5 với 50 luồng để chứng minh tính đúng.

</details>

#### [ ] C10. Dùng `Specification` và `Pageable` thế nào? `Page` khác `Slice` ra sao? `[TB]` · §6.1

<details><summary>Gợi ý trả lời</summary>

- `Specification` ghép điều kiện lọc động (kênh, trạng thái, khoảng ngày…) thay cho viết nhiều method query.
- `Page` chạy thêm một câu `COUNT(*)` để biết tổng số trang (tốn kém với bảng lớn); `Slice` chỉ biết còn trang sau hay không.

</details>

#### [ ] C11. Vì sao query dashboard nên trả về projection thay vì entity? `[TB]` · §6.4

<details><summary>Gợi ý trả lời</summary>

- Kết quả tổng hợp (`COUNT`, `SUM`, `GROUP BY`) không phải entity.
- Projection (`record`/interface) chỉ lấy cột cần thiết, không vào persistence context, không dirty checking → nhẹ và nhanh.

</details>

#### [ ] C12. Lưu cột `JSONB` với Hibernate 6 thế nào? `[CB]` · §7.3

<details><summary>Gợi ý trả lời</summary>

- Đánh dấu field (`Map<String, Object>` hoặc một `record`) bằng `@JdbcTypeCode(SqlTypes.JSON)`; Hibernate dùng Jackson để serialize.
- *Trong dự án:* cột `payment_events.detail`.

</details>

#### [ ] C13. Vì sao dùng Flyway thay vì `ddl-auto: update`? `[CB]` · §7.2

<details><summary>Gợi ý trả lời</summary>

- `ddl-auto` không kiểm soát được thay đổi (có thể không tạo index, không đổi kiểu cột, không bao giờ xóa), không có lịch sử, không review được.
- Flyway: migration có version, lưu checksum trong `flyway_schema_history`, chạy giống nhau ở mọi môi trường.
- Quy tắc: **không sửa** migration đã chạy (lệch checksum) — muốn đổi thì thêm version mới. Dùng `ddl-auto: validate` để phát hiện entity lệch schema.

</details>

#### [ ] C14. Vì sao `saveAll()` với ID kiểu `IDENTITY` (`BIGSERIAL`) không batch insert được? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Với `IDENTITY`, Hibernate phải chạy `INSERT` **ngay** để lấy id do DB sinh → không gom được thành batch JDBC.
- Muốn batch: dùng `SEQUENCE` với `allocationSize` (ví dụ 50) + `hibernate.jdbc.batch_size`.
- Với dự án học (vài nghìn điện), `IDENTITY` vẫn ổn; đây là điểm cần biết khi được hỏi về hiệu năng.

</details>

#### [ ] C15. Vi phạm `UNIQUE` khi lưu entity: exception xảy ra ở đâu, bắt thế nào? `[NC]` · §6.1

<details><summary>Gợi ý trả lời</summary>

- `save()` có thể chưa chạy SQL; lỗi xuất hiện lúc **flush/commit** → bắt quanh `save()` có thể không bắt được. Dùng `saveAndFlush()` hoặc bắt ở tầng gọi transaction.
- Spring dịch thành `DataIntegrityViolationException`; lấy tên constraint (ví dụ `uq_payment_source`) từ `ConstraintViolationException` của Hibernate để phân biệt "trùng điện" với lỗi khác.
- Sau lỗi, transaction đó đã bị đánh dấu rollback → muốn đọc bản ghi cũ phải dùng transaction mới.

</details>

---

## D. PostgreSQL & xử lý đồng thời

#### [ ] D01. `FOR UPDATE`, `FOR UPDATE NOWAIT` và `FOR UPDATE SKIP LOCKED` khác nhau thế nào? `[TB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- `FOR UPDATE`: khóa dòng, transaction khác muốn khóa phải **chờ**.
- `NOWAIT`: không chờ, báo lỗi ngay nếu dòng đang bị khóa.
- `SKIP LOCKED`: **bỏ qua** dòng đang bị khóa, lấy dòng khác → nhiều worker cùng lấy việc từ một bảng mà không trùng, không chờ nhau.
- *Trong dự án:* `RetryJob` lấy lô điện cần retry bằng `SKIP LOCKED`.

</details>

#### [ ] D02. Vì sao dùng partial unique index để đảm bảo "mỗi điện chỉ có 1 đề xuất PENDING" thay vì kiểm tra trong code? `[TB]` · §6.2 M2

<details><summary>Gợi ý trả lời</summary>

- Kiểm tra trong code ("chưa có PENDING thì insert") bị race: hai Maker cùng kiểm tra thấy chưa có rồi cùng insert.
- `CREATE UNIQUE INDEX … WHERE status = 'PENDING'` để DB cưỡng chế nguyên tử; các request đã `APPROVED`/`REJECTED` không bị ràng buộc.
- Code vẫn nên kiểm tra trước để có thông báo lỗi đẹp, nhưng DB là chốt chặn cuối.

</details>

#### [ ] D03. Thiết kế composite index cho màn hình tra cứu điện thế nào? `[TB]` · §7.3

<details><summary>Gợi ý trả lời</summary>

- Thứ tự cột: cột lọc bằng (`=`) và có độ chọn lọc cao đứng trước, cột lọc khoảng đứng sau. Index `(value_date, channel, status)` dùng tốt cho "theo ngày, kênh, trạng thái".
- Index có chi phí ghi; chỉ tạo cho truy vấn thực sự dùng. Kiểm chứng bằng `EXPLAIN ANALYZE`.

</details>

#### [ ] D04. Deadlock là gì? Có thể xảy ra trong hệ thống hạch toán ở đâu? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Hai transaction giữ khóa mà bên kia cần và chờ nhau; PostgreSQL phát hiện và hủy một bên.
- Ví dụ điển hình: chuyển khoản A→B và B→A cùng lúc, mỗi bên khóa tài khoản theo thứ tự khác nhau.
- Phòng tránh: luôn khóa theo **thứ tự cố định** (ví dụ theo id tăng dần), giữ transaction ngắn, có retry khi gặp deadlock.
- *Trong dự án:* mỗi bút toán chỉ khóa 1 tài khoản nên rủi ro thấp — nêu được điều này cho thấy bạn hiểu.

</details>

#### [ ] D05. Đọc 100.000 dòng từ PostgreSQL mà không nạp hết vào RAM thế nào? `[NC]` · §6.5

<details><summary>Gợi ý trả lời</summary>

- Driver PostgreSQL mặc định nạp **toàn bộ** kết quả vào bộ nhớ.
- Chỉ stream (dùng cursor phía server) khi: `autoCommit = false` (đang trong transaction) + `fetchSize > 0` + ResultSet forward-only.
- Kết hợp `JdbcTemplate.setFetchSize(1000)` + `RowCallbackHandler` xử lý từng dòng.

</details>

#### [ ] D06. Lost update là gì? Có những cách chống nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Hai transaction cùng đọc số dư 100, mỗi bên cộng 10 rồi ghi 110 → mất một lần cộng.
- Cách chống: optimistic lock (`@Version`), pessimistic lock (`FOR UPDATE`), hoặc cập nhật nguyên tử `UPDATE … SET balance = balance + ?`.
- Test T5 trong plan dùng đúng tình huống này.

</details>

---

## E. Spring Security & JWT

#### [ ] E01. Mô tả đường đi của một request từ lúc vào đến controller khi có Spring Security. `[TB]` · §10.3

<details><summary>Gợi ý trả lời</summary>

- Servlet container → `DelegatingFilterProxy` → `FilterChainProxy` → chọn `SecurityFilterChain` khớp URL → chạy chuỗi filter (CORS, CSRF, **`JwtAuthenticationFilter`**, ExceptionTranslation, Authorization…) → `DispatcherServlet` → controller.
- `JwtAuthenticationFilter` đọc header `Authorization`, xác thực token, đặt `Authentication` vào `SecurityContextHolder`.
- `AuthorizationFilter` kiểm tra quyền theo URL; `@PreAuthorize` kiểm tra tiếp ở mức method (qua proxy).

</details>

#### [ ] E02. JWT gồm những phần nào? JWT có được mã hóa không? HS256 khác RS256 thế nào? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- `header.payload.signature`, mã hóa Base64URL — **chỉ được ký, không mã hóa**: ai cũng đọc được payload → không bỏ dữ liệu nhạy cảm vào.
- HS256: một khóa bí mật dùng chung để ký và kiểm tra. RS256: ký bằng private key, kiểm tra bằng public key → hợp khi nhiều service cần xác minh token.

</details>

#### [ ] E03. JWT stateless thì làm sao thu hồi token (ví dụ khi khóa user)? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Không thu hồi được "tự nhiên" → giữ access token ngắn hạn (dự án: 30 phút).
- Kết hợp refresh token lưu phía server (thu hồi được).
- Hoặc blacklist `jti` trong Redis cho tới khi token hết hạn; hoặc kiểm tra `user.status` mỗi request (đánh đổi một query).

</details>

#### [ ] E04. Vì sao filter JWT kế thừa `OncePerRequestFilter`? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- Đảm bảo filter chỉ chạy **một lần** cho mỗi request, kể cả khi request được forward/dispatch nội bộ (error dispatch, async dispatch).

</details>

#### [ ] E05. 401 khác 403 thế nào? Thành phần nào trả về mỗi loại? `[CB]` · §10.1

<details><summary>Gợi ý trả lời</summary>

- 401: chưa xác thực / token sai → `AuthenticationEntryPoint`.
- 403: đã xác thực nhưng không đủ quyền → `AccessDeniedHandler`.
- Cả hai nên trả JSON `ProblemDetail` thay vì trang HTML mặc định.

</details>

#### [ ] E06. `hasRole('CHECKER')` khác `hasAuthority('ROLE_CHECKER')` thế nào? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- `hasRole` tự thêm tiền tố `ROLE_`; hai biểu thức trên tương đương.
- Lỗi hay gặp: lưu authority là `CHECKER` (không tiền tố) rồi dùng `hasRole` → luôn 403.

</details>

#### [ ] E07. `@PreAuthorize("hasRole('CHECKER')")` đã đủ để đảm bảo "Maker không tự duyệt" chưa? `[TB]` · §6.2 M3

<details><summary>Gợi ý trả lời</summary>

- Chưa. Đó là quy tắc phụ thuộc **dữ liệu** (ai tạo request này), không phải chỉ vai trò. User `lead01` có cả hai role vẫn qua được `@PreAuthorize`.
- Phải kiểm tra trong service (`request.makerId != currentUserId`) và có thêm `CHECK` constraint ở DB.

</details>

#### [ ] E08. Vì sao có thể tắt CSRF khi dùng JWT? Nếu lưu JWT trong cookie thì sao? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- CSRF khai thác việc trình duyệt **tự gửi cookie**. JWT gửi qua header `Authorization` do JavaScript gắn → trang lạ không tự gửi được → không bị CSRF.
- Nếu lưu JWT trong cookie (thường `HttpOnly` để chống XSS) thì quay lại rủi ro CSRF → cần `SameSite` + CSRF token.

</details>

#### [ ] E09. Vì sao băm mật khẩu bằng BCrypt mà không dùng SHA-256? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- SHA-256 được thiết kế để **nhanh** → brute-force/từ điển rất rẻ.
- BCrypt chậm có chủ đích (cost factor, Spring mặc định 10), tự sinh salt và lưu salt trong chuỗi hash → hai user cùng mật khẩu vẫn khác hash.

</details>

#### [ ] E10. Làm sao áp dụng hai cơ chế xác thực khác nhau cho `/api/**` và `/mock-t24/api/**`? `[TB]` · §10.3

<details><summary>Gợi ý trả lời</summary>

- Khai báo hai bean `SecurityFilterChain`, mỗi cái dùng `securityMatcher(...)` cho một nhóm URL và `@Order` để quyết định thứ tự khớp.
- Chain `/mock-t24/**` (order cao hơn) kiểm tra header `X-Internal-Key`; chain còn lại dùng JWT.

</details>

---

## F. Thiết kế nghiệp vụ & STP

#### [ ] F01. Hãy mô tả luồng xử lý một điện từ lúc nhận đến khi hạch toán thành công. `[TB]` · §3.3

<details><summary>Gợi ý trả lời</summary>

- Nhận bản tin → parse theo kênh (Strategy) → TX1 lưu `RECEIVED` + event → sau commit, STP chạy bất đồng bộ.
- TX2 chuyển `PROCESSING` → tra cứu tài khoản ở T24 → chạy validation chain → gọi hạch toán với `posting_ref` → TX3 ghi `POSTED_SUCCESS` + `t24_ref`.
- Nhấn mạnh: transaction ngắn, không gọi T24 trong transaction, mọi bước để lại `payment_events`.

</details>

#### [ ] F02. Vì sao lưu điện ở trạng thái `RECEIVED` trước rồi mới xử lý? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Điện là tiền của khách: **không được mất**. Lưu trước để dù xử lý lỗi hay app sập, điện vẫn còn và xử lý lại được.
- Tách "nhận" khỏi "xử lý": nhận nhanh (ack sớm cho Kafka), xử lý có thể chậm/thử lại.
- `RecoveryJob` nhặt lại điện kẹt ở `RECEIVED`.

</details>

#### [ ] F03. `POSTED_FAILED`, `POSTED_ERROR` và `POSTING_UNKNOWN` khác nhau thế nào? Vì sao phải tách? `[TB]` · §5.4

<details><summary>Gợi ý trả lời</summary>

- `POSTED_FAILED`: lỗi **nghiệp vụ** (sai tên, TK khóa…) — máy không tự sửa được, cần người (Module Treo).
- `POSTED_ERROR`: lỗi **kỹ thuật**, **chắc chắn chưa hạch toán** — retry an toàn.
- `POSTING_UNKNOWN`: timeout, **không biết** đã hạch toán chưa — phải inquiry trước khi làm gì tiếp.
- Tách để mỗi loại có đúng người xử lý và đúng cách xử lý; gộp lại sẽ dẫn tới retry nhầm (cộng tiền 2 lần) hoặc bắt nhân viên xử lý lỗi kỹ thuật.

</details>

#### [ ] F04. Bạn cài đặt state machine cho điện như thế nào? Có lợi gì? `[TB]` · §5.5

<details><summary>Gợi ý trả lời</summary>

- Enum `PaymentStatus` chứa bảng chuyển hợp lệ; mọi thay đổi trạng thái đi qua `PaymentStateMachine.transition(...)` → kiểm tra, cập nhật, ghi `payment_events`.
- Lợi ích: luật nghiệp vụ nằm một chỗ; không thể vô tình đưa điện `POSTED_SUCCESS` quay lại `PROCESSING`; có lịch sử đầy đủ; dễ unit test.
- Chuyển sai → `InvalidStateTransitionException` → 409.

</details>

#### [ ] F05. Vì sao dùng Strategy pattern cho parser? Thêm một kênh mới cần sửa gì? `[CB]` · §5.1

<details><summary>Gợi ý trả lời</summary>

- Mỗi kênh một format → mỗi format một class cài `ChannelMessageParser`; `ParserRegistry` tự gom mọi bean parser.
- Thêm kênh: thêm giá trị enum `Channel` + một class parser (+ formatter cho Simulator) — **không sửa** code STP (nguyên tắc Open/Closed).

</details>

#### [ ] F06. Validation chain được thiết kế thế nào? Vì sao chỉ gọi `getAccount` một lần? `[TB]` · §5.2

<details><summary>Gợi ý trả lời</summary>

- Danh sách `PaymentRule` có thứ tự, chạy tuần tự trên `PaymentContext`, dừng ở vi phạm đầu tiên (biến thể Chain of Responsibility). Thêm rule = thêm bean.
- Gọi T24 một lần rồi đưa `AccountInfo` vào context: giảm lời gọi ra ngoài, các rule thành hàm thuần dễ test, và lỗi kỹ thuật khi tra cứu được xử lý tập trung một chỗ.

</details>

#### [ ] F07. Idempotency là gì? Hệ thống của bạn có những lớp idempotency nào? `[NC]` · §6.6, §4.2

<details><summary>Gợi ý trả lời</summary>

- Thực hiện một thao tác nhiều lần cho cùng kết quả như một lần.
- Các lớp trong dự án:
  1. Redis `idem:{channel}:{sourceRef}` — chặn sớm bản tin trùng (tối ưu).
  2. `UNIQUE (channel, source_ref)` trong DB — chốt chặn thật ở Clearing In.
  3. `posting_ref` tất định + Mock T24 kiểm tra trùng — chốt chặn ở core, bảo vệ cả khi retry sau timeout.
- Test T7 tắt lớp 3 để thấy cộng tiền 2 lần.

</details>

#### [ ] F08. Vì sao `posting_ref` là `channel-sourceRef` thay vì sinh UUID mới mỗi lần gọi T24? `[NC]` · §5.1

<details><summary>Gợi ý trả lời</summary>

- Nếu mỗi lần retry sinh mã mới, T24 coi đó là bút toán mới → cộng tiền nhiều lần, và inquiry cũng không tìm được bút toán cũ.
- Mã tất định, không đổi qua mọi lần retry → T24 nhận ra trùng; ngay cả khi lớp chặn trùng ở Clearing In bị lọt, cùng một điện vẫn sinh cùng một `posting_ref`.

</details>

#### [ ] F09. Bảng `payment_events` lưu gì? Vì sao ngân hàng cần audit trail? `[CB]` · §7.3

<details><summary>Gợi ý trả lời</summary>

- Mỗi sự kiện: loại, trạng thái trước/sau, người thực hiện (`SYSTEM` hoặc username), chi tiết JSON, thời điểm.
- Phục vụ: timeline trên UI, điều tra sự cố/khiếu nại, kiểm toán, chứng minh tuân thủ (ai duyệt, lúc nào, dựa trên thông tin gì).
- Bảng chỉ thêm, không sửa/xóa.

</details>

#### [ ] F10. Vì sao tách `receiver_account` (theo điện gốc) và `credit_account` (thực hạch toán)? `[TB]` · §7.3

<details><summary>Gợi ý trả lời</summary>

- Dữ liệu gốc trên điện là bằng chứng, **không được sửa**.
- Khi Maker đính chính, số tài khoản thực tế được ghi vào cột riêng → luôn đối chiếu được "điện nói gì" và "ngân hàng đã ghi Có vào đâu".

</details>

#### [ ] F11. Vì sao Clearing In gọi Mock T24 qua interface và HTTP dù cùng một app? Làm sao giữ ranh giới đó? `[TB]` · §3.1, §9.2

<details><summary>Gợi ý trả lời</summary>

- Mô phỏng đúng thực tế: core banking là hệ thống ngoài, có thể chậm, timeout, mất kết nối. Gọi qua HTTP → các lỗi đó xảy ra **thật** ở HTTP client.
- `CoreBankingClient` giúp đổi implementation (tách app riêng chỉ cần đổi `base-url`) và mock dễ trong unit test.
- Ranh giới được kiểm tra tự động bằng ArchUnit; hai bên dùng hai schema riêng.

</details>

---

## G. Maker–Checker

#### [ ] G01. Nguyên tắc "bốn mắt" (four-eyes) là gì? Bạn cưỡng chế nó ở những tầng nào? `[CB]` · §6.2

<details><summary>Gợi ý trả lời</summary>

- Một thao tác nhạy cảm cần hai người: một người đề xuất (Maker), một người khác duyệt (Checker).
- Cưỡng chế nhiều tầng: phân quyền theo role (`@PreAuthorize`), kiểm tra `maker ≠ checker` trong service, `CHECK` constraint trong DB, và ghi audit đầy đủ.

</details>

#### [ ] G02. Hai Checker cùng bấm "Phê duyệt" một đề xuất cùng lúc. Chuyện gì xảy ra? `[TB]` · §11.2 T8

<details><summary>Gợi ý trả lời</summary>

- Cả hai đọc request `version = 0`; người commit trước cập nhật thành công (`version = 1`) và chuyển điện sang `PROCESSING`.
- Người sau `UPDATE … WHERE version = 0` → 0 dòng → optimistic lock exception → 409 `CONCURRENT_MODIFICATION`.
- Kết quả: chỉ hạch toán một lần. Ngoài ra state machine cũng chặn vì điện đã không còn ở `POSTED_FAILED`.

</details>

#### [ ] G03. Vì sao client phải gửi kèm `version` khi approve/reject? `[NC]` · §8

<details><summary>Gợi ý trả lời</summary>

- Nếu server tự đọc version mới nhất rồi cập nhật, Checker có thể duyệt dựa trên **dữ liệu cũ** đang hiển thị (Maker đã hủy, hoặc người khác đã xử lý trong lúc màn hình mở).
- Gửi version Checker đã thấy → server so với version hiện tại → lệch thì từ chối, yêu cầu tải lại. Đây là optimistic locking xuyên qua tầng UI.

</details>

#### [ ] G04. Checker duyệt đính chính xong, nhưng lời gọi hạch toán bị timeout. Trạng thái các bản ghi thế nào? `[NC]` · §6.2, §5.5

<details><summary>Gợi ý trả lời</summary>

- TX1 đã commit: request `APPROVED`, điện `PROCESSING` với `credit_account` mới.
- Gọi T24 timeout → TX2: điện `POSTING_UNKNOWN`. Request vẫn `APPROVED` — quyết định nghiệp vụ không đổi, chỉ việc thực thi chưa rõ kết quả.
- Monitoring / `RetryJob` inquiry theo `posting_ref`: có bút toán → `POSTED_SUCCESS`; không có → hạch toán lại.

</details>

#### [ ] G05. Khóa mềm bằng Redis khi Maker mở điện và optimistic lock khác nhau thế nào? Có cần cả hai không? `[TB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- Khóa mềm Redis báo **sớm** cho người dùng ("đang được maker01 xử lý") → đỡ mất công nhập liệu; nhưng có TTL, có thể hết hạn hoặc mất khi Redis lỗi → không đảm bảo tính đúng.
- Optimistic lock / unique index phát hiện xung đột **muộn** (lúc ghi) nhưng **luôn đúng**.
- Cần cả hai: một cái cho trải nghiệm, một cái cho tính đúng đắn.

</details>

---

## H. Resilience, timeout, retry, scheduler

#### [ ] H01. Gọi hạch toán sang T24 bị timeout có nghĩa là gì? Vì sao không retry ngay? `[TB]` · §1.4 P5

<details><summary>Gợi ý trả lời</summary>

- Timeout chỉ có nghĩa là **không nhận được phản hồi kịp**. Request có thể chưa tới T24, hoặc T24 đã hạch toán xong nhưng phản hồi bị trễ/mất.
- Retry ngay khi T24 đã hạch toán → **cộng tiền hai lần**.
- Cách đúng: đánh dấu `POSTING_UNKNOWN` → inquiry theo `posting_ref` → có thì ghi nhận thành công, không có thì mới hạch toán lại. Đồng thời API hạch toán của core phải idempotent.
- *Demo:* chế độ `POSTED_THEN_TIMEOUT` của Mock T24 (test T13, T7).

</details>

#### [ ] H02. Nếu inquiry cũng bị timeout thì sao? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Giữ nguyên `POSTING_UNKNOWN`, đặt `next_retry_at` theo backoff, thử lại sau.
- Hết lượt tự động → hiển thị trên Monitoring để vận hành xử lý thủ công. **Không bao giờ** đoán kết quả.

</details>

#### [ ] H03. Connect timeout khác read timeout thế nào? Đặt giá trị bao nhiêu là hợp lý? `[CB]` · §4.4

<details><summary>Gợi ý trả lời</summary>

- Connect timeout: thời gian tối đa để thiết lập kết nối TCP — hết hạn nghĩa là **chưa gửi được** request.
- Read timeout: thời gian tối đa chờ dữ liệu phản hồi sau khi đã gửi — hết hạn thì **không biết** server đã xử lý chưa.
- Giá trị dựa trên SLA của hệ thống đích; dự án dùng 2s / 5s. Không đặt timeout = chờ vô hạn → treo thread, cạn pool.

</details>

#### [ ] H04. Circuit breaker hoạt động thế nào? Các trạng thái? `[TB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- **CLOSED**: cho qua, đếm tỷ lệ lỗi trong cửa sổ trượt. Vượt ngưỡng (ví dụ 50%/20 lời gọi) → **OPEN**: từ chối ngay (fail fast), không gọi T24.
- Sau `wait-duration` → **HALF_OPEN**: cho vài lời gọi thử; thành công → CLOSED, lỗi → OPEN lại.
- Lợi ích: không dồn thêm tải lên hệ thống đang lỗi, không giữ thread chờ timeout.
- Cấu hình chỉ đếm lỗi kỹ thuật, **bỏ qua** lỗi nghiệp vụ (TK khóa không có nghĩa là T24 hỏng).

</details>

#### [ ] H05. Khi dùng cả `@Retry` và `@CircuitBreaker` của Resilience4j trên một method, cái nào bọc cái nào? Hệ quả? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Thứ tự mặc định: `Retry ( CircuitBreaker ( RateLimiter ( TimeLimiter ( Bulkhead ( method ) ) ) ) )` — Retry nằm ngoài cùng.
- Mỗi lần retry đều đi qua circuit breaker và được đếm. Khi breaker đã mở, các lần retry nhận `CallNotPermittedException` ngay → nên cấu hình không retry với exception này.
- Đổi thứ tự được bằng thuộc tính `*-aspect-order`.

</details>

#### [ ] H06. Vì sao chỉ retry tự động cho `getAccount`/`inquire` mà không cho `post`? `[TB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- Hai lời gọi đầu chỉ đọc → retry vô hại.
- `post` thay đổi tiền; retry tại chỗ khi timeout có thể hạch toán hai lần. Việc thử lại `post` được đưa về luồng có kiểm soát: lưu trạng thái → inquiry → hạch toán lại với cùng `posting_ref`.

</details>

#### [ ] H07. Exponential backoff là gì? Vì sao nên thêm jitter? `[TB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- Giãn dần khoảng cách giữa các lần thử (1m, 2m, 5m…) để hệ thống đích có thời gian hồi phục.
- Jitter = thêm độ ngẫu nhiên → tránh hàng nghìn điện retry **cùng một thời điểm** (thundering herd) khi T24 vừa hoạt động lại.

</details>

#### [ ] H08. `@Scheduled(fixedRate)`, `fixedDelay` và `cron` khác nhau thế nào? Mặc định chạy trên bao nhiêu thread? `[TB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- `fixedRate`: tính từ lúc **bắt đầu** lần trước; `fixedDelay`: tính từ lúc lần trước **kết thúc** (không chồng lấn — hợp với `RetryJob`); `cron`: theo lịch.
- Spring Boot mặc định dùng scheduler **1 thread** (`spring.task.scheduling.pool.size=1`) → một job chạy lâu sẽ làm job khác trễ.

</details>

#### [ ] H09. Chạy 2 instance ứng dụng thì `RetryJob` gặp vấn đề gì? Giải quyết thế nào? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Cả hai instance cùng chạy job → có thể cùng xử lý một điện.
- `FOR UPDATE SKIP LOCKED`: mỗi instance lấy một tập dòng khác nhau → an toàn, còn tăng được thông lượng.
- ShedLock: chỉ một instance được chạy job tại một thời điểm (khóa trong bảng DB/Redis) → dùng cho job không chia nhỏ được.
- *Trong dự án:* đã dùng `SKIP LOCKED` nên sẵn sàng cho nhiều instance; ShedLock để ở phần mở rộng.

</details>

#### [ ] H10. Điện kẹt ở `PROCESSING` quá lâu được xử lý thế nào? Vì sao chuyển sang `POSTING_UNKNOWN` chứ không phải `POSTED_ERROR`? `[NC]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- Kẹt `PROCESSING` thường do app sập giữa lúc gọi T24. `RecoveryJob` tìm điện có `processing_started_at` quá 5 phút.
- Không biết lúc sập request hạch toán đã gửi đi chưa → đúng nghĩa "chưa rõ kết quả" → `POSTING_UNKNOWN` để buộc inquiry. Chuyển sang `POSTED_ERROR` sẽ cho phép retry mù → nguy cơ cộng tiền hai lần.

</details>

#### [ ] H11. Spring Boot Actuator cung cấp gì? Tự viết health check thế nào? `[CB]` · §6.3

<details><summary>Gợi ý trả lời</summary>

- Các endpoint `health`, `info`, `metrics`… ; health tự gom DB, Redis, Kafka, disk, circuit breaker.
- Tự viết: cài `HealthIndicator` (ví dụ ping Mock T24) → xuất hiện trong `/actuator/health`.
- Chỉ public `health`; các endpoint khác cần quyền admin.

</details>

---

## I. Kafka

#### [ ] I01. Topic, partition, offset, consumer group là gì? Kafka đảm bảo thứ tự ở mức nào? `[CB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- Topic chia thành partition; mỗi partition là log chỉ thêm, message có offset tăng dần.
- Trong một consumer group, mỗi partition chỉ do một consumer đọc → song song theo số partition.
- Thứ tự chỉ được đảm bảo **trong một partition**; cùng key → cùng partition.

</details>

#### [ ] I02. At-most-once, at-least-once, exactly-once khác nhau thế nào? Hệ thống của bạn thuộc loại nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- At-most-once: commit offset trước khi xử lý → có thể mất. At-least-once: xử lý rồi mới commit → có thể trùng. Exactly-once: cần transaction Kafka, thực tế chỉ trọn vẹn khi đầu ra cũng là Kafka.
- Dự án: **at-least-once + xử lý idempotent** (unique DB) = hiệu quả "đúng một lần" ở tầng nghiệp vụ. Đây là cách phổ biến nhất.

</details>

#### [ ] I03. Bạn ack message trước hay sau khi lưu DB? Vì sao? `[TB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- **Sau** khi transaction lưu `RECEIVED` commit. Ack trước mà lưu lỗi → mất điện.
- Không chờ STP xong mới ack: một khi điện đã nằm trong DB thì DB là nguồn sự thật; giữ message lâu dễ vượt `max.poll.interval.ms` và gây rebalance.

</details>

#### [ ] I04. Consumer sập sau khi commit DB nhưng trước khi ack. Điều gì xảy ra? `[TB]` · §11.2 T17

<details><summary>Gợi ý trả lời</summary>

- Offset chưa commit → message được giao lại (cho consumer này sau khi khởi động lại, hoặc consumer khác sau rebalance).
- Insert lần hai vi phạm `uq_payment_source` → nhận diện là trùng → ack, không tạo bản ghi mới.
- Nếu điện đó chưa được STP xử lý, `RecoveryJob` sẽ nhặt lại.

</details>

#### [ ] I05. Dead Letter Topic dùng cho gì? Vì sao không dùng DLT để retry khi T24 lỗi? `[TB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- DLT chứa message **không thể xử lý** (poison message), ví dụ sai format → để không chặn partition và để người kiểm tra sau.
- Lỗi T24 không phải lỗi của message: điện đã nằm trong DB với trạng thái `POSTED_ERROR`, retry dựa trên DB có backoff, đếm lần, hiển thị trên UI. Dùng thêm DLT cho việc này sẽ tạo hai nguồn trạng thái chồng nhau.

</details>

#### [ ] I06. `DefaultErrorHandler` trong Spring Kafka hoạt động thế nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Khi listener ném exception: thử lại theo `BackOff` (ví dụ 2 lần cách 1s), hết lượt thì gọi recoverer — `DeadLetterPublishingRecoverer` gửi sang `<topic>.DLT`.
- `addNotRetryableExceptions(MessageParseException.class)` → không thử lại, vào thẳng DLT (parse lại bao nhiêu lần cũng lỗi).

</details>

#### [ ] I07. Rebalance là gì? Xử lý message quá lâu gây ra chuyện gì? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Rebalance: phân chia lại partition khi consumer vào/ra group hoặc bị coi là chết.
- Nếu giữa hai lần `poll()` vượt quá `max.poll.interval.ms` (mặc định 5 phút), consumer bị đẩy khỏi group → partition chuyển cho consumer khác → message có thể bị xử lý trùng.
- Cách tránh: xử lý nhanh trong listener (chỉ lưu DB rồi ack), giảm `max.poll.records`, đẩy việc nặng ra executor.

</details>

#### [ ] I08. Chọn key cho message thế nào? Không có key thì sao? `[CB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- Key quyết định partition. Dự án dùng `channel:sourceRef` → các bản trùng của cùng một điện vào cùng partition, được xử lý tuần tự.
- Không có key → producer chia đều (sticky partitioner), không đảm bảo thứ tự giữa các message liên quan.

</details>

#### [ ] I09. "Dual write" là vấn đề gì? Transactional Outbox giải quyết thế nào? `[NC]` · §13

<details><summary>Gợi ý trả lời</summary>

- Ghi DB và publish Kafka là hai hệ thống, không chung transaction → có thể ghi DB thành công nhưng publish thất bại (hoặc ngược lại).
- Outbox: ghi sự kiện vào bảng `outbox` **trong cùng transaction** với dữ liệu nghiệp vụ; một tiến trình riêng (poller hoặc CDC như Debezium) đọc bảng và publish, đánh dấu đã gửi. Kết quả: at-least-once, consumer phải idempotent.

</details>

---

## J. Redis

#### [ ] J01. Cài distributed lock bằng Redis thế nào cho đúng? `[TB]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- `SET key ownerToken NX PX ttl` — nguyên tử: chỉ đặt khi chưa có, kèm thời hạn.
- Phải có **TTL**: client chết thì khóa tự hết hạn, không treo vĩnh viễn.
- Phải có **owner token**: khi nhả khóa, chỉ xóa nếu value vẫn là của mình — làm bằng Lua script (`if get == token then del`) để nguyên tử. Không làm vậy có thể xóa nhầm khóa của người khác sau khi khóa mình đã hết hạn.
- Khóa Redis không tuyệt đối an toàn (failover, GC pause) → chỉ dùng cho khóa mềm; tính đúng vẫn nhờ DB.

</details>

#### [ ] J02. Vì sao ghi key chặn trùng vào Redis **sau** khi commit DB mà không phải trước? `[NC]` · §6.6

<details><summary>Gợi ý trả lời</summary>

- Ghi trước rồi lưu DB thất bại (hoặc app sập) → key vẫn còn → khi message được gửi lại sẽ bị chặn nhầm → **mất điện**.
- Ghi sau commit: key chỉ tồn tại khi điện chắc chắn đã nằm trong DB. Nếu ghi Redis lỗi cũng không sao, vì DB `UNIQUE` vẫn chặn được.

</details>

#### [ ] J03. Đã có Redis chặn trùng rồi, sao vẫn cần `UNIQUE` trong DB? `[TB]` · §1.4 P4

<details><summary>Gợi ý trả lời</summary>

- Redis có thể mất dữ liệu (restart, eviction, TTL hết), và giữa "kiểm tra" và "ghi" vẫn có khe race.
- `UNIQUE` là ràng buộc nguyên tử, bền vững, cùng transaction với dữ liệu → nguồn sự thật. Redis chỉ giảm tải cho DB với các bản trùng phổ biến.

</details>

#### [ ] J04. `@Cacheable` hoạt động thế nào? Cache dashboard 30 giây có rủi ro gì? `[TB]` · §6.4

<details><summary>Gợi ý trả lời</summary>

- Proxy kiểm tra cache theo key trước khi gọi method; miss thì gọi rồi lưu kết quả. Bị ảnh hưởng bởi self-invocation như `@Transactional`.
- Dashboard chấp nhận số liệu trễ tối đa 30 giây — cần nói rõ đây là quyết định nghiệp vụ.
- Cache stampede: nhiều request cùng miss khi key hết hạn → cùng chạy query nặng; giảm bằng `sync = true` hoặc làm mới trước khi hết hạn.

</details>

#### [ ] J05. Lưu object vào Redis cache nên serialize thế nào? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- JDK serialization (mặc định) khó đọc, phụ thuộc lớp Java, dễ lỗi khi đổi class.
- Nên dùng JSON (`GenericJackson2JsonRedisSerializer` hoặc serializer theo kiểu cụ thể) cấu hình trong `RedisCacheConfiguration`; lưu DTO/record thay vì entity.

</details>

---

## K. Báo cáo & hiệu năng

#### [ ] K01. Xuất Excel 100.000 dòng mà không bị `OutOfMemoryError` thế nào? `[TB]` · §6.5

<details><summary>Gợi ý trả lời</summary>

- `XSSFWorkbook` giữ toàn bộ workbook trong RAM → tốn hàng trăm MB/GB.
- `SXSSFWorkbook` chỉ giữ một cửa sổ dòng trong RAM, phần còn lại ghi ra file tạm; FastExcel ghi thẳng ra stream, rất nhẹ.
- Phía dữ liệu cũng phải stream (D05), phía HTTP cũng phải stream (`StreamingResponseBody`) — thiếu một khâu là vẫn nạp hết vào RAM.

</details>

#### [ ] K02. `StreamingResponseBody` chạy trên thread nào? Vì sao trong đó không dùng được repository JPA như bình thường? `[NC]` · §6.5

<details><summary>Gợi ý trả lời</summary>

- Controller return ngay; phần ghi body chạy **sau đó** trên thread của `AsyncTaskExecutor` của Spring MVC.
- Transaction/persistence context gắn với thread gọi controller đã kết thúc → không có transaction, lazy loading lỗi, stream JPA bị đóng.
- Cách làm: mở transaction read-only **bên trong** lambda bằng `TransactionTemplate`, đọc bằng `JdbcTemplate` + `fetchSize`, ghi từng dòng.

</details>

#### [ ] K03. Connection pool (HikariCP) bị cạn có triệu chứng gì? Nguyên nhân thường gặp? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Request treo rồi lỗi `Connection is not available, request timed out after 30000ms`.
- Nguyên nhân: transaction dài (gọi HTTP trong transaction — B09), `REQUIRES_NEW` lồng nhau, query chậm, rò connection, pool quá nhỏ so với số thread.
- Theo dõi qua metric `hikaricp.connections.active/pending` của Actuator.

</details>

#### [ ] K04. Tối ưu API dashboard thế nào? `[TB]` · §6.4

<details><summary>Gợi ý trả lời</summary>

- Tổng hợp trong DB (`GROUP BY`) thay vì tải dòng về Java để đếm.
- Index phù hợp `(value_date, channel, status)`; kiểm tra bằng `EXPLAIN ANALYZE`.
- Cache ngắn hạn (30 giây). Khi dữ liệu lớn: bảng tổng hợp cập nhật dần hoặc materialized view.

</details>

#### [ ] K05. Phân trang bằng `OFFSET` chậm ở trang sâu vì sao? Có cách nào khác? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- `OFFSET 100000` vẫn phải quét và bỏ qua 100.000 dòng.
- Keyset (seek) pagination: `WHERE (received_at, id) < (:lastTime, :lastId) ORDER BY received_at DESC, id DESC LIMIT 20` → dùng index, tốc độ ổn định. Đánh đổi: không nhảy thẳng tới trang N được.

</details>

---

## L. Kiểm thử

#### [ ] L01. `@WebMvcTest`, `@DataJpaTest` và `@SpringBootTest` khác nhau thế nào? `[CB]` · §11.1

<details><summary>Gợi ý trả lời</summary>

- `@WebMvcTest`: chỉ nạp tầng web (controller, filter, security), service được mock → test request/response, mã lỗi, 401/403.
- `@DataJpaTest`: chỉ nạp JPA (repository, entity, Flyway) → test query, constraint.
- `@SpringBootTest`: nạp toàn bộ context → integration test luồng đầy đủ, chậm hơn.

</details>

#### [ ] L02. Vì sao dùng Testcontainers thay vì H2? `[TB]` · §11.1

<details><summary>Gợi ý trả lời</summary>

- H2 khác PostgreSQL ở cú pháp và hành vi: `JSONB`, partial index, `SKIP LOCKED`, locking, isolation… → test xanh trên H2 nhưng lỗi trên Postgres thật.
- Testcontainers chạy đúng phiên bản PostgreSQL/Kafka/Redis trong Docker. Tăng tốc bằng container dùng chung và `@ServiceConnection`.

</details>

#### [ ] L03. Bạn viết test chứng minh "hai Checker duyệt cùng lúc chỉ hạch toán một lần" thế nào? `[TB]` · §11.2 T8

<details><summary>Gợi ý trả lời</summary>

- Chuẩn bị điện `POSTED_FAILED` + request `PENDING` (version 0).
- Hai luồng, xuất phát cùng lúc nhờ `CountDownLatch`, cùng gọi approve với `version = 0` bằng hai Checker khác nhau.
- Assert: đúng một lời gọi thành công, một lời gọi nhận `CONCURRENT_MODIFICATION`; `t24.ledger_entries` có đúng 1 bút toán cho `posting_ref`; số dư tăng đúng một lần.

</details>

#### [ ] L04. Test code bất đồng bộ (STP chạy `@Async`) thế nào? `[CB]`

<details><summary>Gợi ý trả lời</summary>

- Không dùng `Thread.sleep` cố định (chậm và chập chờn).
- Dùng Awaitility: `await().atMost(5, SECONDS).untilAsserted(() -> assertThat(status(id)).isEqualTo(POSTED_SUCCESS))`.

</details>

#### [ ] L05. Test logic phụ thuộc thời gian (backoff, phát hiện điện kẹt) thế nào? `[TB]` · §10.5

<details><summary>Gợi ý trả lời</summary>

- Không gọi `Instant.now()` trực tiếp; inject bean `Clock` và dùng `Instant.now(clock)`.
- Trong test thay bằng `Clock.fixed(...)` hoặc clock có thể tua → kiểm tra chính xác `next_retry_at`, ngưỡng 5 phút mà không phải chờ thật.

</details>

#### [ ] L06. Lạm dụng `@MockBean`/`@MockitoBean` trong integration test ảnh hưởng gì? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Spring cache context theo cấu hình; mỗi tổ hợp mock khác nhau tạo một context mới → test suite chậm hẳn.
- Gom mock vào một base class dùng chung, hoặc dùng implementation thật (ví dụ Mock T24 chạy thật trong context).
- Lưu ý: từ Spring Boot 3.4, `@MockBean` bị deprecated, thay bằng `@MockitoBean` của Spring Framework.

</details>

---

## M. Câu hỏi mở & tình huống

#### [ ] M01. Giới thiệu dự án Clearing In trong 2 phút. `[TB]`

<details><summary>Gợi ý trả lời</summary>

Khung gợi ý:

1. **Bài toán:** xử lý điện tiền về từ 4 kênh liên ngân hàng, hạch toán tự động vào core, xử lý ngoại lệ theo Maker–Checker.
2. **Kiến trúc:** Spring Boot + PostgreSQL, core banking được mock sau một interface, Kafka/Redis cho phần nhận điện; Angular + NG-ZORRO.
3. **Hai vấn đề khó nhất:** (a) chống cộng tiền hai lần khi timeout — trạng thái `POSTING_UNKNOWN` + inquiry + idempotency nhiều lớp; (b) xử lý đồng thời — pessimistic lock cho số dư, optimistic lock cho phê duyệt.
4. **Cách chứng minh:** bộ test đồng thời và các chế độ lỗi của Mock T24.
5. **Nếu làm tiếp:** Outbox, chạy nhiều instance.

</details>

#### [ ] M02. Quyết định thiết kế khó nhất của bạn là gì? Bạn đã đánh đổi những gì? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Gợi ý chọn một trong: tách Mock T24 qua HTTP (thêm độ phức tạp, đổi lại timeout thật); ack Kafka ngay sau khi lưu (cần `RecoveryJob` bù lại); retry dựa trên DB thay vì Kafka (mất tính "đẩy" nhưng có trạng thái rõ ràng).
- Trình bày theo khung: bối cảnh → các phương án → lý do chọn → cái giá phải trả → khi nào sẽ đổi ý. Lấy từ ADR trong `docs/adr`.

</details>

#### [ ] M03. T24 chạy COB 2 tiếng, có 10.000 điện tồn ở `POSTED_ERROR`. Khi T24 hoạt động lại, hệ thống xử lý thế nào? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Circuit breaker ở `HALF_OPEN` chỉ cho vài lời gọi thử → tránh dội 10.000 request cùng lúc.
- `RetryJob` lấy theo lô (50 điện mỗi 30 giây), backoff có jitter → giãn tải.
- Có thể ưu tiên theo thời gian nhận/số tiền; theo dõi tiến độ trên Monitoring.
- Nếu cần nhanh hơn: tăng batch có kiểm soát, rate limiter, nhiều worker với `SKIP LOCKED`.

</details>

#### [ ] M04. Khách hàng phản ánh bị cộng tiền hai lần. Bạn điều tra thế nào? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Tìm điện theo `source_ref`/số TK → xem `payment_events` (các lần gọi T24, retry, inquiry, ai thao tác).
- Đối chiếu `t24.ledger_entries` theo `posting_ref`: có 2 bút toán cùng `posting_ref`? (→ lỗ hổng idempotency ở core) hay 2 điện khác `source_ref` (→ kênh gửi trùng với mã khác, cần đối soát nghiệp vụ)?
- Lần theo `correlationId` trong log để thấy chuỗi xử lý.
- Xử lý: bút toán điều chỉnh qua Maker–Checker; vá nguyên nhân gốc; thêm test tái hiện.

</details>

#### [ ] M05. Nếu lượng điện tăng lên 1 triệu điện/ngày, bạn sẽ thay đổi gì? `[NC]`

<details><summary>Gợi ý trả lời</summary>

- Chạy nhiều instance (đã sẵn `SKIP LOCKED`, thêm ShedLock cho job không chia được); tăng partition Kafka tương ứng số consumer.
- DB: partition bảng `incoming_payments` theo `value_date`, chuyển ID sang `SEQUENCE` để batch insert, keyset pagination, bảng tổng hợp cho dashboard.
- Outbox thay cho event trong bộ nhớ; metric và cảnh báo (Prometheus/Grafana).
- Đo trước khi tối ưu: load test để tìm nút thắt thật.

</details>

#### [ ] M06. Nếu làm lại dự án từ đầu, bạn sẽ làm khác điều gì? `[TB]`

<details><summary>Gợi ý trả lời</summary>

- Câu hỏi kiểm tra khả năng tự đánh giá. Trả lời thật từ trải nghiệm khi làm; ví dụ: viết test đồng thời sớm hơn, thiết kế state machine trước khi viết STP, dùng Outbox ngay từ đầu.
- Tránh trả lời "không có gì cần đổi".

</details>

