# ADR 0005 — Chống trùng bằng `UNIQUE` ở DB; Redis chỉ chặn sớm, ghi key sau commit

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-25 (buổi 44, ghi lại quyết định đã triển khai từ buổi 16; Redis áp dụng từ Sprint 5)
- **Bối cảnh liên quan:** master plan §3.3, §5.4 (chống trùng `(channel, source_ref)`), §6.2 (Kafka, Sprint 5); architecture.md §6.2, §8.3 (chống trùng theo lớp), §6.4 L3; nguyên tắc P4; các kịch bản test T1, T2

## Bối cảnh

Một điện có thể đến nhiều lần: Simulator/kênh gửi lại do không nhận được ACK, consumer Kafka nhận lại một record sau khi ứng dụng crash giữa lúc commit DB và lúc ack (Sprint 5), hoặc người vận hành bấm gửi lại bằng tay. Hệ thống phải đảm bảo một điện (`channel`, `source_ref`) chỉ tạo đúng một bản ghi `incoming_payments`, dù kiểm tra trùng có bị bỏ lỡ ở lớp nào đó phía trước.

## Quyết định

1. **Nguồn sự thật chống trùng duy nhất là ràng buộc `UNIQUE (channel, source_ref)` trên bảng `incoming_payments`** (migration V4). `IngestService.receive` cứ `INSERT` thẳng; bắt `DataIntegrityViolationException` khi vi phạm `UNIQUE` thì **đọc lại bản ghi cũ và trả về nó**, không coi là lỗi (P4 — "DB là nguồn sự thật; `UNIQUE` là chốt chặn trùng cuối cùng").
2. **Redis (`idem:channel:sourceRef`, từ Sprint 5) chỉ là lớp chặn sớm, không phải nguồn sự thật**: kiểm tra trước khi insert để tránh một round-trip DB không cần thiết khi rõ ràng đã trùng; **ghi key vào Redis chỉ sau khi transaction DB đã commit thành công** — nếu ghi trước commit mà transaction rollback (lỗi khác), key Redis sẽ "khóa nhầm" một điện chưa từng được lưu.
3. **Redis lỗi (mất kết nối, timeout) thì fail-open**: bỏ qua bước kiểm tra Redis, đi thẳng vào `INSERT` và để `UNIQUE` quyết định (architecture.md §6.4 L3). Không để một sự cố ở lớp tăng tốc (Redis) chặn luôn việc nhận điện thật.
4. **STP cũng chống trùng theo lớp tương tự ở phía T24**: `posting_ref` tất định theo chặng và hồ sơ (ADR 0003); nếu T24 đã có bút toán cùng `posting_ref`, trả kết quả cũ (`duplicated = true`) thay vì hạch toán lại — đây là lớp chống trùng cho riêng bước gọi T24, độc lập với chống trùng lúc nhận điện.

## Phương án đã cân nhắc và loại

**Chỉ dùng Redis `SETNX` làm cơ chế chống trùng duy nhất (không có `UNIQUE` ở DB, hoặc coi Redis là đủ).**

Bị loại vì:
- Redis là bộ nhớ, có thể mất dữ liệu (restart không persist, hết hạn TTL, evict khi hết bộ nhớ) — một lần Redis "quên" là đủ để chèn trùng một điện, hạch toán tiền hai lần. Với dữ liệu tài chính, không chấp nhận được việc đặt cơ chế chống trùng duy nhất vào một hệ thống không đảm bảo bền vững theo mặc định.
- `SETNX` kiểm tra rồi ghi không nguyên tử xuyên suốt một luồng nghiệp vụ nhiều bước (nhận điện → nhiều consumer thread) nếu không cẩn thận với thời điểm ghi key — dễ có khoảng hở đua nhau (race) giữa lúc kiểm tra và lúc transaction DB thực sự commit, trong khi `UNIQUE` của Postgres là ràng buộc nguyên tử ở đúng thời điểm ghi.

**Ghi key Redis ngay khi bắt đầu xử lý (trước khi insert DB) để "khóa" sớm nhất có thể.**

Bị loại vì:
- Nếu transaction DB sau đó rollback (lỗi khác, không phải trùng), key Redis đã ghi khiến lần gửi lại hợp lệ tiếp theo bị chặn nhầm là trùng — trong khi thực ra điện đó chưa từng được lưu. Ghi key chỉ sau khi commit đảm bảo Redis luôn phản ánh đúng "đã có trong DB", không phải "đang cố ghi vào DB".

## Hệ quả

- **Tích cực:** đúng một nguồn sự thật (`UNIQUE` + Postgres), dễ suy luận; Redis có thể tắt/lỗi mà không mất tính đúng đắn, chỉ mất tốc độ (tất cả request đi thẳng DB, vẫn đúng nhờ `UNIQUE`).
- **Cần lưu ý:** mọi route nhận điện (Simulator HTTP, Kafka consumer Sprint 5, gửi lại thủ công) đều phải đi qua cùng một `IngestService.receive` để không có đường tắt bỏ qua `UNIQUE`; nếu sau này thêm một đường nhận điện mới mà tự ý `INSERT` trực tiếp, cơ chế chống trùng sẽ bị vô hiệu cho đường đó.
- Redis chỉ mang lại lợi ích về hiệu năng (giảm round-trip DB khi trùng rõ ràng) và về sau là khóa mềm cho các luồng khác (ví dụ duyệt theo lô, Sprint 5) — không bao giờ được dùng làm căn cứ duy nhất để kết luận "đã xử lý" hay "chưa xử lý" một điện.
