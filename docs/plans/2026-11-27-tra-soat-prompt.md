# Prompt triển khai — Tra soát điện đã hạch toán (master plan v4.2 §6.10, migration V8)

> Bản giao việc cho một agent Claude Code khác. Mở phiên ở **thư mục làm việc `D:\works\clearing-in\`** (không mở trong từng repo), vì việc này sửa cả backend lẫn frontend. Dán nguyên phần dưới đường kẻ làm prompt.
>
> Viết ngày 27/11/2026. Đặc tả đã được người học duyệt và ghi vào tài liệu. Agent **không** được đổi thiết kế; thấy chỗ nào chưa rõ hoặc mâu thuẫn thì dừng lại và hỏi.

---

## Nhiệm vụ

Triển khai tính năng **Tra soát** cho điện đã hạch toán thành công (`POSTED_SUCCESS`), gồm backend (migration V8, package `investigation`, API, test) và frontend (khối *Tra soát* trong chi tiết điện). Đặc tả **đã chốt** nằm trong tài liệu. Việc của bạn là code đúng đặc tả, **không sửa tài liệu** trừ khi phát hiện tài liệu sai. Khi ấy, báo ra và hỏi trước khi sửa.

Việc này **không** thuộc bảng "tự làm" ở `CLAUDE.md` §4, và người học đã yêu cầu AI viết, nên bạn viết code hoàn chỉnh. Vẫn giải thích ngắn các khái niệm mới để người học review được.

## Đọc trước (đúng các mục này, đừng đọc hết tài liệu)

1. `CLAUDE.md` (thư mục làm việc), `clearing-in-code/clearing-in-backend/CLAUDE.md`, `clearing-in-code/clearing-in-frontend/CLAUDE.md`.
2. `docs/incoming_payment_master_plan.md`:
   - **§6.10** (toàn bộ): vòng đời, quy tắc TS1–TS7, bảng thao tác và vai trò, mô tả màn hình.
   - §6.0: đoạn "Tra soát không phải menu".
   - §7.3: DDL `clearing.payment_investigations`, comment `event_type` của `payment_events`.
   - §7.2: dòng `V8__payment_investigations.sql`.
   - §8: 5 dòng API "Tra soát" và 3 dòng ma trận phân quyền.
   - §9.2: package `investigation` và chiều phụ thuộc.
   - §10.1: bảng mã lỗi Tra soát.
   - §10.6: nhãn trạng thái tra soát và nhãn event.
   - §11.2: T49, T50, T51 và 2 dòng "—" bên dưới.
3. `docs/adr/0016-payment-investigations.md`.
4. `docs/architecture.md` §4: quy tắc **R6**, dòng `InvestigationService`.

## Ràng buộc bắt buộc

- **Nhánh:** việc này ngoài Sprint 5, nên làm trên `main` ở **cả hai repo**. Chạy `git branch --show-current` ở từng repo trước khi sửa. Không phải `main` thì dừng lại và hỏi. Không merge, không push, không gắn tag.
- **P2, P8:** package `investigation` **không** import `stp`, `casework`, `corebanking`, `mockt24`. Không gọi T24, không đổi `status` điện, không sinh bút toán.
- **P3:** không gọi `PaymentStateMachine.transition`. Ghi event qua một method mới trong `payment`, theo đúng mẫu `PaymentStateMachine.recordInquiry`: `from_status = to_status = payment.getStatus()`, `detail` có `leg`, `postingRef`, `investigationId` cùng các khóa riêng (`resubmit`, `note`). Package `investigation` **không** tự insert vào `payment_events`.
- **P4:** service kiểm TS2 trước, nhưng chốt cuối là partial unique index. Bắt `DataIntegrityViolationException` của `uq_one_open_investigation_per_payment` và trả 409 `INVESTIGATION_OPEN_EXISTS`, **không** để lọt thành 500. Xem cách mã `OPEN_CASE_EXISTS` đang được ánh xạ để làm cùng kiểu.
- **P7:** thời điểm dùng `Instant` lấy từ `Clock` được inject. Không gọi `Instant.now()`.
- **TS4 (khóa optimistic):** so **tường minh** `version` client gửi với `version` đã nạp, sai thì ném lỗi dẫn tới 409 `CONCURRENT_MODIFICATION`. Đừng chỉ gán `version` vào entity managed (đó là lỗi B6 đã gặp). Mẫu có sẵn: `ParameterChangeService.assertVersion`. Response sau thao tác phải trả `version` **mới**: `flush()` trước khi dựng DTO (bài học B7).
- **Giữ nguyên** `work_cases`, M1–M9, Monitoring, duyệt theo lô. Không sửa các phần này.
- **Commit:** message **không** có dòng `Co-Authored-By` (người học đã yêu cầu). Backend và frontend commit riêng ở repo của mình. Theo quy ước message hiện có (`feat(...)`, tiếng Anh, xem `git log`).

## Phần 1 — Backend (`clearing-in-code/clearing-in-backend/`)

1. **Migration** `src/main/resources/db/migration/V8__payment_investigations.sql`: chép **đúng** DDL ở master plan §7.3 (bảng, mọi CHECK, `uq_one_open_investigation_per_payment`, `idx_inv_payment`). Không seed.
2. **Package `com.learning.clearingin.investigation`**:
   - `InvestigationStatus` (enum `PENDING`, `RETURNED`, `APPROVED`, `DELETED`).
   - Entity `PaymentInvestigation` (`@Version`). Đổi trạng thái chỉ qua mutator có kiểm trạng thái: `resubmit(...)`, `approve(...)`, `returnToMaker(...)`, `delete(...)`. Sai trạng thái thì ném lỗi dẫn tới 409 `INVALID_INVESTIGATION_STATE` (TS5). `resubmit` xóa trắng `checker_id`, `checker_note`, `decided_at`.
   - `PaymentInvestigationRepository`.
   - `InvestigationService`: mỗi thao tác một `@Transactional` ngắn.
     - `create(paymentId, request, makerId)`: TS1, TS2.
     - `resubmit(id, request, makerId)`: TS4, TS5.
     - `approve(id, version, checkerId)` và `returnToMaker(id, version, note, checkerId)`: TS3, TS4, TS5.
     - `delete(id, version, makerId)`.
     - `list(paymentId)`.
     - Mỗi thao tác ghi đúng 1 event `INVESTIGATION_*` (TS7).
   - `InvestigationController`: 5 endpoint ở §8, `@PreAuthorize` đúng ma trận quyền (đọc: mọi user đã đăng nhập; lập / gửi lại / xóa: `MAKER`; duyệt / trả về: `CHECKER`). Lấy user hiện tại theo cách các controller hiện có đang làm.
   - DTO: `CreateInvestigationRequest {content, treasuryCode, unitCode}`, `ResubmitInvestigationRequest {…, version}`, `ApproveInvestigationRequest {version}`, `ReturnInvestigationRequest {version, note}` (`note` `@NotBlank`), `DeleteInvestigationRequest {version}`, `InvestigationDto` (trường như §8). Bean Validation theo TS6: `content` `@NotBlank @Size(max=500)` (trim hai đầu trước khi lưu), `treasuryCode` `@Pattern("^[0-9]{4}$")`, `unitCode` `@Pattern("^[A-Z0-9]{1,20}$")`. Username của maker / checker / người xóa nạp **một câu cho cả danh sách** (xem `CaseDtoAssembler` làm thế nào), không N+1.
3. **`payment`**: thêm vào `PaymentStateMachine` method ghi event tra soát, kèm javadoc giải thích vì sao không qua `transition`, giống `recordInquiry`.
4. **`common`**: thêm 4 mã vào `ErrorCode`: `INVESTIGATION_NOT_FOUND` (404), `INVESTIGATION_NOT_ALLOWED` (409), `INVESTIGATION_OPEN_EXISTS` (409), `INVALID_INVESTIGATION_STATE` (409). Ánh xạ trong `GlobalExceptionHandler` theo cách đang làm với các mã khác.
5. **`ArchitectureTest`**: thêm rule R6: lớp trong `..investigation..` không phụ thuộc `..stp..`, `..casework..`, `..corebanking..`, `..mockt24..`.
6. **Test** (Testcontainers như các integration test hiện có; tạo điện `POSTED_SUCCESS` bằng cách bắn Simulator kịch bản `VALID` rồi chờ STP, xem `RepairControllerIntegrationTest` / `HoldingControllerIntegrationTest`):
   - `InvestigationControllerIntegrationTest`: T49 (a)(b)(c), T50 (a)(b)(c), T51 (a)(b)(c), các ca `400 VALIDATION_ERROR`, ma trận `403`. Đặt `@DisplayName` có mã kịch bản. T49(a) phải kiểm **số dòng `t24.ledger_entries` không đổi** và điện vẫn `POSTED_SUCCESS`. Kiểm bằng API Mock T24 hoặc `JdbcTemplate` trong test, theo cách test hiện có đang kiểm bút toán. T50(c) dùng 2 luồng đồng thời (`CountDownLatch`), kỳ vọng đúng 1 `201` và 1 `409`.
   - Unit test cho mutator của entity (chuyển trạng thái hợp lệ / không hợp lệ).
7. **Chạy** `./mvnw test` toàn bộ (cần Docker, `infra/docker-compose.yml --profile core`). Mọi test phải xanh, kể cả `ArchitectureTest`. Ghi số test trước / sau. Không chạy được thì nói rõ là chưa chạy, đừng báo "xong".
8. README backend: thêm một mục ngắn "Tra soát (V8)" và cập nhật số test ở phần Kiểm thử.

## Phần 2 — Frontend (`clearing-in-code/clearing-in-frontend/`)

Làm sau khi backend xanh. Đọc DTO thật ở backend vừa viết để đặt interface TypeScript cho khớp.

1. `core/investigation.models.ts`: `InvestigationStatus`, `Investigation` (khớp `InvestigationDto`), các request.
2. `core/investigation-api.ts` (`InvestigationApi`, `providedIn: 'root'`, URL từ `environment.apiBaseUrl`): `list(paymentId)`, `create(paymentId, req)`, `resubmit(id, req)`, `approve(id, version)`, `returnToMaker(id, version, note)`, `delete(id, version)`. Kèm `investigation-api.spec.ts` (theo mẫu `parameter-api.spec.ts`).
3. Component mới `shared/payment-detail/investigation-panel/` (standalone, `OnPush`, signal). Input là `paymentId` cùng một output báo đã thay đổi, để `PaymentDetail` tải lại dòng thời gian.
   - Bố cục theo mẫu (master plan §6.10 "Màn hình"):
     - Dòng 1: *Nội dung tra soát* trải hết chiều ngang (`textarea`, `maxlength` 500).
     - Dòng 2: *Mã KBNN 4 số*, *Mã đơn vị*, *Inputer: user - dd/MM/yyyy HH:mm:ss*, *Authoriser: user - thời điểm* (giờ VN, dùng pipe `instant` có sẵn).
     - Dòng 3: nút canh phải *Gửi duyệt TS* / *Duyệt TS* / *Trả về TS* / *Xóa TS*, *Xóa TS* kiểu `nzDanger` có xác nhận.
   - Ô nhập có nền giống ô dữ liệu hạch toán trong `payment-detail.scss`. Màu chỉ lấy từ biến trong `src/theme.scss`; thiếu biến thì thêm vào đó, không viết cứng mã màu. Control bo góc và có viền xám theo mục 1c của `theme.scss`.
   - Chọn bản ghi hiển thị:
     - Có tra soát đang mở (`PENDING` / `RETURNED`) thì hiện bản đó.
     - Không có: MAKER thấy form trống để lập mới. Các vai trò khác thấy bản `APPROVED` gần nhất (chỉ đọc) hoặc "Chưa có tra soát".
   - Tag trạng thái cạnh tiêu đề khối (nhãn / màu theo §10.6). `RETURNED` thì hiện ghi chú trả về của Checker. Có từ 2 tra soát trở lên thì thêm bảng nhỏ *Lịch sử tra soát* (kiểu `mini-table` có sẵn).
   - Nút theo vai trò (`AuthService.hasAnyRole`, `user().id`):
     - *Gửi duyệt TS*: MAKER. Lập mới khi không có tra soát mở; gửi lại kèm `version` khi có.
     - *Duyệt TS* / *Trả về TS*: CHECKER, khi `PENDING`. Nếu `user().id === makerId` thì khóa nút kèm tooltip, nhưng vẫn để backend chặn 403.
     - *Trả về TS*: mở modal bắt buộc ghi chú.
     - *Xóa TS*: MAKER, khi đang mở.
   - Validate phía client giống TS6. Mã đơn vị tự chuyển chữ hoa khi nhập. Backend vẫn là nơi quyết định.
   - Sau mỗi thao tác thành công: tải lại danh sách và phát output để `PaymentDetail` gọi `reload()` dòng thời gian. Gặp 409 `CONCURRENT_MODIFICATION` / `INVALID_INVESTIGATION_STATE` / `INVESTIGATION_OPEN_EXISTS` thì tải lại danh sách (thông báo lỗi đã do `error.interceptor` hiện).
4. `PaymentDetail` (`shared/payment-detail/`):
   - Thêm khối *Tra soát* **cuối cùng**, sau phần *Bản tin gốc / Dòng thời gian*, chỉ khi `payment().status === 'POSTED_SUCCESS'`.
   - Thêm 4 nhãn event vào `EVENT_TYPE_LABELS` theo §10.6. `INVESTIGATION_SUBMITTED` có `detail.resubmit` thì ghi *Gửi lại tra soát*.
   - Khối tự hiện ở drawer *Tra cứu điện* và các drawer Điện về lỗi / Treo / Cắt treo, vì đều dùng `PaymentDetail`. Không sửa từng drawer.
5. Test: `investigation-panel.spec.ts` gồm:
   - Chọn đúng bản ghi hiển thị theo từng tình huống.
   - Nút hiện / khóa đúng theo vai trò và trạng thái.
   - Gửi lại có gửi `version`.
   - Trả về không có ghi chú thì không gọi API.
   - Lỗi 409 thì tải lại.

   Bổ sung `payment-detail.spec.ts`: khối chỉ hiện khi `POSTED_SUCCESS`.
6. Chạy `npm test -- --watch=false` và `npm run build` (không cảnh báo, kể cả ngân sách kích thước style). Ghi số test trước / sau.
7. Thử trên trình duyệt với backend local (`npm start`, backend `:8080`):
   - `maker01` lập tra soát.
   - `checker01` trả về.
   - `maker01` sửa và gửi lại.
   - `checker01` duyệt.
   - `lead01` tự duyệt thì nhận 403.
   - Kiểm ở cả drawer *Tra cứu điện* và một drawer Treo của điện đã `POSTED_SUCCESS`, ở độ rộng 1440px và khoảng 1100px.

   Nếu không thử được trên trình duyệt thì nói rõ.
8. Cập nhật `clearing-in-frontend/CLAUDE.md` §3: một gạch đầu dòng ngắn về khối tra soát (file, API, khối nằm cuối `PaymentDetail`).

## Xong khi

- `./mvnw test` toàn bộ xanh, có T49–T51 và rule R6. Frontend `ng test` xanh, `ng build` không cảnh báo.
- Đã thử luồng lập → trả về → gửi lại → duyệt trên UI. Điện vẫn `POSTED_SUCCESS`, không có bút toán mới.
- Hai commit (backend, frontend) trên `main`, không có dòng `Co-Authored-By`, chưa push.

## Báo cáo cuối cho người học (tiếng Việt)

- Danh sách file đã thêm / sửa ở từng repo, và hash commit.
- Kết quả test (số trước → sau), và việc nào **chưa** chạy được, kèm lý do.
- Giả định đã đặt và điểm nào lệch đặc tả (nếu có). Mọi chỗ lệch phải được hỏi trước, không tự chọn.
- Đề nghị người học cập nhật `CLAUDE.md` §7 (mục "Đang dở") bằng một dòng về tra soát.
