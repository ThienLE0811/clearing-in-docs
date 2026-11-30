# ADR 0016 — Tra soát điện đã hạch toán: bảng riêng, Maker–Checker riêng, gửi lại trên chính bản ghi

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-27 (bổ sung ngoài lộ trình, master plan v4.2)
- **Bối cảnh liên quan:** master plan §6.10 (Tra soát), §7.3 (DDL `payment_investigations`), §8, §10.1, §11.2 (T49–T51); architecture.md §4 (R6), §8.2; ADR 0015 (khung hồ sơ `work_cases`); nguyên tắc P2, P3, P4, P8; quy tắc M3, M4

## Bối cảnh

Người học muốn thêm khối **Tra soát** vào chi tiết điện, theo mẫu màn hình của hệ thống thật. Khối có các trường *Nội dung tra soát*, *Mã KBNN 4 số*, *Mã đơn vị*, *Inputer*, *Authoriser* và các nút *Gửi duyệt TS / Duyệt TS / Xóa TS*. Khối chỉ áp dụng cho điện **đã hạch toán thành công** (`POSTED_SUCCESS`). Các yêu cầu đã chốt (27/11/2026):

- Duyệt tra soát **chỉ ghi nhận**. Không gửi bản tin ra kênh, không gọi T24, điện vẫn ở `POSTED_SUCCESS`.
- Một điện có thể có **nhiều** tra soát theo thời gian, nhưng chỉ xóa được tra soát chưa duyệt.
- Maker **gửi lại được** sau khi đã gửi. Gửi lại chỉ đổi trạng thái (và nội dung) **của chính bản ghi đó**, không tạo bản ghi mới.
- Mã KBNN và mã đơn vị do Maker tự nhập, bắt buộc, có kiểm định dạng.

Dự án đã có hai khung Maker–Checker:

- `work_cases` (ADR 0015) là hàng chờ của điện **chưa** hạch toán. Hồ sơ do hệ thống tạo khi điện vào `REPAIR` / `HOLDING` / `SUSPENDED` (M1). Mỗi điện có tối đa một hồ sơ mở (M2). Duyệt hồ sơ là chạy một chặng hạch toán, có `posting_ref` riêng, kết quả lưu ở `t24_status`, và có CHECK ràng buộc `status` ↔ `t24_status`.
- `parameter_changes` (V7) là hàng chờ duyệt kiêm nhật ký cho tham số. Giá trị lưu dạng JSON chung cho mọi bảng tham số, không có `payment_id`.

## Quyết định

1. Thêm **bảng riêng** `clearing.payment_investigations` (migration `V8`) và **package riêng** `investigation`. Package này chỉ phụ thuộc `payment`, `auth`, `common`. Không phụ thuộc `stp`, `casework`, `corebanking` (architecture.md R6), nên về cấu trúc không thể đi tới T24.
2. Vòng đời `PENDING → APPROVED`, `PENDING ⇄ RETURNED`, `PENDING | RETURNED → DELETED`. Nút **Trả về TS** được thêm vào so với mẫu, để Checker từ chối mà Maker vẫn sửa và gửi lại đúng bản ghi đó. Gửi lại cập nhật nội dung, `maker_id`, `submitted_at`, xóa trắng phần Checker và tăng `version`.
3. Mỗi điện có **tối đa một tra soát đang mở** (`PENDING` / `RETURNED`). Partial unique index `uq_one_open_investigation_per_payment` là chốt chặn cuối (P4). Tra soát `APPROVED` / `DELETED` không tính, nên điện có thể có nhiều tra soát.
4. Người duyệt hoặc trả về khác người gửi lần cuối (TS3, giống M3). Mọi thao tác ghi gửi `version` và service **so tường minh** (TS4, giống M4, rút kinh nghiệm lỗi B6).
5. Tra soát **không** đổi `status` điện và **không** qua `PaymentStateMachine.transition`. Mỗi thao tác vẫn ghi đúng 1 event không đổi trạng thái vào `payment_events` (`INVESTIGATION_*`), qua một method của `payment`, theo cùng cách `recordInquiry` đang làm. Nhờ vậy dòng thời gian của điện thấy được tra soát mà không nới P3.
6. Xóa là **xóa mềm** (`status = DELETED`, `deleted_by`, `deleted_at`), để giữ dấu vết ai đã lập rồi rút lại.

## Phương án đã cân nhắc và loại

**Dùng lại `work_cases`, thêm `case_type = TRA_SOAT`.**

Bị loại vì:
- Phá M1: hồ sơ `work_cases` chỉ do hệ thống tạo khi điện vào hàng chờ. Tra soát lại do Maker chủ động lập trên điện đã xong.
- Phá M2: `uq_one_open_case_per_payment` cho mỗi điện một hồ sơ mở. Tra soát của một điện đã xong không được tranh chỗ với hồ sơ của luồng hạch toán, và nếu phải nới index thì quy tắc M2 không còn đơn giản.
- Lệch nghĩa các cột: `posting_ref`, `t24_status`, `action`, `credit_account` và CHECK `(status = 'AUTHORISED') = (t24_status IS NOT NULL)` đều giả định "duyệt = hạch toán". Duyệt tra soát mà không có `t24_status` thì phải thêm ngoại lệ cho từng CHECK. Monitoring, duyệt theo lô và chuyển xử lý lại đều đọc `work_cases` và sẽ phải lọc bỏ `TRA_SOAT` ở mọi chỗ.
- Quy trình khác: `work_cases` có bước "nhận GD" (M8) và `ORIGINAL → PENDING → PROCESSING → AUTHORISED`. Tra soát không có hàng chờ, không có người giữ, không có bước `PROCESSING`.

**Dùng lại `parameter_changes`.**

Bị loại vì bảng này không có `payment_id`, giá trị lưu JSON chung, và mang nghĩa "đề xuất thay đổi một dòng tham số" (`CREATE` / `UPDATE` / `DELETE` trên bảng khác). Tra soát là bản ghi nghiệp vụ của chính nó, cần truy vấn theo điện, cần CHECK định dạng mã KBNN / mã đơn vị ở DB.

**Mỗi lần gửi lại tạo một bản ghi mới (bản cũ thành `SUPERSEDED`).**

Bị loại theo yêu cầu người học: gửi lại chỉ đổi trạng thái của bản ghi đó. Lịch sử từng lần gửi và trả về vẫn tra được qua event `INVESTIGATION_*` (có `detail.resubmit`, `detail.note`), nên không cần nhân bản ghi.

**Không có Trả về, Checker từ chối bằng *Xóa TS*.**

Bị loại vì khi đó Maker phải lập tra soát mới, trái với yêu cầu "gửi lại trên chính bản ghi". Ngoài ra, cùng một nút *Xóa* mà mang hai nghĩa (Maker rút lại / Checker từ chối) dễ gây nhầm khi đọc nhật ký.

## Hệ quả

**Tốt**
- `work_cases`, M1–M9, Monitoring, duyệt theo lô không đổi một dòng nào. Tra soát không thể vô tình lọt vào luồng hạch toán.
- Ranh giới P2 / P8 được giữ bằng chiều phụ thuộc package (R6), không chỉ bằng review.
- Dòng thời gian của điện có đủ thông tin tra soát mà không cần màn hình riêng.

**Xấu / chấp nhận**
- Có tới ba khung Maker–Checker (`work_cases`, `parameter_changes`, `payment_investigations`). Phần lặp lại (kiểm M3, kiểm `version`) phải viết lại ở `InvestigationService`. Chấp nhận vì mỗi khung có vòng đời khác nhau, gộp lại thì sinh nhiều nhánh `if` hơn phần tiết kiệm được.
- Gửi lại ghi đè nội dung cũ trên bản ghi. Muốn xem nội dung trước khi sửa thì phải đọc `payment_events`, mà event hiện chỉ ghi `investigationId` và ghi chú trả về, **không** chụp lại nội dung. Nếu sau này cần đối chiếu từng phiên bản nội dung thì thêm `detail.content` vào event `INVESTIGATION_SUBMITTED`, không cần đổi bảng.
- Chưa gửi tra soát ra kênh. Nếu sau này cần, đó là một đặc tả mới (bản tin ra, trạng thái gửi, phản hồi từ NH gửi), xây trên bảng này.

## Cách kiểm chứng

- T49: luồng chính, trả về rồi gửi lại trên **cùng `id`**, xóa rồi lập mới. Điện vẫn `POSTED_SUCCESS`, không có dòng `t24.ledger_entries` mới.
- T50: TS1 (điện chưa `POSTED_SUCCESS`), TS2 (hai tra soát mở, hai Maker lập cùng lúc → index chặn, trả 409 chứ không phải 500).
- T51: TS3 (`lead01` tự duyệt), TS4 (`version` cũ), TS5 (thao tác sai trạng thái).
- `ArchitectureTest`: thêm rule R6 cho package `investigation`.
