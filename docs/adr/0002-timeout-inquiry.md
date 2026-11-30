# ADR 0002 — Timeout khi hạch toán: Chưa rõ kết quả, bắt buộc Inquiry trước khi làm lại

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2027-01-20 (buổi 36)
- **Bối cảnh liên quan:** master plan §5.6 (chặng hạch toán và định tuyến lỗi), §6.3 (timeout khi hạch toán -> inquiry), §6.4 (Monitoring & RetryJob); architecture.md §6.3, §6.4 L1; nguyên tắc cốt lõi P5; các kịch bản kiểm thử T7, T12, T13, T14, T15, T23, T24.

## Bối cảnh

Trong xử lý giao dịch tài chính liên ngân hàng, hạch toán sang hệ thống Core Banking (T24) là thao tác thay đổi số dư và ghi nhận nghĩa vụ tài chính thực tế. Khi ứng dụng gửi yêu cầu hạch toán (`POST /api/postings`) sang Core Banking và gặp lỗi mạng dạng `SocketTimeoutException` (Read timed out) sau khi đã gửi đi payload:
- Client (Clearing In) hoàn toàn **không biết** liệu Core Banking đã nhận được request và xử lý thành công hay request bị gián đoạn trước/trong khi xử lý.
- Hai lỗi sai kiến trúc phổ biến thường gặp trong thực tế:
  1. *Coi timeout là lỗi thất bại (Failure)* và lập tức kích hoạt cơ chế retry gọi lại hàm `post()`.
  2. *Coi timeout là thành công* và hoàn tất điện thanh toán.

Cần đưa ra quyết định kiến trúc chuẩn xác về trạng thái của điện khi gặp timeout, quy trình xử lý tiếp theo, và lý do vì sao trạng thái này không bao giờ được phép "hết lượt" để rơi vào các hàng chờ tác nghiệp thủ công.

## Quyết định

### 1. Timeout khi hạch toán = Chưa rõ kết quả (`POSTING_UNKNOWN`) — Tuyệt đối không retry hạch toán ngay
- Khi nhận được `T24TimeoutException` (HTTP client timeout), hệ thống đưa điện về trạng thái trung gian **`POSTING_UNKNOWN`** (không phải `POSTED_ERROR` hay `POSTED_SUCCESS`).
- Bắt buộc tuân thủ nguyên tắc **P5**: *Không bao giờ gọi lại lệnh `post()` khi chưa có kết quả tra soát (`inquire`)*.
- Chỉ khi nào gọi `inquire(current_posting_ref)` sang Core Banking mới xác định được chính xác trạng thái:
  - Nếu kết quả trả về `200` (đã hạch toán): Lấy `t24Ref`, hoàn tất chặng với kết quả `SUCCESS` (chuyển `POSTED_SUCCESS`, `SUSPENDED` hoặc `RETURNED` tùy chặng), **không bao giờ gọi lại lệnh `post()`**.
  - Nếu kết quả trả về `404` (chưa có bút toán): Chắc chắn Core Banking chưa xử lý, đưa điện về `PROCESSING` và lúc này mới an toàn để thực hiện hạch toán lại với cùng `postingRef`.

### 2. Bằng chứng thực nghiệm từ Test "âm tính" T7 (Negative Test)
Để chứng minh hậu quả thảm khốc của việc vi phạm nguyên tắc P5, kịch bản kiểm thử T7 (`IdempotencyNegativeIntegrationTest`) đã được thực nghiệm:
- **Kịch bản:**
  - Mock T24 được cấu hình ở chế độ `POSTED_THEN_TIMEOUT` với `idempotencyEnabled = false`.
  - Lần 1: Gọi lệnh `post()`. Mock T24 đã thực hiện ghi Nợ / ghi Có vào tài khoản khách hàng (+2.000.000 VND), nhưng phản hồi mạng bị timeout khiến ứng dụng nhận `T24TimeoutException`.
  - Giả định hệ thống áp dụng cách làm ngây thơ: bỏ qua bước inquiry và gọi retry lệnh `post()` lần 2.
- **Hậu quả quan sát được:**
  - Do không inquiry và Core Banking không bật Idempotency, lệnh `post()` thứ hai tiếp tục được xử lý.
  - Số dư tài khoản khách hàng bị ghi Có thêm 2.000.000 VND nữa, nâng tổng số dư lên 4.000.000 VND (**tăng gấp đôi số tiền thực tế của điện chuyển tiền**).
  - Ngân hàng bị thất thoát tiền tệ, sai lệch số dư đối soát và phát sinh tranh chấp nghiêm trọng.

### 3. Vì sao điện `POSTING_UNKNOWN` không bao giờ "hết lượt" (exhaust) sang hàng chờ tác nghiệp
Trong cơ chế `RetryJob` (bảng backoff `[1m, 2m, 5m, 10m, 30m]`):
- Điện `POSTED_ERROR` (lỗi kỹ thuật chắc chắn chưa hạch toán như `503 Service Unavailable`, `Connection Refused`) sau 5 lần retry thất bại sẽ bị coi là **hết lượt** và tự động chuyển về hàng chờ tương ứng (`REPAIR`, `HOLDING`, `SUSPENDED`) để con người can thiệp.
- **Ngược lại, điện `POSTING_UNKNOWN` tuyệt đối KHÔNG BAO GIỜ hết lượt để chuyển về hàng chờ tác nghiệp:**
  - *Lý do an toàn tiền tệ:* Khi một điện đang `POSTING_UNKNOWN`, tình trạng tiền trên Core Banking vẫn là một ẩn số. Nếu hệ thống tự ý đưa điện về hàng chờ `REPAIR` (Điện về) hoặc `HOLDING` (Treo):
    - Maker/Checker có thể sửa tài khoản đích hoặc chọn tài khoản khác rồi phê duyệt duyệt lại.
    - Operator có thể bấm "Chuyển xử lý lại" (`CaseTransferService`).
    - Nếu bút toán trước đó thực tế đã thành công trên Core Banking (chỉ là đường truyền sang Core Banking bị chập chờn khiến lời gọi inquiry tạm thời chưa lấy được phản hồi), thì việc cho phép con người xử lý lại sẽ trực tiếp dẫn đến việc tạo ra một bút toán thứ 2 di chuyển tiền lần nữa.
  - *Cơ chế xử lý chuẩn:* Điện `POSTING_UNKNOWN` tiếp tục được `RetryJob` giữ nguyên trạng thái và lên lịch tra cứu định kỳ ở chu kỳ backoff tối đa (30 phút/lần), đồng thời hiển thị nổi bật trên màn hình **Monitoring** để Operator theo dõi và có thể bấm nút **Inquiry** thủ công bất cứ lúc nào khi đường truyền với Core Banking phục hồi.

## Hệ quả

- **Tích cực:**
  - Triệt tiêu hoàn toàn rủi ro hạch toán trùng lặp (double crediting / double debiting) do lỗi mạng.
  - Đảm bảo tính toàn vẹn của bất biến I1 (mỗi hồ sơ chỉ có tối đa 1 bút toán T24 thành công) và I3 (mỗi điện chỉ có tối đa 1 bút toán hoàn tất cuối cùng).
  - Phân định ranh giới trách nhiệm rõ ràng: Lỗi chưa rõ kết quả thuộc trách nhiệm giám sát hệ thống (Monitoring/Operator/Job tự động), không được đẩy về cho người dùng nghiệp vụ (Maker/Checker) xử lý bừa bãi.
- **Tiêu cực / Ràng buộc:**
  - Cần hệ thống Core Banking hỗ trợ API tra cứu bút toán theo mã tham chiếu duy nhất của kênh (`inquire by posting_ref`).
  - Hệ thống phải duy trì `RecoveryJob` để phát hiện các điện bị treo kẹt trong quá trình xử lý (`PROCESSING_STUCK`) để chuyển sang `POSTING_UNKNOWN`.
