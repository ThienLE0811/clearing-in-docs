# ADR 0001 — Mock T24 là package riêng, schema riêng, chỉ gọi qua HTTP

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-17 (buổi 8)
- **Bối cảnh liên quan:** master plan §3.1 (sơ đồ thành phần), §4 (Mock T24); architecture.md §1.4 (modular monolith); nguyên tắc P1

## Bối cảnh

Clearing In chạy giai đoạn 1 như một **modular monolith**: một Spring Boot app duy nhất, chia module theo tính năng (`common`, `auth`, `payment`, `ingest`, `stp`, `corebanking`, `manual`/`casework`, `monitoring`, `dashboard`, `report`, `mockt24`). Trong số đó, `mockt24` đóng vai một hệ thống core banking T24 độc lập — cái mà ở một ngân hàng thật là một hệ thống khác hẳn, không ai trong các module nghiệp vụ được đọc thẳng dữ liệu của nó.

Cần quyết định: `mockt24` nằm trong cùng JVM với phần còn lại của ứng dụng (để chạy đơn giản, không cần dựng thêm service khi học), nhưng **giao tiếp với nó phải giữ đúng ràng buộc như gọi một hệ thống ngoài thật sự** — để sau này tách `mockt24` ra một ứng dụng riêng (giai đoạn 2) chỉ cần đổi cấu hình, không viết lại nghiệp vụ.

## Quyết định

1. `mockt24` là một **package riêng** (`com.learning.clearingin.mockt24`), có schema PostgreSQL riêng (`t24`, tách khỏi schema `clearing` của phần còn lại — quản lý bởi Flyway với `spring.flyway.schemas=clearing,t24`).
2. Mọi truy cập vào dữ liệu T24 (tài khoản, số dư, bút toán) từ các module khác **chỉ đi qua HTTP**, qua `corebanking.CoreBankingClient`, gọi tới `/mock-t24/api/**` — kể cả khi `mockt24` chạy chung JVM. Không module nào ngoài `mockt24` được import package `mockt24` hay query trực tiếp schema `t24` (nguyên tắc P1).
3. `mockt24` có `SecurityFilterChain` riêng (`MockT24SecurityConfig`, `@Order(1)`), xác thực bằng `X-Internal-Key` thay vì JWT — vì đây là giao tiếp dịch vụ-với-dịch vụ (service-to-service), không phải người dùng cuối.
4. Ranh giới này được kiểm bằng ArchUnit (`ArchitectureTest`), chạy trong CI/test suite, không chỉ dựa vào quy ước code review.

## Phương án đã cân nhắc và loại

**Gọi thẳng repository của `mockt24` (hoặc cộng/trừ số dư ngay trong service nghiệp vụ) thay vì qua HTTP.**

Bị loại vì:
- Xoá mất ranh giới dịch vụ: `stp`, `manual`/`casework`, `monitoring` sẽ coi T24 như một bảng trong cùng database, trong khi thực tế một core banking luôn là hệ thống khác, có độ trễ mạng, có thể timeout, có thể trả lỗi nghiệp vụ lẫn lỗi hạ tầng — những thứ bắt buộc phải xử lý đúng (P2, P5) để không bao giờ ghi tiền hai lần.
- Nếu gọi thẳng repository, `@Transactional` của module nghiệp vụ sẽ dễ bọc luôn thao tác ghi số dư T24 trong cùng transaction — vi phạm P2 ("không gọi T24 bên trong `@Transactional`"); lỗi timeout giả lập qua HTTP client (circuit breaker, timeout thật) cũng không còn ý nghĩa vì không có lời gọi mạng nào xảy ra.
- Khi tách `mockt24` ra một ứng dụng riêng ở giai đoạn 2, nếu đã gọi thẳng repository thì phải viết lại toàn bộ các chỗ gọi đó; gọi qua HTTP ngay từ đầu thì việc tách chỉ còn là đổi `clearing.t24.base-url`.

## Hệ quả

- Thêm một lớp HTTP client (`corebanking.CoreBankingClient`/`HttpCoreBankingClient`) và chi phí tuần tự hoá JSON cho mọi lời gọi tới T24, kể cả khi chạy chung JVM — chấp nhận đánh đổi này để giữ đúng ngữ nghĩa "gọi hệ thống ngoài".
- Lỗi mạng, timeout với Mock T24 phải được xử lý như lỗi thật (Resilience4j, retry có chọn lọc — chỉ retry lời gọi đọc, không retry `post`), thay vì giả định luôn thành công.
- ArchUnit phải chạy trong mọi lần `./mvnw test` để ranh giới P1 không bị phá vỡ âm thầm khi code lớn dần.
