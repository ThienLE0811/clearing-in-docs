# ADR 0004 — Retry dựa trên DB + scheduler + `SKIP LOCKED`, hết lượt thì đưa điện về hàng chờ

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-25 (buổi 44, ghi lại quyết định đã triển khai từ buổi 35–36)
- **Bối cảnh liên quan:** master plan §5.6, §6.4 (RetryJob, RecoveryJob); architecture.md §6.1 (RT8, RT9, RT10), §6.4 L1–L2; nguyên tắc P2, P5; các kịch bản test T7, T12, T15, T23

## Bối cảnh

Lỗi kỹ thuật khi gọi T24 (COB, 503, kết nối bị từ chối, kẹt `PROCESSING` do crash giữa hai transaction) không được để một người phải bấm nút "thử lại" thủ công cho từng điện — số lượng điện lỗi có thể lớn và phần lớn tự phục hồi được khi T24 trở lại bình thường. Cần một cơ chế retry tự động, chạy định kỳ, không xử lý trùng một điện hai lần dù chạy nhiều lượt quét chồng nhau (hoặc sau này nhiều instance), và phải quyết định: hết bao nhiêu lần thử thì dừng tự động và đưa điện về cho con người.

## Quyết định

1. **Không có hàng đợi retry riêng (không Dead Letter Queue / bảng `retry_queue`).** Trạng thái retry nằm ngay trên `incoming_payments` (`retry_count`, `next_retry_at`). `RetryJob` (`@Scheduled(fixedDelayString = "${clearing.retry.fixed-delay}")`) quét điện `POSTED_ERROR` / `POSTING_UNKNOWN` đã tới `next_retry_at`.
2. **"Nhận việc" bằng một TX ngắn dùng `SELECT ... FOR UPDATE SKIP LOCKED`** (tối đa 50 điện mỗi lượt): khóa các hàng đủ điều kiện, hai lần quét (hoặc hai luồng) không bao giờ cùng nhận một điện — điện đang bị một lượt quét giữ thì lượt khác bỏ qua ngay thay vì chờ khóa rồi xử lý trùng. Trong cùng TX này: điện `POSTED_ERROR` chuyển thẳng sang `PROCESSING`; điện `POSTING_UNKNOWN` giữ nguyên trạng thái nhưng đẩy `next_retry_at` lên theo backoff để "giữ chỗ" cho lượt sau (architecture.md §6.4 L1). Gọi T24 luôn nằm **ngoài** TX này (P2).
3. **Backoff cố định `[1m, 2m, 5m, 10m, 30m]`**, tăng `retry_count` mỗi lần thử thất bại.
4. **Hết lượt (`retry_count` vượt độ dài bảng backoff) thì đưa điện tự động về đúng hàng chờ theo chặng đang dở** (`DIRECT` → `REPAIR` + hồ sơ `DIEN_VE`; `HOLD` → `HOLDING` + hồ sơ `TREO`; `CUT_*` → `SUSPENDED` + hồ sơ `CAT_TREO`), đóng hồ sơ báo lỗi hiện tại với lý do `RETRY_EXHAUSTED`. **Không có nút "retry thủ công"** nào khác ngoài cơ chế này — Operator chỉ có "Chuyển xử lý lại" (`CaseTransferService`) cho hồ sơ đã ở hàng chờ, không có API gọi lại `post` trực tiếp.
5. **`RetryJob` không bao giờ tự gọi lại `post` cho điện `POSTING_UNKNOWN`** — luôn `inquire` trước qua `InquiryService` (P5, xem thêm ADR 0002). Circuit breaker `t24` OPEN thì bỏ qua lượt xử lý, không tăng `retry_count` một cách vô ích.
6. `RecoveryJob` (`@Scheduled(fixedDelay = 60s)`) chạy song song, độc lập: quét điện `RECEIVED` kẹt quá 1 phút (crash trước khi STP kịp chạy) và điện `PROCESSING` kẹt quá 5 phút ở mọi chặng (crash giữa hai transaction của `PostingExecutor`/`CaseApprovalService`) — chuyển về `POSTING_UNKNOWN` để `RetryJob`/Inquiry xử lý tiếp.

## Phương án đã cân nhắc và loại

**Bảng retry riêng (DLQ nội bộ dạng `retry_queue`), có bản ghi độc lập với `incoming_payments`.**

Bị loại vì:
- Thêm một nguồn sự thật thứ hai cho cùng một điện — phải đồng bộ `retry_queue` với trạng thái thật trên `incoming_payments`, dễ lệch khi crash giữa hai lần ghi.
- Không có lợi ích rõ ràng cho quy mô dự án (một app, một DB): `retry_count`/`next_retry_at` ngay trên bảng điện đã đủ để `SKIP LOCKED` hoạt động đúng.

**Nhiều scheduler / nhiều instance job chạy chồng lên nhau mà không khóa (tin tưởng `@Scheduled` chỉ chạy một bản).**

Bị loại vì:
- Giai đoạn sau có thể chạy 2 replica (K1, §10); không có `SKIP LOCKED` thì hai lượt quét cùng lúc sẽ cùng gọi `post` cho một điện — vi phạm P5/P8. `SKIP LOCKED` là cơ chế rẻ nhất để an toàn ngay cả khi chưa cần ShedLock (ShedLock chỉ cần khi muốn *đúng một* instance chạy job, còn ở đây chấp nhận nhiều instance cùng chạy miễn không xử lý trùng một điện).

**Thêm nút "Retry" thủ công cho Maker/Checker/Operator bấm trên UI, gọi lại `post` ngay lập tức.**

Bị loại vì:
- Dễ bị bấm nhiều lần liên tiếp do sốt ruột, gây gọi `post` dồn dập trong lúc T24 đang lỗi (COB, quá tải) — không giúp ích, chỉ tăng rủi ro vi phạm P5 nếu người bấm không hiểu rõ ý nghĩa `POSTING_UNKNOWN`.
- `RetryJob` tự động theo backoff đã đủ; khi hết lượt, điện vào đúng hàng chờ Maker–Checker — đó mới là chỗ con người nên can thiệp (sửa dữ liệu, đổi TK), không phải "bấm lại y nguyên".

## Hệ quả

- **Tích cực:** phần lớn lỗi kỹ thuật (COB tạm thời, mất kết nối chớp nhoáng) tự phục hồi mà không cần Operator; không có nguồn sự thật thứ hai cần đồng bộ; an toàn khi chạy nhiều instance nhờ `SKIP LOCKED` + `@Version`.
- **Cần lưu ý:** backoff tối đa 30 phút và trần 5 lần nghĩa là một điện có thể mất tới ~48 phút mới "hết lượt" nếu lỗi kéo dài suốt — chấp nhận được vì tiền chưa đi đâu khi còn `POSTED_ERROR`/`POSTING_UNKNOWN` (P8); cấu hình `clearing.retry.fixed-delay`/`backoff` có thể rút ngắn khi demo (đã dùng ở buổi 42) nhưng không đổi mặc định production trong `application.yml` nếu không có lý do.
- Phụ thuộc `RecoveryJob` để bắt các điện kẹt `PROCESSING`/`RECEIVED` do crash — nếu `RecoveryJob` dừng (ví dụ lỗi cấu hình), điện kẹt sẽ nằm im vô thời hạn thay vì tự chuyển `POSTING_UNKNOWN`.
