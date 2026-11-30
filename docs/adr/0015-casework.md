# ADR 0015 — Một khung hồ sơ (`work_cases`) cho ba menu, tách quy trình khỏi kết quả T24

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-19 (buổi 31, ghi lại quyết định đã triển khai từ buổi 23–26)
- **Bối cảnh liên quan:** master plan §5.7 (Hồ sơ xử lý), §6.0–§6.3 (Điện về / Treo / Cắt treo), §7.3 (DDL `work_cases`); architecture.md §1.4 (vì sao không tách `payment`/`stp`/`casework`); quy tắc M1–M9; nguyên tắc P3, P8

## Bối cảnh

Ba nghiệp vụ Điện về, Treo, Cắt treo đều là Maker–Checker trên một điện đã dừng ở hàng chờ: Maker nhận, sửa, gửi duyệt; Checker duyệt hoặc trả về; duyệt thì mới có bút toán T24. Nếu để mỗi menu tự có bảng và service riêng (như `manual_requests` ban đầu chỉ phục vụ Cắt treo), sẽ phải viết lại ba lần cùng một quy tắc:

- M1 (hồ sơ chỉ hệ thống tạo), M2 (mỗi điện tối đa 1 hồ sơ đang mở), M4 (optimistic lock chống sửa/duyệt trùng), M8 (claim nguyên tử) — đều là quy tắc chung, không phụ thuộc đây là Điện về hay Treo hay Cắt treo.
- Kết quả gọi T24 (thành công / lỗi / chưa rõ — `POSTED_SUCCESS`, `ERROR`, `POSTING_UNKNOWN`) không trùng với "quy trình duyệt tới đâu" (`ORIGINAL` → `PENDING` → `PROCESSING` → `AUTHORISED`). Hồ sơ đã *duyệt xong về mặt quy trình* (`AUTHORISED`) vẫn có thể *hạch toán lỗi* (`t24_status = ERROR`) và cần người xử lý tiếp (Monitoring, "chuyển xử lý lại") — hai trục này phải tách, nếu gộp vào một cột trạng thái thì không biểu diễn được trạng thái "đã duyệt nhưng lỗi, đang chờ Operator quyết định".
- Khi Operator "chuyển xử lý lại" một hồ sơ lỗi, lần làm lại có thể đổi TK đích → là một bút toán khác, cần `posting_ref` khác — nên phải là **hồ sơ mới**, không phải retry hồ sơ cũ. Hồ sơ cũ đóng lại và trỏ `superseded_by` sang hồ sơ mới để giữ lịch sử.

## Quyết định

1. Một bảng duy nhất `clearing.work_cases` (migration `V5`, buổi 23), phân biệt nghiệp vụ bằng cột `case_type` (`DIEN_VE` / `TREO` / `CAT_TREO`). Một package dùng chung `casework` (`CaseWorkflowService`, `CaseApprovalService`, `CaseQueryService`, `WorkCaseLedger`) chứa toàn bộ quy tắc M1–M9; ba package `holding`, `suspense` (và `repair` khi tới buổi 37) chỉ còn controller mỏng gọi vào `casework`, lọc theo `case_type` của menu mình. Từ buổi 31, phần controller còn trùng lặp giữa `holding`/`suspense` (toàn bộ thao tác trừ `/summary`) được gộp vào `casework.AbstractCaseController` — hai controller cụ thể chỉ khai báo `caseType()` và truy vấn tổng riêng của menu.
2. Hồ sơ có **hai trục trạng thái tách biệt**: `status` (quy trình duyệt — hệ thống/Maker/Checker điều khiển) và `t24_status` (kết quả hạch toán — do `PostingExecutor` ghi sau khi gọi T24, có thể vắng mặt vì chưa tới lượt hạch toán). `CHECK ((status = 'AUTHORISED') = (t24_status IS NOT NULL))` ép đúng cặp này ở DB: mọi hồ sơ `AUTHORISED` phải có kết quả, mọi hồ sơ chưa `AUTHORISED` thì chưa có kết quả.
3. Hồ sơ **chỉ do hệ thống tạo** (M1): trong cùng transaction với lần điện vào `REPAIR`/`HOLDING`/`SUSPENDED` (`WorkCaseLedger.ensureOpen`, nối vào `PaymentStateMachine.transition`), hoặc khi "chuyển xử lý lại". Không có API tạo hồ sơ bằng tay — tránh hồ sơ mồ côi không khớp trạng thái điện.
4. "Chuyển xử lý lại" một hồ sơ báo lỗi (`AUTHORISED` + `t24_status = ERROR`, chưa đóng) **đóng hồ sơ cũ và mở hồ sơ mới** (`superseded_by` trỏ sang hồ sơ mới), không tái dùng hồ sơ cũ. Hồ sơ mới có `posting_ref` mới theo `caseId` mới, nên vẫn giữ idempotent theo I1–I4 dù lần làm lại đổi TK đích. M7 chặn chuyển xử lý lại hồ sơ chưa chắc chắn chưa hạch toán (`PROCESSING`, kể cả khi điện đang `POSTING_UNKNOWN`) — chỉ hồ sơ `AUTHORISED` + `ERROR` mới được chuyển.

## Phương án đã cân nhắc và loại

**Mỗi menu một bảng, một service riêng (giữ nguyên hướng `manual_requests` ban đầu, nhân bản cho Điện về và Treo).**

Bị loại vì:
- M1–M9 phải viết và kiểm ba lần, dễ lệch nhau khi một menu sửa quy tắc mà quên sửa menu kia (ví dụ optimistic lock M4, hay unique index M2) — rủi ro cao hơn lợi ích "mỗi bảng đơn giản hơn".
- Monitoring cần nhìn xuyên cả ba hàng chờ (danh sách hồ sơ báo lỗi, chuyển xử lý lại) — có một bảng chung thì một truy vấn; ba bảng thì phải `UNION` hoặc gọi ba service.

**Gộp `status` và `t24_status` thành một cột trạng thái duy nhất (ví dụ thêm giá trị `AUTHORISED_ERROR`, `AUTHORISED_SUCCESS`).**

Bị loại vì:
- Quy trình duyệt (ai đang giữ, đã duyệt chưa) và kết quả hạch toán (T24 trả gì) thay đổi ở hai thời điểm khác nhau, do hai actor khác nhau (Checker vs `PostingExecutor` gọi T24 ngoài transaction, P2) — gộp một cột buộc phải suy ngược lại hai thông tin từ một giá trị enum, dễ sai khi thêm case mới (ví dụ `POSTING_UNKNOWN` không phải lỗi quy trình).
- CHECK constraint đơn giản (`(status = 'AUTHORISED') = (t24_status IS NOT NULL)`) không viết được nếu chỉ có một cột.

**Chuyển xử lý lại bằng cách retry trên chính hồ sơ cũ (reset `status` về `PENDING`, giữ nguyên `id`).**

Bị loại vì:
- Vi phạm P8 (mỗi lần tiền di chuyển là một bút toán có `posting_ref` riêng): nếu Maker đổi TK đích khi chuyển xử lý lại, bút toán mới dùng lại `posting_ref` cũ sẽ đụng kiểm tra idempotent của Mock T24 (coi là bút toán đã làm, không thực hiện lại) — tiền không bao giờ sang được TK mới.
- Mất lịch sử: không còn cách nào biết lần hạch toán lỗi đã xảy ra với hồ sơ nào, Checker nào duyệt, trước khi Operator can thiệp.

## Hệ quả

- Ba menu phụ thuộc một package `casework` dùng chung — đổi quy tắc M1–M9 chỉ sửa một chỗ, nhưng cũng có nghĩa lỗi ở `casework` ảnh hưởng cả ba menu; cần test của `casework` phủ đủ cả ba `case_type` (đã làm một phần ở T8–T11, T19–T22, T26; T10/T22 Treo, T11/T20/T19 Cắt treo).
- Một điện có thể có nhiều hồ sơ theo thời gian (hồ sơ cũ đóng, hồ sơ mới mở) nhưng tối đa 1 hồ sơ **đang mở** tại một thời điểm (M2, partial unique index) — truy vấn "lịch sử xử lý của một điện" phải đọc tất cả hồ sơ kể cả đã đóng, không chỉ hồ sơ đang mở (đã dùng ở `PaymentHistoryService`, buổi 29 phần bổ sung).
- Giai đoạn 2 tách `clearing-core`: `work_cases` không tách theo menu, đi cùng `clearing-core` nguyên khối — nếu sau này phải tách `repair`/`holding`/`suspense` thành service riêng, đây là chỗ khó nhất (một bảng, nhiều owner nghiệp vụ) và cần ADR riêng khi tới lúc đó.
