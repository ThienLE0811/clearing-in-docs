# ADR 0011 — API Gateway; JWT RS256 + JWKS, kiểm quyền ở cả gateway và service

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-12-03 (buổi 80, hoàn thiện Sprint 9; phần retry viết nháp ở buổi 78)
- **Bối cảnh liên quan:** architecture.md §3, §7, §8.5, §12; ADR 0002 (timeout bắt buộc inquiry), ADR 0009 (Strangler Fig, thứ tự tách), ADR 0010 (`t24-service`, khóa nội bộ tĩnh); master plan P5, P8, §5.6, §5.7 (M3, M4, M8), §6.0, §6.8, §10.1, §10.3; roadmap buổi 76–80 (Sprint 9); kịch bản T32, T33

## Bối cảnh

Sau Sprint 8 hệ thống có hai process (`clearing-app` :8080, `t24-service` :8090). Angular gọi thẳng `clearing-app`, và `clearing-app` tự làm mọi việc ở rìa: CORS, xác thực JWT HS256, phân quyền. ADR 0009 xếp `gateway` là service thứ hai cần tách, trước `ingest-service` và `reporting-service`. Lý do: khi có từ ba service trở lên, Angular không nên biết địa chỉ từng service. Các việc ở rìa (CORS, xác thực, giới hạn tốc độ, truyền trace) cũng không nên chép lại ở mỗi service.

Có ba câu hỏi cần chốt:

1. **Cổng vào:** Angular gọi qua đâu, và gateway gánh những việc gì?
2. **Token:** giữ HS256 hay đổi thuật toán? HS256 dùng **một secret chung** cho cả việc ký lẫn việc kiểm chữ ký. Muốn gateway (và sau này `ingest-service`, `reporting-service`) tự kiểm token thì mọi service phải giữ cùng secret đó. Khi ấy **bất kỳ service nào cũng ký được token giả** cho bất kỳ user nào, và lộ secret ở một service là lộ ở tất cả.
3. **Phân quyền đặt ở đâu:** gateway đã kiểm token rồi thì service có cần kiểm lại không?

Sprint 9 làm lần lượt: buổi 76 dựng `gateway`, buổi 77 chuyển sang RS256 + JWKS, buổi 78 thêm rate limit và retry ở rìa, buổi 79 viết T32 và chuyển system test sang đi qua gateway.

## Quyết định

### 1. `gateway` là cổng vào duy nhất cho Angular

Module Maven `gateway`: Spring Cloud Gateway 5.0.5 bản **WebFlux** (reactive), cổng 8000, không có DB, không phụ thuộc `common` hay `mockt24`. `common` thuộc stack servlet (MVC filter, JPA, Kafka), không chạy được trên runtime reactive của gateway.

| Việc | Ở đâu | Ghi chú |
|---|---|---|
| Định tuyến | Route `clearing-app` (`Path=/api/**`) và route `clearing-app-simulator` (`Path=/api/simulator/**`, `order: -1`) | Mọi nghiệp vụ vẫn nằm ở `clearing-core` (`clearing-app`), §12.1. `/mock-t24/api/**`, Swagger UI và `/actuator/**` của `clearing-app` **không** đi qua gateway |
| CORS | `spring.cloud.gateway.server.webflux.globalcors`, cùng cấu hình được Security dùng lại | **Dời hẳn** khỏi `clearing-app` (buổi 76). Nếu cả hai cùng đặt `Access-Control-Allow-Origin`, trình duyệt thấy hai giá trị và từ chối. Có `exposedHeaders: Content-Disposition, X-Correlation-Id` để Angular đọc được tên file Excel |
| `X-Correlation-Id` | `CorrelationIdGlobalFilter` (`WebFilter`, chạy trước Security) | Đọc header nếu Angular đã gửi, không có thì sinh UUID. Chuyển tiếp xuống `clearing-app`, trả lại trong header phản hồi và trong `ProblemDetail`, kể cả với 401 / 429 do gateway tự sinh ra |
| Timeout | `metadata.response-timeout` 30 s, `connect-timeout` 2 s theo từng route | 30 s đủ cho chặng hạch toán chờ T24 và cho báo cáo Excel streaming |
| Xác thực JWT | Quyết định 2 | |
| Rate limit | Quyết định 4 | |
| Retry | Quyết định 3 | |

Frontend chỉ đổi `apiBaseUrl` sang `http://localhost:8000` (`environment.development.ts`, commit frontend `e976afd`), không sửa gì khác.

### 2. JWT RS256 + JWKS; kiểm hai lớp — gateway xác thực, service xác thực lại và phân quyền

**Ký và công bố khóa (`clearing-app`, buổi 77):**

- `JwtTokenProvider` ký bằng **RS256**, khóa riêng của `activeKeyId`, và gắn `kid` vào header. Claim gồm `sub` = username, `roles`, `fullName`. Token sống 30 phút.
- `RsaKeyRing` giữ tập khóa từ `clearing.security.keys[]` (`kid`, `private-key-pem`, `public-key-pem`) và `active-key-id`. Nếu không cấu hình khóa nào, app tự sinh một cặp RSA-2048 tạm lúc khởi động.
- `GET /.well-known/jwks.json` (công khai) trả **khóa công khai của mọi khóa** trong tập, cả khóa cũ đang chờ token hết hạn.
- **Xoay khóa:** thêm khóa mới vào `keys`, trỏ `active-key-id` sang khóa mới, giữ khóa cũ (ít nhất phần công khai) trong `keys` thêm tối thiểu 30 phút (bằng TTL token), sau đó mới gỡ. Token cũ vẫn hợp lệ tới khi hết hạn, token mới ký bằng khóa mới. Gateway gặp `kid` chưa có trong bộ đệm thì tự tải lại JWKS.

**Lớp 1 — gateway (`SecurityConfig`, OAuth2 Resource Server WebFlux):**

- Kiểm chữ ký theo JWKS (`jwk-set-uri` = `{CLEARING_APP_URL}/.well-known/jwks.json`). Decoder chỉ nhận RS256, nên token HS256 hoặc `alg: none` bị từ chối.
- Kiểm `exp` (độ lệch đồng hồ mặc định 60 s).
- Công khai: `OPTIONS /**`, `POST /api/auth/login`, `/actuator/health/**` của chính gateway. Mọi đường khác phải có token.
- Token thiếu, sai chữ ký, sai nội dung, hết hạn → **401 ngay tại gateway**: `ProblemDetail` `code = UNAUTHORIZED`, kèm `correlationId` và header CORS. Request **không được chuyển xuống** `clearing-app`.
- Gateway **không phân quyền theo vai trò**: chỉ hỏi "token này có thật và còn hạn không", rồi chuyển nguyên `Authorization` xuống service.

**Lớp 2 — service (`clearing-app`, giữ nguyên từ giai đoạn 1):**

- `JwtAuthenticationFilter` kiểm **lại** chữ ký RS256 bằng chính `RsaKeyRing` (ép thuật toán RS256, chặn alg confusion) và `exp`.
- Filter chỉ lấy `sub`, rồi **nạp vai trò từ DB** qua `UserDetailsService`, không tin claim `roles` trong token. Nhờ vậy khóa user hay đổi vai trò có hiệu lực ngay ở request kế tiếp, không phải đợi token hết hạn.
- `@PreAuthorize` theo vai trò (master plan §6.0) → 403 `FORBIDDEN`. Các quy tắc nghiệp vụ M3 / G2 / TS3 (người duyệt ≠ người gửi duyệt) và M8 (chỉ người giữ hồ sơ được sửa) cũng nằm ở service.

**Vì sao service vẫn phải kiểm lại khi gateway đã kiểm:**

1. **Gateway không phải bức tường duy nhất.** `clearing-app` vẫn mở cổng 8080 trong mạng nội bộ: Docker network, Swagger UI, `/actuator`, và sau này `ingest-service` / `reporting-service` gọi sang. Kẻ vào được mạng nội bộ, hoặc một cấu hình route sai ở gateway (quên một path, sai thứ tự `order`), sẽ đi thẳng vào service. Nếu service tin mọi request "đã qua gateway" thì một lỗ hổng ở rìa thành lỗ hổng toàn hệ thống.
2. **Phân quyền cần dữ liệu nghiệp vụ.** "Ai được duyệt hồ sơ này" phụ thuộc người gửi duyệt (M3), người đang giữ hồ sơ (M8), trạng thái hồ sơ, đều nằm trong DB của `clearing-core`. Gateway không có và không nên có dữ liệu này. Kéo nó lên gateway là để gateway biết nghiệp vụ, đi ngược mục đích "gateway mỏng".
3. **Vai trò phải là dữ liệu sống.** Đọc vai trò từ claim trong token ở gateway thì người vừa bị thu hồi quyền vẫn dùng quyền cũ thêm tối đa 30 phút. Service đọc từ DB mỗi request nên không có độ trễ này.
4. **Chi phí thấp.** Kiểm chữ ký RS256 ở service chỉ là một phép tính khóa công khai, không gọi mạng. Nạp user từ DB là một câu truy vấn theo khóa chính, giữ nguyên như giai đoạn 1.

**Vì sao vẫn kiểm ở gateway khi service đã kiểm đủ:** gateway chặn token rác ngay ở rìa, trước khi tốn tài nguyên của service (kết nối, luồng, truy vấn DB nạp user). Rate limit theo người dùng (Quyết định 4) cũng cần biết token là thật, nếu không thì kẻ gửi tự bịa `sub` để có bucket mới. Thêm nữa, các service tách ra sau (`ingest-service`, `reporting-service`) có sẵn một lớp xác thực chung ở rìa, không phải mỗi service tự làm lại từ đầu mới có lớp đầu tiên.

### 3. Retry ở gateway: chỉ GET, chỉ khi lỗi kết nối

Route `/api/**` gắn filter `Retry` của Spring Cloud Gateway (`gateway/src/main/resources/application.yml`):

| Tham số | Giá trị | Ý nghĩa |
|---|---|---|
| `methods` | `GET` | Chỉ request đọc mới được gửi lại |
| `exceptions` | `java.io.IOException` | Chỉ lỗi ở tầng kết nối: không kết nối được, kết nối bị đóng trước khi có phản hồi (`ConnectException`, `PrematureCloseException`) |
| `series`, `statuses` | để trống | Không gửi lại khi `clearing-app` đã trả một mã HTTP, kể cả 5xx |
| `retries` | 2 | Tối đa 3 lần gọi |
| `backoff` | 50 ms → 200 ms, nhân 2 | Đủ để vượt qua lúc `clearing-app` vừa khởi động lại, không làm người dùng chờ lâu |

Timeout (`response-timeout` 30 s của route) **không** được gửi lại. Route Simulator (`/api/simulator/**`) không có `Retry`.

#### Vì sao chỉ GET

GET chỉ đọc. Gửi lại một GET không đổi gì ở hệ thống, nên khi chưa chắc lần gọi trước có tới nơi hay không, gửi lại là an toàn.

POST và PUT thì không như vậy. Ví dụ rõ nhất là **duyệt Cắt treo** (`POST /api/suspense/cases/{id}/approve`). Request này chạy trọn một chặng hạch toán (`CaseApprovalService.approve`):

1. TX1: kiểm hồ sơ đang `PENDING`, M3 (không tự duyệt), M4 (`version`); chuyển hồ sơ sang `PROCESSING`, sinh `posting_ref` `-C{caseId}` (Báo có) hoặc `-R{caseId}` (Trả lại).
2. Ngoài transaction: `PostingExecutor` gọi T24 hạch toán. Tiền rời TK TTTN.
3. TX ngắn: ghi kết quả, trả `CaseDto`.

Gateway mất kết nối khi đang chờ phản hồi **không có nghĩa là chưa duyệt**. Kết nối có thể đứt ở bước 3, khi tiền đã đi xong. Đây đúng là tình huống P5 ở tầng HTTP: *chưa rõ kết quả thì phải tra lại, không được gửi lại*. ADR 0002 chốt điều này cho lời gọi `clearing-app` → T24. Gateway gửi lại POST là phá đúng quy tắc đó, chỉ ở một tầng cao hơn.

Nếu gateway gửi lại lời duyệt:

- **Tiền vẫn không đi hai lần.** Lần thứ hai gặp hồ sơ đã `PROCESSING` hoặc `AUTHORISED` nên bị chặn ngay ở TX1 (`INVALID_CASE_STATE`), không tới T24. Dù có lọt xuống, T24 cũng chống trùng theo `posting_ref`. Các lớp bảo vệ tiền (P4, P8, §5.6) nằm ở service và DB, nên không phụ thuộc gateway có retry hay không.
- **Nhưng Checker nhận kết quả sai.** Lần 1 đã thành công, còn gateway lại trả về phản hồi của lần 2: `409 INVALID_CASE_STATE`. Checker tưởng duyệt hỏng, có thể báo lỗi hoặc thao tác lại trên một hồ sơ đã xong.
- **Với các POST không có khóa chống trùng, gửi lại sinh ra dữ liệu thật.** `POST /api/simulator/messages` mỗi lần tạo bản tin với `source_ref` mới, nên gửi lại là có thêm điện thật đi hết STP và T24. `POST .../approve-batch` mỗi lần tạo một lô mới. Lô thứ hai không làm sai tiền vì các dòng của nó bị `SKIPPED`, nhưng sinh ra một lô rác làm rối màn hình theo dõi.

Vì vậy, khi một POST gặp lỗi kết nối, gateway trả lỗi thẳng cho người dùng (5xx). Việc tra lại kết quả thật nằm ở nơi hiểu nghiệp vụ: người dùng tải lại hồ sơ, hoặc Operator xem màn Monitoring và bấm Inquiry khi điện đang `POSTING_UNKNOWN`. Gateway không biết một POST cụ thể có idempotent không, nên không được tự quyết thay.

#### Vì sao không gửi lại theo mã 5xx và khi timeout

- **503 từ `clearing-app`** (`T24_UNAVAILABLE`, `T24_CIRCUIT_OPEN`) nghĩa là T24 đang có sự cố. Lời gọi đọc tới T24 *đã* được Resilience4j `t24-read` retry bên trong `clearing-app`. Gateway retry thêm 2 lần thì một GET thành tối đa 3 × 3 = 9 lời gọi tới T24, đúng lúc T24 đang quá tải. Khi circuit breaker đang mở, retry lại vô ích vì kết quả vẫn là 503.
- **Timeout 30 s:** gửi lại thì người dùng có thể chờ tới 90 s. Request chậm thường là báo cáo Excel lớn, nên gửi lại chỉ làm `clearing-app` chạy cùng một truy vấn nặng nhiều lần.
- **Lỗi kết nối** thì khác: `clearing-app` đang khởi động lại, hoặc một kết nối trong pool đã bị đóng. Thử lại sau 50–200 ms thường thành công, và với GET thì không có rủi ro gì.

### 4. Rate limit Simulator ở gateway, Redis lỗi thì mở

Route riêng `clearing-app-simulator` (`/api/simulator/**`) gắn `RequestRateLimiter`:

- **Cách đếm:** `RedisRateLimiter`, token bucket chạy bằng Lua script trên Redis. Mỗi người dùng một bucket (`key-resolver: #{@principalNameKeyResolver}` = `sub` của token **đã được gateway xác thực**). Mặc định nạp 2 token/giây, dồn tối đa 10, mỗi request tốn 1 token. Chỉnh bằng `SIMULATOR_RATE_LIMIT_REPLENISH_RATE` / `SIMULATOR_RATE_LIMIT_BURST_CAPACITY`.
- **Vì sao chỉ Simulator:** mỗi request `/batches` sinh hàng loạt điện thật đi hết STP và T24. Bấm liên tục, hay một script lỗi, dội tải vào cả hệ thống. Các API khác chủ yếu là đọc hoặc thao tác Maker–Checker từng hồ sơ, đã có giới hạn tự nhiên theo người dùng.
- **Vượt ngưỡng:** filter bật `throw-on-limit`, rồi `RateLimitExceededHandler` đổi lỗi thành **429** `ProblemDetail` `code = TOO_MANY_REQUESTS` (master plan §10.1), kèm `Retry-After: 1` và `X-RateLimit-*`. Request bị chặn không tới `clearing-app`.
- **Redis lỗi thì mở (fail-open)**, cùng tinh thần L3: `RedisRateLimiter` bắt lỗi và cho request đi qua. Chặn cả Simulator chỉ vì Redis sập là tệ hơn tạm mất giới hạn tốc độ. Rate limit chỉ bảo vệ tải, không bảo vệ đúng sai dữ liệu (P4). `management.health.redis.enabled=false` để Redis không kéo health của gateway xuống DOWN.

## Phương án đã cân nhắc và loại

**Chỉ kiểm token và vai trò ở gateway, service tin header do gateway gắn (ví dụ `X-User`, `X-Roles`).** Loại. Ai gọi thẳng được service là giả được header. Phân quyền nghiệp vụ (M3, M8) vẫn phải ở service vì cần dữ liệu trong DB. Vai trò lấy từ token sẽ trễ tới 30 phút sau khi bị thu hồi. Xem bốn lý do ở Quyết định 2.

**Giữ HS256, chia sẻ secret cho gateway.** Loại. Mọi service giữ secret đều ký được token, nên một service bị chiếm là chiếm được danh tính của mọi user. Đổi secret buộc phải đổi đồng thời ở mọi nơi, và mọi token đang dùng mất hiệu lực cùng lúc, không xoay khóa êm được. RS256 tách đôi: chỉ `clearing-app` giữ khóa riêng để ký, các service khác chỉ cần khóa công khai lấy qua JWKS.

**Dựng authorization server riêng (Keycloak / Spring Authorization Server) làm nơi phát token.** Chưa làm. Đúng hướng cho hệ thống thật (SSO, refresh token, quản lý client), nhưng thêm một hệ thống nữa phải vận hành, trong khi chỉ có một ứng dụng phát token và một loại người dùng nội bộ. JWKS chuẩn RFC 7517 giúp đổi sau này dễ: gateway chỉ cần trỏ `jwk-set-uri` sang authorization server mới. Ghi ở K7 (architecture.md §10).

**Gateway servlet (Spring Cloud Gateway Server MVC) để dùng lại `common`.** Loại. Bản WebFlux là bản chính của Spring Cloud Gateway, có sẵn `RequestRateLimiter` (Redis reactive) và `Retry`. Gateway không cần gì từ `common` ngoài định dạng `ProblemDetail`, viết lại tay là đủ (`ProblemDetailResponses`).

**Đặt CORS ở cả gateway và service cho chắc.** Loại. Hai nơi cùng đặt `Access-Control-Allow-Origin` thì trình duyệt thấy hai giá trị và chặn request. CORS chỉ nên ở cổng mà trình duyệt gọi tới.

**Retry mọi method ở gateway, dựa vào idempotency của service.** Loại. Tiền đúng là không đi hai lần, nhưng người dùng nhận kết quả sai (409 cho một lần duyệt đã thành công). Các POST không có khóa chống trùng (Simulator, `approve-batch`) còn sinh thêm dữ liệu thật. Muốn retry POST an toàn thì mọi POST phải có `Idempotency-Key` và service phải lưu, rồi trả lại đúng phản hồi lần đầu. Đó là một tính năng riêng, chưa có nhu cầu.

**Retry GET theo cả mã 5xx (mặc định của filter `Retry`: series `SERVER_ERROR`).** Loại vì nhân tải lên T24 đang lỗi, như đã nêu ở Quyết định 3. Đây là cấu hình mặc định nên phải để trống `series` một cách tường minh.

**Không retry gì ở gateway.** Cũng chấp nhận được, nhưng bỏ phí một trường hợp an toàn và hay gặp: `clearing-app` khởi động lại khi deploy (Render, `docker compose`). Nếu không retry, Angular sẽ báo lỗi cho những màn hình chỉ đọc.

**Rate limit trong bộ nhớ gateway (Bucket4j local) thay vì Redis.** Loại. Chạy hai bản gateway thì mỗi bản đếm riêng, ngưỡng thật thành gấp đôi. Redis đã có sẵn từ Sprint 5.

## Hệ quả

**Tốt:**

- Angular chỉ biết một địa chỉ. Tách thêm `ingest-service` / `reporting-service` (Sprint 10–11) chỉ cần thêm route ở gateway, không sửa frontend.
- Không service nào ngoài `clearing-app` giữ bí mật ký token. Lộ cấu hình gateway không làm lộ khả năng ký token.
- Hai lớp độc lập: route sai ở gateway, hay ai đó gọi vòng vào cổng 8080, vẫn gặp xác thực và phân quyền đầy đủ ở service.
- Token rác bị chặn ở rìa, không tốn DB của `clearing-core`.

**Xấu / phải chấp nhận:**

- **Thêm một bước mạng và một điểm lỗi.** Gateway sập thì Angular không gọi được gì (xem *Nếu gateway sập* bên dưới). Mỗi request thêm một chặng mạng nội bộ.
- **Kiểm token hai lần.** Chấp nhận, vì chi phí nhỏ (Quyết định 2, lý do 4).
- **Khóa ký tạm khi không cấu hình.** Môi trường dev và `docker compose --profile ms` hiện không cấu hình `clearing.security.keys`, nên mỗi lần `clearing-app` khởi động lại là sinh khóa mới. Mọi token đang dùng thành không hợp lệ và người dùng phải đăng nhập lại. Môi trường thật phải cấu hình khóa PEM cố định (system test đã làm vậy, buổi 79).
- **`clearing-app` chết thì gateway trả 500 với thân lỗi mặc định của Spring Boot**, không phải `ProblemDetail` có `code` (thấy trong log của `GetOnlyRetryIntegrationTest`). Lẽ ra nên là 502 / 503 dạng `ProblemDetail`. Ghi thành nợ K14 (architecture.md §10).
- **Lỗi kết nối với POST hiện ra với người dùng dưới dạng 5xx.** Frontend cần thông báo "chưa rõ kết quả, vui lòng tải lại để kiểm tra" chứ không phải "thất bại". Hiện interceptor chung chỉ hiện `detail`, chưa có câu riêng cho trường hợp này.
- Thêm route hoặc service mới phải tự quyết retry cho từng route theo đúng Quyết định 3. Không chép nguyên filter `Retry` sang route có POST mà không xem lại.

**Nếu gateway sập:**

- Angular mất toàn bộ API, vì mọi menu đều đi qua gateway. Người dùng thấy lỗi kết nối, không thao tác được.
- **Tiền và dữ liệu không sai.** Gateway không giữ trạng thái, không có transaction, không gọi T24. `clearing-app` vẫn chạy bình thường: `RetryJob`, `RecoveryJob`, consumer Kafka vẫn xử lý điện, hàng chờ vẫn giữ nguyên.
- Request đang bay lúc gateway sập: GET thì tải lại là xong. POST duyệt thì rơi đúng vào tình huống "chưa rõ kết quả" của Quyết định 3. Người dùng tải lại hồ sơ để xem đã duyệt chưa. Nếu điện kẹt `POSTING_UNKNOWN` thì inquiry xử lý như mọi khi (P5, ADR 0002).
- Khắc phục: gateway không có trạng thái nên chỉ cần khởi động lại, hoặc chạy hai bản sau load balancer (rate limit đã ở Redis nên vẫn đếm chung).

## Kiểm chứng

| Điều kiểm | Test |
|---|---|
| Route `/api/**`, chuyển tiếp `Authorization`, `X-Correlation-Id` (giữ hoặc sinh mới) | `gateway/RouteToClearingAppIntegrationTest` |
| CORS ở gateway, kể cả với phản hồi 401 | `gateway/CorsIntegrationTest` |
| Thiếu token / sai chữ ký / hết hạn / HS256 → 401 tại gateway, **không** chuyển xuống service (WireMock không nhận request); xoay khóa: token khóa cũ và khóa mới đều hợp lệ | `gateway/JwtValidationIntegrationTest` |
| Ký RS256, JWKS, xoay và gỡ khóa | `clearing-app/JwtTokenProviderTest`, `JwksControllerTest`, `AuthControllerIntegrationTest` |
| **T32** hộp đen: 6 loại token sai → 401 cả qua gateway lẫn gọi thẳng `clearing-app`; đúng token sai vai trò → 403 từ service; claim `roles` giả trong token đúng chữ ký vẫn 403 | `system-tests/GatewaySecuritySystemTest` |
| **T33**: vượt ngưỡng Simulator → 429 `TOO_MANY_REQUESTS`, bucket theo người dùng, API khác không bị giới hạn; Redis lỗi → fail-open | `gateway/SimulatorRateLimitIntegrationTest`, `RateLimitRedisDownIntegrationTest` |
| Retry chỉ GET + lỗi kết nối; GET 503 không retry; POST duyệt không bao giờ gửi lại | `gateway/GetOnlyRetryIntegrationTest` |
| Mọi system test nghiệp vụ (T1, T2, T11, T13, T19, T24, T25, T44) chạy qua gateway | `./mvnw -f system-tests/pom.xml test` — 18/18 xanh (buổi 79) |
