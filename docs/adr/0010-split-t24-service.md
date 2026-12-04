# ADR 0010 — Tách `t24-service` thành process riêng, DB riêng, giữ shared secret tĩnh

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-12-02 (buổi 75, hoàn thiện Sprint 8)
- **Bối cảnh liên quan:** architecture.md §3, §5.1, §7, §12; ADR 0001 (ranh giới Mock T24), ADR 0009 (thứ tự tách, packaging kép); master plan P1, P2, P5, P8; roadmap buổi 63–75 (Sprint 8)

## Bối cảnh

ADR 0009 chốt thứ tự tách là `t24-service` → `gateway` → `ingest-service` → `reporting-service`, vì ranh giới của Mock T24 đã sạch nhất repo: 0 phụ thuộc Maven ra ngoài, mọi truy cập chỉ qua `CoreBankingClient` (P1, ADR 0001). Buổi 69–74 thực hiện việc này theo bốn bước nhỏ:

- **Buổi 69:** dựng `t24-service` thành app Spring Boot tự chạy được (module Maven mới, đóng gói `mockt24`), DB riêng `t24db` (container `postgres-t24`, cổng 5433), migration `V1__t24_tables.sql` riêng. Lúc này `clearing-app` **vẫn còn** phụ thuộc Maven tới `mockt24` và gọi T24 cùng JVM — hai hệ chạy song song, chưa cắt.
- **Buổi 70:** cắt thật — `clearing-app/pom.xml` bỏ dependency `mockt24`; `clearing.t24.base-url` trỏ sang `http://localhost:8090/mock-t24/api`; migration `V10__drop_t24_schema.sql` dọn sạch schema `t24` cũ khỏi `clearing_in`; script `migrate-t24-db.ps1`/`.sh` chuyển dữ liệu dev; test tích hợp của `clearing-app` chuyển sang khởi chạy `t24-service` thật qua `T24TestServer` thay vì gọi thẳng `mockt24` trong cùng context.
- **Buổi 71:** đóng gói 2 process qua `docker compose --profile ms`; tách biến môi trường khóa nội bộ theo từng service (`T24_SERVICE_INTERNAL_KEY` ở `t24-service`, `T24_INTERNAL_KEY` ở `clearing-app` — cùng giá trị, là một shared secret); xác nhận `clearing-app` khởi động được dù `t24-service` chết (`ClearingAppStartupWithoutT24Test`).
- **Buổi 72:** kiểm chứng bằng lỗi mạng **thật** (Toxiproxy) giữa hai process, không còn dựa vào `SimulationConfigDto` giả lập trong cùng JVM (T30, T31).
- **Buổi 73:** health/readiness riêng cho từng process; `T24HealthIndicator` cho `clearing-app` biết `t24-service` còn sống mà không kéo `readiness` của chính nó xuống; đo lại baseline 1.000 điện trên hệ 2 tiến trình.
- **Buổi 74:** rà lại P1–P8 sau khi tách bằng mắt và bằng `ArchitectureTest` (R1–R7) — phát hiện và sửa một chỗ `CaseWorkflowService#update`/`#submit` còn gọi T24 **bên trong** transaction (vi phạm P2, có từ trước khi tách nhưng tách ra 2 process khiến độ trễ mạng lộ rõ hơn và buộc phải rà lại).

Hai câu hỏi kiến trúc cần chốt bằng ADR (ADR 0009 không trả lời, chỉ nói "tách `t24-service` ở Sprint 8"):

1. **Ranh giới dữ liệu khi tách:** mỗi service một DB logic hay vẫn một instance Postgres nhiều schema?
2. **Xác thực giữa hai service:** giữ shared secret tĩnh (`X-Internal-Key`, từ ADR 0001) hay đổi sang OAuth2 client credentials?

## Quyết định

### 1. `t24-service` có DB riêng (`t24db`), không chỉ là schema riêng trong cùng instance

`t24-service` sở hữu schema `t24` (nay là toàn bộ `t24db`): `accounts`, `ledger_entries`, cấu hình giả lập. `clearing-app` không bao giờ đọc/ghi DB này — mọi giao tiếp qua HTTP (`CoreBankingClient` → `HttpCoreBankingClient`, P1 giữ nguyên).

Khi chạy local (`docker compose --profile ms`) cho phép **hai container Postgres riêng** (`postgres` cho `clearing_in` : 5432, `postgres-t24` cho `t24db` : 5433) thay vì một instance nhiều schema — đúng tinh thần ADR 0009 Quyết định 7 ("một database logic", cho phép gom tài nguyên vật lý nhưng không gom bằng cách chia sẻ schema). Lý do chọn 2 container thay vì 1 instance 2 DB:

- Mô phỏng đúng thật hơn: T24 thật không bao giờ cùng instance DB với hệ clearing — tách container buộc code đi đúng đường HTTP ngay cả khi DB vật lý nằm cùng máy.
- `V10__drop_t24_schema.sql` xóa hẳn schema `t24` khỏi `clearing_in` — không để lại đường tắt nào cho code cũ lỡ tay đọc thẳng.
- Đổi tên biến kết nối (`PGC_T24` trong `infra/baseline/run-baseline.sh`) buộc mọi script đo đạc phải tường minh đang nói tới DB nào, tránh nhầm lẫn khi so sánh baseline trước/sau tách.

Hệ quả trực tiếp: đối soát TK TTTN (`SuspenseReconciliationService`) và baseline (`run-baseline.sh`) không còn `JOIN` được bằng một câu SQL giữa `clearing.incoming_payments` và `t24.ledger_entries` — phải gọi `CoreBankingClient.getBalance`/`listAccounts` qua HTTP (đã vậy từ buổi 19/§4 master plan, không đổi) hoặc, với script đo đạc ngoài ứng dụng, mở 2 kết nối JDBC riêng và so khớp theo mốc thời gian (`posted_at`) thay vì theo khóa ngoại.

### 2. Giữ shared secret tĩnh (`X-Internal-Key`), chưa đổi sang OAuth2 client credentials

`t24-service` tiếp tục xác thực `clearing-app` bằng header `X-Internal-Key` so khớp hằng số (constant-time, `InternalKeyAuthenticationFilter`, không đổi từ ADR 0001) — chỉ khác là từ buổi 71, hai phía đọc biến môi trường **tên khác nhau** (`T24_SERVICE_INTERNAL_KEY` ở `t24-service`, `T24_INTERNAL_KEY` ở `clearing-app`) dù giá trị bắt buộc phải khớp.

Lý do chưa đổi sang OAuth2 client credentials (clearing-app xin access token từ một authorization server, t24-service xác thực token đó):

- **Chỉ có một caller nội bộ.** `t24-service` không có khách hàng thứ hai cần phân quyền khác `clearing-app`. OAuth2 scope chỉ có giá trị khi cần phân biệt "ai được gọi cái gì" — ở đây không có gì để phân biệt.
- **Không cần tự xoay vòng secret.** Secret đổi tay bằng cách sửa biến môi trường ở cả hai phía cùng lúc (triển khai local/demo, không phải hệ chạy 24/7 nhiều người vận hành) — chưa tới ngưỡng cần tự động hoá.
- **Chi phí hạ tầng không tương xứng.** Dựng thêm một authorization server (hoặc dùng Spring Authorization Server) chỉ để bảo vệ một API nội bộ, một caller, chạy trong cùng mạng Docker/Render riêng tư, không lộ Internet công khai, là over-engineering so với mục tiêu học hệ phân tán của giai đoạn 2 (ADR 0009: "ưu tiên giá trị học và tính đúng đắn, không ưu tiên khả năng mở rộng").

Điều kiện để đổi lại quyết định này (ghi để không phải nghĩ lại từ đầu): xuất hiện caller nội bộ thứ hai cần quyền khác `clearing-app` (ví dụ `reporting-service` gọi thẳng `t24-service` để đọc số dư ở Sprint 11 — xem §12.2 architecture.md), hoặc secret cần xoay vòng tự động vì có nhiều người/máy nắm giữ.

### 3. Mỗi service một health/readiness riêng; health của bên gọi không bị kéo xuống vì bên phụ thuộc chết

`t24-service` bật `health.probes` chuẩn Spring Boot (`livenessState`/`readinessState`). `clearing-app` thêm `T24HealthIndicator` (bean tên `t24`) gọi `GET {t24-service gốc}/actuator/health` — **không** đặt indicator này trong group `readiness`, và trả `Status` tùy biến `T24_DOWN` thay vì `Status.DOWN` để `SimpleStatusAggregator` mặc định không kéo tổng trạng thái của `clearing-app` xuống. Lý do: phần lớn API của `clearing-app` (xem lịch sử điện, Dashboard, Báo cáo…) không gọi T24 — T24 chết không có nghĩa `clearing-app` hết khả năng phục vụ phần còn lại. Healthcheck của Docker Compose trỏ vào `/actuator/health/readiness` (chỉ phản ánh chính service đó sẵn sàng hay chưa), còn thẻ sức khỏe trên màn Monitoring (`MonitoringHealthService`, buổi 39) tiếp tục hiển thị trạng thái T24 riêng để Operator biết — hai mục đích khác nhau, không gộp chung một chỉ số.

## Phương án đã cân nhắc và loại

**Giữ một instance Postgres, hai schema, chỉ tách process.** Loại: không mô phỏng đúng việc T24 thật nằm ngoài tổ chức; không buộc code phải đi đúng đường HTTP (dễ tái phạm P1 nếu sau này có ai nối JDBC thẳng "cho nhanh"); và `docker-compose.system-test.yml` (buổi 67) đã chứng minh dựng 2 container Postgres không tốn thêm công sức đáng kể.

**OAuth2 client credentials ngay ở Sprint 8.** Loại vì lý do ở Quyết định 2 — chi phí không tương xứng với một caller nội bộ trong mạng tin cậy; để dành tới khi có caller thứ hai (Sprint 11, `reporting-service`) hoặc tới ADR riêng nếu quyết định sớm hơn.

**Gộp `T24_DOWN` vào `Status.DOWN` chuẩn.** Loại: sẽ kéo `/actuator/health` tổng (và nếu lỡ tay thêm vào group `readiness`) xuống DOWN, khiến Docker/orchestrator coi `clearing-app` "chưa sẵn sàng" chỉ vì một phụ thuộc ngoài không phản ánh đúng khả năng phục vụ của chính service.

## Hệ quả

**Tích cực**

- Ranh giới dữ liệu T24 không còn là quy ước ArchUnit đơn thuần (R1) mà là ranh giới vật lý thật — xóa `mockt24` khỏi classpath + xóa schema `t24` khỏi `clearing_in` (buổi 70) khiến việc "đi tắt" trở nên bất khả thi về mặt kỹ thuật, không chỉ bị cấm bằng review.
- Lỗi mạng giữa hai service giờ kiểm chứng được bằng công cụ thật (Toxiproxy, buổi 72) thay vì chỉ giả lập trong cùng JVM (`SimulationConfigDto`) — tăng độ tin cậy của T13/T24/T30/T31.
- `clearing-app` sống sót khi T24 chết (test `ClearingAppStartupWithoutT24Test`, buổi 71) và tự báo đúng trạng thái T24 mà không tự nhận mình "không sẵn sàng" (buổi 73) — đúng tinh thần health check phân tán.
- Buổi 74 rà lại P1–P8 sau tách bắt được một vi phạm P2 thật (`CaseWorkflowService`) — bằng chứng cụ thể cho thấy việc tách process (độ trễ mạng lộ rõ hơn) có giá trị phát hiện lỗi mà monolith cùng JVM che giấu.

**Cần lưu ý**

- Thông lượng và độ trễ xấu đi rõ rệt sau khi tách (`docs/baseline.md`: ~53.6 → ~22.3 điện/giây, p95 4.1s → 10.9s ở buổi 73) — đúng dự đoán của ADR 0009 (động cơ tách là học, không phải hiệu năng) nhưng cần nói rõ con số này khi trình bày dự án, không che giấu.
- Script đo đạc và đối soát ngoài ứng dụng (baseline, không phải code production) phải tự so khớp giữa hai kết nối JDBC theo mốc thời gian thay vì JOIN — thêm một chỗ có thể sai nếu đồng hồ hai container lệch; chấp nhận vì chỉ dùng để đo, không phải đường đi của tiền thật (đường đó luôn qua `CoreBankingClient`/HTTP, P8 giữ nguyên).
- Shared secret tĩnh là nợ kỹ thuật đã biết, không phải bị bỏ sót — điều kiện để trả nợ đã ghi ở Quyết định 2; không tự ý đổi khi chưa tới điều kiện đó.
- Khi `gateway` tách ở Sprint 9, cần xác nhận lại `T24HealthIndicator` vẫn gọi thẳng `t24-service` (không qua gateway) — gọi qua gateway cho một health check nội bộ là một lớp gián tiếp không cần thiết. *(Đã đúng sau Sprint 9: gateway chỉ định tuyến `/api/**`, không đứng trước `/mock-t24/api/**` hay `/actuator/**` của `t24-service` — ADR 0011.)*

## Bổ sung — buổi 81 (03/12/2026): caller nội bộ thứ hai

Điều kiện xem lại ở Quyết định 2 đã tới **sớm hơn dự kiến** (Sprint 10 thay vì Sprint 11): Simulator chuyển sang `ingest-service` (ADR 0012, câu hỏi Q1) mà vẫn cần `GET /mock-t24/api/admin/accounts` để chọn TK hợp lệ / khóa / đóng cho từng kịch bản. `ingest-service` thành caller nội bộ thứ hai của `t24-service`.

**Quyết định (người học đã chốt):** chưa đổi sang OAuth2 client credentials. Đổi từ **một** khóa dùng chung sang **mỗi caller một khóa riêng**:

- `t24-service` nhận một tập khóa, mỗi khóa gắn tên caller (ví dụ `clearing-core`, `ingest-service`). Request khớp khóa nào thì log và trace ghi tên caller đó.
- Mỗi caller chỉ giữ khóa của mình. Lộ khóa của `ingest-service` thì thu hồi đúng khóa đó, `clearing-core` không bị ảnh hưởng.
- Chưa phân quyền theo endpoint. `ingest-service` về nguyên tắc chỉ cần đọc danh sách TK, nhưng giới hạn quyền theo caller là bước tiếp theo: làm khi có caller cần quyền **khác hẳn**, hoặc khi giới hạn bằng khóa không đủ nữa — lúc đó mới cân nhắc OAuth2 với scope.

**Vì sao vẫn chưa OAuth2:** hai caller cùng nằm trong mạng tin cậy, cùng do một người vận hành. Rủi ro thực tế lúc này là "không biết ai gọi" và "lộ một khóa thì phải đổi ở mọi nơi" — khóa theo caller đã giải quyết cả hai, không cần dựng authorization server.

Thực hiện ở buổi 82 (cùng lúc dựng `ingest-service`). Điều kiện xem lại lần tới: `reporting-service` (Sprint 11) gọi `t24-service` để lấy số dư (§12.2), hoặc cần giới hạn endpoint theo caller.
