# ADR 0003 — Hàng chờ Treo & Cắt treo: Hạch toán khi Checker duyệt, posting_ref theo hồ sơ, duyệt bằng 2 transaction

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2027-01-14 (buổi 32)
- **Bối cảnh liên quan:** master plan §5.6 (chặng hạch toán và định tuyến lỗi), §5.7 (hồ sơ xử lý), §6.1–§6.3 (hàng chờ Treo & Cắt treo), §7.3 (bảng `work_cases`); architecture.md §6.1 (14 luồng chạy), §6.4 (L1–L7); các nguyên tắc P2, P3, P8; các bất biến I1–I4; quy tắc Maker–Checker M1–M9; các kịch bản test T4, T8–T11, T19–T22, T26.

## Bối cảnh

Trong hệ thống xử lý điện thanh toán đến (Clearing In), khi một điện không thể hạch toán thẳng (STP) do thông tin tài khoản người hưởng có sai sót (sai tên, tài khoản bị khóa, tài khoản đã đóng hoặc không tìm thấy tài khoản — kịch bản T4), điện được chuyển vào hàng chờ **Treo** (`HOLDING`). Sau đó, nếu điện tiếp tục được chuyển vào tài khoản tiền treo chờ xử lý (TK TTTN), điện vào trạng thái **Cắt treo** (`SUSPENDED`).

Để vận hành an toàn và tuân thủ các chuẩn mực kế toán ngân hàng cũng như phòng chống rủi ro gian lận, cần đưa ra 3 quyết định kiến trúc then chốt:
1. **Thời điểm hạch toán của hàng chờ Treo:** Khi điện vào Treo, tiền nằm ở đâu? Maker hay Checker là người quyết định tiền đi đâu?
2. **Quy tắc sinh mã tham chiếu hạch toán (`posting_ref`):** Vì sao mã bút toán hạch toán phải gắn liền với từng hồ sơ xử lý (`caseId`), thay vì dùng chung mã điện ban đầu (`source_ref` hoặc `{ref}`)?
3. **Mô hình giao dịch (Transaction boundary) khi duyệt hồ sơ:** Vì sao thao tác duyệt của Checker bắt buộc phải tách thành 2 database transaction ngắn bọc quanh một lời gọi Core Banking (T24) bên ngoài transaction?

## Quyết định

### 1. Treo là hàng chờ chưa hạch toán — Tiền giữ nguyên ở Nostro, Checker mới quyết định tiền đi đâu
- **Tiền không tự động hạch toán khi vào Treo:** Khi điện chuyển sang `HOLDING`, tuyệt đối **không sinh bất kỳ bút toán nào** trên T24 (kịch bản T4). Tiền của giao dịch vẫn nằm nguyên vẹn tại tài khoản Nostro của kênh thanh toán (tuân thủ nguyên tắc P8).
- **Phân định thẩm quyền Maker – Checker:**
  - **Maker** chỉ là người rà soát chứng từ, phân tích nguyên nhân lỗi và **đề xuất phương án** (hướng xử lý): Ghi Có vào tài khoản khách hàng hợp lệ, hoặc Chuyển vào TK TTTN để giữ tiền tra soát sau. Maker không có thẩm quyền tài chính để dịch chuyển tiền.
  - **Checker** (người kiểm soát độc lập, tuân thủ nguyên tắc 4 mắt M3) là người duy nhất có thẩm quyền phê chuẩn phương án. Chỉ đến khi Checker bấm **Duyệt**, hệ thống mới thực sự kích hoạt bút toán di chuyển tiền:
    - Nếu duyệt phương án *Ghi Có TK KH*: chạy chặng `HOLD` (Nợ Nostro / Có TK KH), tiền đi thẳng vào tài khoản khách hàng, điện sang `POSTED_SUCCESS`. Tránh được việc hạch toán trung gian qua TK TTTN rồi lại cắt treo, tiết kiệm chi phí và thời gian hạch toán.
    - Nếu duyệt phương án *Chuyển vào TK TTTN*: chạy chặng `HOLD` (Nợ Nostro / Có TK TTTN), tiền vào TK TTTN, điện sang `SUSPENDED` và hệ thống tự động sinh hồ sơ Cắt treo (`CAT_TREO`) để theo dõi tiếp.
- **Lợi ích:** Tránh việc hạch toán vội vã vào TK TTTN rồi phải làm bút toán đảo (reversal) phức tạp nếu sai sót nhỏ có thể khắc phục ngay; đảm bảo mọi dịch chuyển tiền tệ trên sổ cái T24 đều có sự phê duyệt của cấp kiểm soát (Checker).

### 2. Mỗi lần duyệt sinh một `posting_ref` riêng theo hồ sơ (`{ref}-H{caseId}`, `{ref}-C{caseId}`, `{ref}-R{caseId}`)
- **Tuân thủ P8 & Đảm bảo Idempotency của Core Banking:** Nguyên tắc P8 quy định mỗi lần tiền di chuyển là một bút toán có `posting_ref` riêng biệt.
  - Chặng Treo: `{ref}-H{caseId}`
  - Chặng Cắt treo – Báo có: `{ref}-C{caseId}`
  - Chặng Cắt treo – Trả lại: `{ref}-R{caseId}`
- **Chống xung đột khi "Chuyển xử lý lại":**
  - Giả sử hồ sơ duyệt lần đầu gặp lỗi từ T24 (ví dụ tài khoản đích bị phong tỏa `ACC_LOCKED` sau khi gửi duyệt — kịch bản T21), hồ sơ kết thúc ở `AUTHORISED` + `ERROR`.
  - Khi Operator bấm "Chuyển xử lý lại", hệ thống đóng hồ sơ cũ và mở hồ sơ mới với `caseId` mới (ADR 0015). Maker có thể cập nhật tài khoản đích mới.
  - Nếu tái sử dụng `posting_ref` cũ (chỉ theo mã điện), Core Banking (Mock T24 / T24 thật) với cơ chế chống trùng lặp (Idempotent Check) sẽ từ chối hoặc trả về kết quả cũ mà không thực hiện chuyển tiền vào tài khoản đích mới.
  - Với `posting_ref` gắn theo `caseId`, mỗi lần duyệt là một bút toán độc lập, đảm bảo Core Banking hạch toán chính xác mà vẫn bảo vệ chống trùng lặp (nếu cùng một yêu cầu duyệt bị retry).
- **Thỏa mãn các bất biến I1–I4 và phục vụ kiểm toán:**
  - **I1:** Mỗi hồ sơ xử lý chỉ có tối đa 1 bút toán T24 thành công.
  - **I2:** Tổng số tiền các bút toán Cắt treo luôn bằng số tiền đã vào TK TTTN.
  - **I3:** Mỗi điện chỉ có tối đa 1 bút toán hoàn tất cuối cùng (Ghi Có KH hoặc Trả lại).
  - Phục vụ truy vết kiểm toán (Audit Trail) rõ ràng giữa bảng kê hạch toán của T24 và từng hồ sơ xử lý của Maker/Checker trong `work_cases`.

### 3. Quy trình duyệt thực hiện bằng mô hình 2 Transaction (TX-a và TX-b)
Tuân thủ nghiêm ngặt nguyên tắc **P2: "Không gọi T24 bên trong `@Transactional`"**:
- **TX-a (Chuẩn bị & Chốt phiên duyệt - ngắn gọn):**
  - Thực hiện trong `@Transactional` ngắn hạn:
    - Kiểm tra optimistic locking theo `version` (M4, T8).
    - Kiểm tra quy tắc 4 mắt M3: Checker không được là người gửi duyệt (T9).
    - Cập nhật hồ sơ `work_cases`: `status = PROCESSING`.
    - Sinh `current_posting_ref` tương ứng theo chặng và `caseId`.
    - Cập nhật điện `incoming_payments`: `status = PROCESSING`, gán `posting_leg` và `current_posting_ref`, sao chép tài khoản đích sang điện.
    - Ghi bản ghi `payment_events` (`STATUS_CHANGED`).
  - **Commit ngay lập tức** để giải phóng database connection và nhả khóa trên hàng bảng.
- **Ngoài Transaction (Thực hiện hạch toán T24):**
  - Gọi HTTP sang Core Banking (`CoreBankingClient.post`) thông qua `PostingExecutor`.
  - Nếu cuộc gọi kéo dài, gặp độ trễ mạng hoặc timeout, database connection của hệ thống không bị giữ chặt. Ngăn ngừa triệt để cạn kiệt Connection Pool (HikariCP) và loại trừ nguy cơ deadlock giữa các luồng đồng thời (kịch bản T26).
  - Trước khi gọi T24, thực hiện re-validation tài khoản đích bằng `getAccount` (M5).
- **TX-b (Ghi nhận kết quả hạch toán - ngắn gọn):**
  - Mở transaction ngắn thứ 2 sau khi có kết quả từ T24:
    - Ánh xạ kết quả T24 qua `LegResultMapper` sang trạng thái tương ứng của điện (`POSTED_SUCCESS`, `SUSPENDED`, `RETURNED`, hoặc về lại `HOLDING` nếu lỗi).
    - Cập nhật hồ sơ `work_cases`: `status = AUTHORISED`, `t24_status = SUCCESS` hoặc `ERROR`, cập nhật `authorised_by`, `authorised_at`, `closed_at`.
    - Nếu chặng `HOLD` vào TK TTTN thành công: lưu `suspense_t24_ref`, và gọi `WorkCaseLedger.ensureOpen` tự động mở 1 hồ sơ `CAT_TREO` mới ở trạng thái `ORIGINAL`.
    - Ghi bản ghi `payment_events`.
  - Commit transaction thứ 2.

## Phương án đã cân nhắc và loại

### 1. Hạch toán ngay vào TK TTTN khi điện bị lỗi ở bước STP (Treo = đã vào TTTN)
- **Bị loại vì:**
  - Vi phạm nguyên tắc phân định thẩm quyền: Hệ thống tự động chuyển dịch tài sản của ngân hàng/khách hàng mà không có sự kiểm soát của con người khi thông tin người hưởng chưa rõ ràng.
  - Đa số trường hợp Treo do sai lệch nhỏ (ví dụ sai sót dấu tên, thiếu chi nhánh) có thể được Maker/Checker tra soát và ghi Có trực tiếp vào tài khoản khách hàng. Nếu đã vào TK TTTN thì buộc phải cắt treo, phát sinh gấp đôi bút toán hạch toán trên Core Banking và làm chậm thời gian nhận tiền của khách hàng.

### 2. Dùng chung mã bút toán `posting_ref = {source_ref}` hoặc `{ref}-H` cho mọi lần duyệt
- **Bị loại vì:**
  - Vi phạm nguyên tắc P8.
  - Khi Maker sửa lại thông tin hoặc Operator "Chuyển xử lý lại" sau một lần hạch toán thất bại, việc tái sử dụng `posting_ref` sẽ bị Core Banking chặn trùng lặp (Idempotent), khiến không thể hạch toán cho tài khoản đã được chỉnh sửa.
  - Không thể phân biệt được bút toán trên sao kê T24 thuộc về lần xử lý nào của hồ sơ nào.

### 3. Bọc toàn bộ quá trình Duyệt và Gọi T24 trong 1 Transaction duy nhất
- **Bị loại vì:**
  - Vi phạm nghiêm trọng nguyên tắc P2.
  - Khi T24 phản hồi chậm hoặc timeout, connection DB bị giữ lâu làm nghẽn pool.
  - Dễ dẫn đến deadlock khi có tải cao hoặc nhiều luồng xử lý đồng thời trên cùng tài khoản Nostro/TTTN (kịch bản T26).
  - Nếu gọi T24 xong nhưng commit DB thất bại, hệ thống rơi vào trạng thái bất nhất: T24 đã trừ/cộng tiền nhưng DB cục bộ bị rollback.

## Hệ quả

- **Tích cực:**
  - Hệ thống đạt tính toàn vẹn dữ liệu cao nhất, chống lại hiện tượng hạch toán trùng (double posting) và thất thoát tài sản.
  - Hiệu năng hệ thống được tối ưu hóa: Connection DB được giải phóng ngay lập tức, chịu tải đồng thời cao mà không bị nghẽn connection pool.
  - Phân định rõ ràng trách nhiệm nghiệp vụ (Maker không duyệt, Checker không sửa), đáp ứng 100% tiêu chuẩn kiểm toán ngân hàng.
- **Cần lưu ý:**
  - Tồn tại trạng thái trung gian `PROCESSING` trên điện và hồ sơ giữa 2 transaction. Cần các cơ chế định kỳ (InquiryService, RecoveryJob ở Sprint 4) để dò tìm và xử lý các điện bị treo ở trạng thái `PROCESSING` do tiến trình ứng dụng bị crash đột ngột giữa TX-a và TX-b.
