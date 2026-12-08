# Master Plan v4.3 — Clearing In (Hệ thống Xử lý Điện Tiền Về)

> **Loại tài liệu:** Bản thiết kế triển khai (design blueprint) cho dự án học tập
> **Phiên bản:** 4.3 — 30/11/2026 (thêm **Hậu kiểm** hồ sơ Cắt treo, migration V9 — [§6.3](#63-cắt-treo)) · 4.2 — 27/11/2026 (thêm **Tra soát** cho điện đã hạch toán thành công, migration V8 — [§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)) · 4.1 — 27/11/2026 (thêm menu **Quản trị tham số** và migration V7: TK hạch toán, convert tên, black list, tham số kiểm tra điện — [§6.9](#69-quản-trị-tham-số-migration-v7)) · 4.0 — 17/11/2026 (tách **Điện về, Treo, Cắt treo, Monitoring** thành 4 chức năng riêng theo cách vận hành thật; bỏ hạch toán treo tự động; hồ sơ xử lý dùng chung) · 3.1 — 16/11/2026 (duyệt cắt treo theo lô, ShedLock, phân loại lỗi consumer) · 3.0 — 09/11/2026 (hạch toán treo & cắt treo) · 2.0 — 14/10/2026 · **Tác giả:** thien.lv
> **Mục đích:** Làm căn cứ để dựng khung ứng dụng và triển khai theo từng sprint.
> **Câu hỏi phỏng vấn:** tách riêng ra file `interview_questions.md`, không nằm trong tài liệu này.
> **Kiến trúc hệ thống:** các góc nhìn (ngữ cảnh, container, thành phần, runtime, triển khai, cơ chế xuyên suốt, danh mục ADR) ở `architecture.md`. Tài liệu này là đặc tả; khi hai bên lệch nhau, sửa cho khớp trước khi code tiếp.

## Mục lục

0. [Thay đổi qua các phiên bản](#0-thay-đổi-qua-các-phiên-bản)
1. [Mục tiêu, phạm vi & nguyên tắc thiết kế](#1-mục-tiêu-phạm-vi--nguyên-tắc-thiết-kế)
2. [Tech stack](#2-tech-stack)
3. [Kiến trúc tổng thể](#3-kiến-trúc-tổng-thể)
4. [Thiết kế Mock T24](#4-thiết-kế-mock-t24)
5. [Nghiệp vụ điện về & State machine](#5-nghiệp-vụ-điện-về--state-machine) (gồm [§5.7 Hồ sơ xử lý](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung))
6. [Đặc tả 6 chức năng](#6-đặc-tả-6-chức-năng) (gồm [§6.8 Duyệt theo lô](#68-duyệt-theo-lô-sprint-5), [§6.9 Quản trị tham số](#69-quản-trị-tham-số-migration-v7), [§6.10 Tra soát](#610-tra-soát-điện-đã-hạch-toán-migration-v8))
7. [Thiết kế Database](#7-thiết-kế-database)
8. [Danh mục API](#8-danh-mục-api)
9. [Cấu trúc project & cấu hình](#9-cấu-trúc-project--cấu-hình)
10. [Các vấn đề xuyên suốt (cross-cutting)](#10-các-vấn-đề-xuyên-suốt-cross-cutting)
11. [Chiến lược kiểm thử](#11-chiến-lược-kiểm-thử)
12. [Lộ trình triển khai](#12-lộ-trình-triển-khai)
13. [Mở rộng sau](#13-mở-rộng-sau)

---

## 0. Thay đổi qua các phiên bản

### 0.0 v4 → v4.1: Quản trị tham số (migration V7)

Thêm menu thứ 7 — **Quản trị tham số** ([§6.9](#69-quản-trị-tham-số-migration-v7)) — và chuyển bốn nhóm giá trị đang viết cứng xuống DB.

| # | v4 | v4.1 | Lý do |
|---|---|---|---|
| 1 | TK Nostro / TTTN / chờ hoàn trả theo kênh ở `application.yml`, fail-fast lúc khởi động trong `T24ClientProperties` | Bảng `clearing.posting_accounts`, đọc qua `PostingAccountDirectory`; fail-fast chuyển sang `PostingAccountValidator` (G5) | Đổi số TK không phải khởi động lại app |
| 2 | Mẫu số TK, danh mục loại tiền, danh mục loại TK được ghi Có viết cứng trong `FormatRule` / `AccountTypeRule` | Bảng `clearing.validation_parameters`, dòng của kênh đè lên dòng `ALL` | Đổi quy tắc kiểm tra không phải build lại |
| 3 | Chuẩn hóa tên là hàm tĩnh trong `stp.NameNormalizer` | Phần cơ bản sang `common.TextNormalizer` (dùng chung với black list); `NameNormalizer` thành bean, áp thêm bảng `clearing.name_convert_rules` | Giảm điện rơi vào Treo vì `NAME_MISMATCH` do cách viết tên |
| 4 | Validation chain 5 rule | Thêm rule 6 `BlacklistRule` và mã lý do `BLACKLISTED` (vào hàng chờ **Treo**) | Nghiệp vụ ngân hàng thật cần chặn người hưởng / TK / ngân hàng gửi |
| 5 | Maker–Checker chỉ có cho hồ sơ điện (`work_cases`) | Thêm `clearing.parameter_changes` — hàng chờ duyệt kiêm nhật ký cho tham số (ADMIN đề xuất, CHECKER duyệt) | `work_cases` bắt buộc `payment_id`, không dùng lại được cho tham số |

> Bốn mục trong ảnh chụp menu của hệ thống thật mà **không** làm: 3 danh mục CITAD (parser chưa đọc tới), quản trị Email (cần hạ tầng mail), TK thu hộ (nghiệp vụ ngoài phạm vi). Xem lý do ở [§6.9](#69-quản-trị-tham-số-migration-v7).

#### v4.1 → v4.2: Tra soát điện đã hạch toán (migration V8)

Thêm khối **Tra soát** ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)) vào chi tiết điện. Khối này áp dụng cho điện `POSTED_SUCCESS` và có Maker–Checker riêng. Không phải menu mới.

| # | v4.1 | v4.2 | Lý do |
|---|---|---|---|
| 1 | Điện `POSTED_SUCCESS` là trạng thái cuối, không còn thao tác nào | Maker lập tra soát (nội dung, mã KBNN 4 số, mã đơn vị), Checker duyệt hoặc trả về; Maker sửa và gửi lại **trên chính bản ghi đó** | Nghiệp vụ thật cần ghi nhận yêu cầu tra soát sau khi đã báo Có cho khách |
| 2 | Maker–Checker có ở `work_cases` (điện) và `parameter_changes` (tham số) | Thêm bảng thứ ba `clearing.payment_investigations` ([ADR 0016](adr/0016-payment-investigations.md)) | `work_cases` là hàng chờ của điện **chưa** hạch toán, gắn với chặng, `posting_ref` và M2. Tra soát không di chuyển tiền |
| 3 | `payment_events` chỉ có event của luồng điện và hồ sơ | Thêm 4 event không đổi trạng thái: `INVESTIGATION_SUBMITTED` / `_RETURNED` / `_APPROVED` / `_DELETED` | Dòng thời gian của điện thấy được tra soát |

> Không đổi state machine, chặng hạch toán, P1–P8, I1–I4. Tra soát **không** gọi T24 và **không** đổi `status` của điện (P8).

#### v4.2 → v4.3: Hậu kiểm hồ sơ Cắt treo (migration V9)

Thêm thao tác **Hậu kiểm** vào menu Treo và Cắt treo ([§6.3](#63-cắt-treo), khối *Hậu kiểm*) — checkbox *HK* và nút *Xác nhận HK* vốn đã có trên mẫu giao diện nhưng trước đây để khóa. Không phải menu mới; Điện về không có bước này.

| # | v4.2 | v4.3 | Lý do |
|---|---|---|---|
| 1 | Hồ sơ Cắt treo duyệt xong là hết việc | Thêm bước xác nhận đã kiểm tra lại sau xử lý: `work_cases.audited_by` / `audited_at`, quy tắc HK1–HK6 | Nghiệp vụ thật có khâu hậu kiểm tách khỏi Maker–Checker |
| 2 | `GET /api/{holding,suspense}/cases` chỉ trả hồ sơ **đang mở** (`closed_at IS NULL`) | Thêm tham số `lifecycle` (`OPEN` mặc định / `CLOSED` / `ALL`) và `auditStatus` (`ALL` / `AUDITED` / `NOT_AUDITED`) | Duyệt thành công là hồ sơ đóng ngay, nên không có đường nào đọc được hồ sơ cần hậu kiểm. Mặc định `OPEN` giữ nguyên hành vi ba hàng chờ |
| 3 | `payment_events` chưa có event nào cho hậu kiểm | Thêm `CASE_POST_AUDITED` (không đổi trạng thái) | Dòng thời gian của điện thấy được lần hậu kiểm |

> Không đổi state machine, chặng hạch toán, P1–P8, I1–I4. Hậu kiểm **không** gọi T24, **không** sinh bút toán, **không** đổi `status` hồ sơ hay trạng thái điện (P8). Mô hình hai pha (`action1/status1` ↔ `action2/status2` khóa bằng mã FT điều chỉnh) của hệ thống tham chiếu **không** đưa vào: clearing-in nối các lần xử lý bằng chuỗi hồ sơ `superseded_by` ([§13](#13-mở-rộng-sau)).

### 0.1 v3.1 → v4: Tách Điện về, Treo, Cắt treo, Monitoring

Giao diện có **6 menu**: Dashboard, Điện về, Treo, Cắt treo, Monitoring, Báo cáo. Bốn menu giữa là bốn nghiệp vụ khác nhau, mỗi menu một hàng chờ và một quy trình riêng. Dashboard và Báo cáo giữ nguyên chức năng, chỉ đổi tên trạng thái cho khớp.

| # | v3.1 | v4 | Lý do |
|---|---|---|---|
| 1 | 5 module; treo và cắt treo gộp chung một module, một màn hình | 6 chức năng ứng với 6 menu ([§6.0](#60-menu-và-vai-trò)) | Bám cách vận hành thật; mỗi menu một hàng chờ, một người chịu trách nhiệm |
| 2 | Lỗi nghiệp vụ → **tự động** hạch toán treo Nợ Nostro / Có TK treo (chặng `SUSPENSE`) | Lỗi về người hưởng → điện vào hàng chờ **Treo**, **chưa hạch toán** (tiền vẫn ở Nostro). Maker chọn ghi Có TK KH hoặc chuyển vào **TK trung gian (TTTN)**; Checker duyệt thì mới hạch toán (chặng mới `HOLD`). Bỏ chặng `SUSPENSE` và trạng thái `POSTED_FAILED` | Người xử lý quyết định tiền đi đâu; không sinh bút toán khi chưa có người kiểm tra |
| 3 | Cắt treo: đề xuất đính chính / hoàn trả cho điện đang treo; Checker duyệt hoặc từ chối | Cắt treo chỉ áp dụng cho điện **đã ở TK TTTN**: **Báo có** (Nợ TTTN / Có TK KH) hoặc **Trả lại** (Nợ TTTN / Có TK chờ hoàn trả); Checker duyệt hoặc **trả về** cho Maker sửa | Treo và cắt treo là hai thao tác khác nhau trên hai nhóm điện khác nhau |
| 4 | Lỗi kỹ thuật hết lượt retry và nhóm "Cần kiểm tra" nằm chờ retry thủ công | Lỗi dữ liệu, nhóm "Cần kiểm tra" và lỗi kỹ thuật hết lượt retry ở lần ghi Có đầu tiên → hàng chờ **Điện về**: Maker sửa TK, tên, nội dung; Checker duyệt; hệ thống **chạy lại STP** | Điện lỗi luôn có một hàng chờ và một người phụ trách |
| 5 | Monitoring: Retry / Inquiry / Retry toàn bộ, chạy lại cùng chặng | Monitoring liệt kê bút toán lỗi của Treo / Báo có / Trả lại và điện đang tự retry hoặc chưa rõ kết quả. Hai thao tác: **Inquiry** và **Chuyển xử lý lại** (đưa về hàng chờ Treo / Cắt treo). Bỏ nút Retry thủ công; `RetryJob` vẫn tự chạy lại lỗi tạm thời | Người dùng quyết định làm lại; chỉ được làm lại khi chắc chắn chưa hạch toán (P5) |
| 6 | `manual_requests` chỉ dùng cho cắt treo | Bảng **`work_cases`** (hồ sơ xử lý) dùng chung cho Điện về / Treo / Cắt treo. Quy trình duyệt `ORIGINAL → PENDING → PROCESSING → AUTHORISED`, kết quả T24 lưu riêng ở `t24_status`; Maker phải **nhận GD** trước khi sửa ([§5.7](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung)) | Một khung Maker–Checker cho ba nghiệp vụ; tách trạng thái quy trình khỏi kết quả hạch toán |
| 7 | Treo `-S`; cắt treo `-C{requestId}` / `-R{requestId}` | Mỗi lần duyệt một ref theo hồ sơ: `-D{caseId}` (Điện về), `-H{caseId}` (Treo), `-C{caseId}` (Báo có), `-R{caseId}` (Trả lại) | Làm lại sau "chuyển xử lý lại" là hồ sơ mới nên có ref mới; retry / inquiry của cùng một hồ sơ vẫn dùng một ref |
| 8 | 8 trạng thái điện | 9 trạng thái: thêm `REPAIR` (Điện về – chờ sửa), `HOLDING` (đang treo, chưa hạch toán); bỏ `POSTED_FAILED`; `SUSPENDED` nay nghĩa là "đã ở TK TTTN, chờ cắt treo" | Trạng thái điện cho biết tiền đang nằm ở đâu |
| 9 | Sprint 3 ~2 tuần, Sprint 4 ~1.5 tuần; tổng 10.5 tuần | Sprint 3 (Treo & Cắt treo) ~2.5 tuần, Sprint 4 (Điện về & Monitoring) ~2 tuần; tổng **11.5 tuần**. Lộ trình lấy 3 buổi dự phòng, không đổi mốc `v1.0` | Khối lượng tăng |

> Dự án chưa bắt đầu code nên không cần migration chuyển đổi: các file Flyway ở [§7.2](#72-flyway-migrations) là bản đầu tiên. P1–P7 giữ nguyên; P8 sửa câu chữ; I1–I3 giữ công thức; I4 viết lại theo trạng thái mới.
>
> **Thuật ngữ đổi ở v4:** "TK treo" (account type `SUSPENSE`, số TK `VND-SUSP-*`) nay gọi là **TK trung gian (TTTN)**. "Treo" nay là hàng chờ điện **chưa hạch toán**; "đang treo" = `HOLDING`.

### 0.2 v3 → v3.1: Bám sát cách vận hành của hệ thống thật

Ba bổ sung nhỏ, đều nằm ở Sprint 5 (đã có Kafka và Redis). Không đổi state machine, chặng hạch toán hay P1–P8.

| # | v3 | v3.1 | Lý do |
|---|---|---|---|
| 1 | Checker duyệt từng đề xuất, đồng bộ trong request | Thêm **duyệt theo lô bất đồng bộ**: API trả `202`, mỗi đề xuất một message Kafka, consumer gọi lại đúng luồng duyệt cũ; có bảng theo dõi tiến độ ([§6.8](#68-duyệt-theo-lô-sprint-5), v4 mở rộng cho cả Treo). Luồng duyệt đồng bộ giữ nguyên | Hệ thống thật duyệt hàng chục điện một lần; request không thể chờ T24 cho từng điện |
| 2 | Chỉ `MessageParseException` là non-retryable ở consumer | Hai lớp gốc `RetryableException` / `NonRetryableException`; error handler khai báo theo lớp gốc ([§6.7](#67-kafka--redis-sprint-5)) | Thêm consumer thứ hai thì cần một quy ước chung về lỗi nào được thử lại |
| 3 | ShedLock để ở "mở rộng sau" | ShedLock (provider Redis) cho `RetryJob`, `RecoveryJob` từ Sprint 5, bật bằng cấu hình ([§6.4](#64-monitoring)) | Chi phí thấp khi đã có Redis; test 2 instance vẫn để ở giai đoạn 2 |
| 4 | T1–T27 | Thêm T41, T42 (T28–T40 đã dùng cho giai đoạn 2) | Kiểm chứng duyệt lô |

### 0.3 v2 → v3: Hạch toán treo & cắt treo

> Dòng 1–3 của bảng dưới đã được thay ở v4 ([§0.1](#01-v31--v4-tách-điện-về-treo-cắt-treo-monitoring)): không còn hạch toán treo tự động. Các ý vẫn giữ: mọi lần tiền di chuyển là một bút toán, mỗi chặng một `posting_ref`, TK nội bộ có `account_type`, khóa theo thứ tự `id`, bất biến đối soát.

| # | v2 | v3 | Lý do |
|---|---|---|---|
| 1 | Điện lỗi nghiệp vụ dừng ở `POSTED_FAILED`, **không có bút toán nào** — tiền "lơ lửng" ở Nostro | Tự động **hạch toán treo**: Nợ Nostro kênh / Có **TK treo** kênh; điện chuyển sang trạng thái mới `SUSPENDED` | Đúng nghiệp vụ: tiền đã về ngân hàng phải nằm trên một tài khoản cụ thể, đối soát được |
| 2 | Đính chính = hạch toán lần đầu Nợ Nostro / Có TK mới; hoàn trả chỉ đổi trạng thái | Đính chính và hoàn trả đều là **cắt treo**: Nợ TK treo / Có TK KH đúng, hoặc Có **TK chờ hoàn trả** | Có bút toán cho mọi lần tiền di chuyển; số dư TK treo khớp với danh sách điện đang treo |
| 3 | Mỗi điện có 1 `posting_ref` | Mỗi điện đi qua tối đa 2 **chặng hạch toán** (`posting_leg`), mỗi chặng có `posting_ref` riêng (`-S`, `-C{id}`, `-R{id}`) | Retry / inquiry / idempotency áp dụng cho từng chặng, kể cả khi cắt treo bị timeout |
| 4 | Mock T24: bút toán chỉ cộng số dư TK ghi Có; Nostro chỉ là chuỗi | `t24.accounts` có `account_type` (`CUSTOMER`, `NOSTRO`, `SUSPENSE`, `RETURN_PENDING`); bút toán trừ TK Nợ, cộng TK Có, **khóa các dòng theo thứ tự `id`** | Cắt treo phải giảm số dư TK treo; học thêm cách chống deadlock |
| 5 | — | Bất biến đối soát I1–I4 ([§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)), `CHECK (balance >= 0)` cho TK treo, thẻ đối soát trên Dashboard, báo cáo `suspense-outstanding` | Không thể cắt treo quá số đã treo; phát hiện lệch ngay |
| 6 | Sprint 3 ~1.5 tuần, tổng 10 tuần | Sprint 3 ~2 tuần, tổng **10.5 tuần** | Khối lượng tăng |

### 0.4 v1 → v2

| # | v1 | v2 | Lý do |
|---|---|---|---|
| 1 | Mock T24 nằm lẫn trong app, Clearing In tự cộng số dư vào bảng `accounts` | Mock T24 là **package riêng, schema `t24` riêng**, Clearing In chỉ gọi qua interface `CoreBankingClient` bằng HTTP | Có ranh giới rõ ràng, timeout xảy ra thật, sau này tách app không phải sửa nghiệp vụ |
| 2 | 3 trạng thái + `sub_status` | Giữ 3 trạng thái cốt lõi, thêm `RECEIVED`, `PROCESSING`, `POSTING_UNKNOWN`, `RETURNED`; bỏ `sub_status`; có state machine | Không còn tổ hợp trạng thái vô nghĩa, xử lý được trường hợp app sập giữa chừng |
| 3 | Timeout = lỗi, retry tự động | Timeout = **chưa rõ kết quả**, phải inquiry trước khi hạch toán lại; Mock T24 idempotent theo `posting_ref` | Chống cộng tiền 2 lần |
| 4 | DLQ + `system_retry_logs` + scheduler (3 cơ chế chồng nhau) | DLT **chỉ** cho bản tin hỏng; retry dựa trên DB + scheduler (`SKIP LOCKED`) | Mỗi cơ chế một vai trò |
| 5 | Redis `SETNX` theo mã FT | `UNIQUE (channel, source_ref)` trong DB là chốt chặn; Redis chỉ chặn sớm, ghi key **sau khi commit** | Tránh chặn nhầm khi xử lý lỗi |
| 6 | Schema thiếu bản tin gốc và lịch sử | Thêm `raw_message`, bảng `payment_events` (timeline + audit); `value_date` kiểu `DATE`; bỏ `system_retry_logs` | Khớp với giao diện, có audit trail |
| 7 | Kafka ở Sprint 4 cùng Redis và Monitoring | Sprint 1–4 nhận điện đồng bộ; Kafka + Redis gom vào Sprint 5 | Giảm tải, học chắc phần lõi trước |
| 8 | Không có kiểm thử | Có chiến lược test và danh sách kịch bản bắt buộc cho từng sprint | Tự kiểm chứng được locking, idempotency |
| 9 | 5 tuần | Sprint 0 (học nền) + 6 sprint, khoảng 10 tuần làm ngoài giờ | Khả thi hơn |

---

## 1. Mục tiêu, phạm vi & nguyên tắc thiết kế

### 1.1 Mục tiêu

- Luyện **Java + Spring Boot backend** qua bài toán nghiệp vụ ngân hàng: transaction, locking, idempotency, security, messaging, xử lý lỗi kỹ thuật.
- Có một sản phẩm chạy được từ đầu đến cuối bằng `docker compose up` + chạy backend/frontend, đủ để demo và giải thích.

### 1.2 Giả định

- Dự án học tập, chạy **1 instance** trên máy cá nhân, không có dữ liệu thật.
- **T24 và 4 kênh (CITAD HO, CITAD HCM, VCB, BIDV) đều tự mock.** Format bản tin và mã ngân hàng là tự quy ước.
- Chỉ xử lý tiền **VND** (vẫn có cột `currency` để mở rộng).

### 1.3 Phạm vi

| Trong phạm vi | Ngoài phạm vi (xem [§13](#13-mở-rộng-sau)) |
|---|---|
| Nhận điện 4 kênh, parse, kiểm tra, hạch toán tự động (STP) | Điện đi (Clearing Out), tạo bản tin hoàn trả thật |
| **Điện về** (sửa và chạy lại điện lỗi), **Treo** (xử lý điện chưa ghi Có được: ghi Có TK KH hoặc chuyển vào TK trung gian), **Cắt treo** (Báo có / Trả lại), cả ba theo Maker–Checker; duyệt theo lô bất đồng bộ (Sprint 5) | Đối soát cuối ngày với NHNN / ngân hàng đối tác |
| Đối soát số dư TK trung gian (TTTN) ↔ danh sách điện đang ở TK TTTN | Cắt treo một phần, gộp nhiều điện; chia điện, hậu kiểm, điều chỉnh sau duyệt, SLA |
| Monitoring: danh sách bút toán lỗi, inquiry, chuyển xử lý lại; tự retry lỗi tạm thời, circuit breaker | Chạy nhiều instance, HA (ShedLock đã cấu hình từ Sprint 5 nhưng chỉ kiểm chứng 2 instance ở giai đoạn 2) |
| Dashboard trong ngày, xuất báo cáo Excel dạng streaming | Refresh token, SSO, quản lý user qua giao diện |
| Kafka, Redis (Sprint 5) | Prometheus/Grafana, quy đổi ngoại tệ |

### 1.4 Nguyên tắc thiết kế (bất biến — mọi đoạn code phải tuân theo)

| Mã | Nguyên tắc |
|---|---|
| **P1** | Code Clearing In **không bao giờ** đọc/ghi trực tiếp schema `t24`. Mọi giao tiếp đi qua `CoreBankingClient`. Package `mockt24` không import gì từ các package nghiệp vụ khác (trừ `common`). |
| **P2** | **Không gọi T24 bên trong `@Transactional`.** Mỗi lần ghi DB là một transaction ngắn; lời gọi HTTP nằm giữa các transaction. |
| **P3** | Mọi thay đổi trạng thái điện đều đi qua `PaymentStateMachine` và sinh đúng 1 bản ghi `payment_events`. |
| **P4** | DB là nguồn sự thật. Ràng buộc `UNIQUE` là chốt chặn trùng cuối cùng; Redis chỉ để tăng tốc hoặc khóa mềm. |
| **P5** | Timeout khi hạch toán = **chưa rõ kết quả**. Không bao giờ hạch toán lại khi chưa inquiry. |
| **P6** | Tiền dùng `BigDecimal` / `NUMERIC(19,4)`, tuyệt đối không dùng `double`. |
| **P7** | Thời điểm lưu `TIMESTAMPTZ` ↔ `Instant`; ngày giá trị lưu `DATE` ↔ `LocalDate`; múi giờ nghiệp vụ `Asia/Ho_Chi_Minh`. |
| **P8** | **Tiền chỉ di chuyển bằng bút toán T24.** Mỗi lần tiền di chuyển (ghi Có KH, chuyển vào TK TTTN, Báo có, Trả lại) là một bút toán có `posting_ref` riêng. Điện chưa hạch toán được thì nằm ở hàng chờ (Điện về / Treo) và tiền vẫn ở Nostro. Không bao giờ "đổi trạng thái thay cho hạch toán". |

---

## 2. Tech stack

| Nhóm | Lựa chọn | Dùng từ | Ghi chú |
|---|---|---|---|
| Ngôn ngữ | Java 21 (LTS) | S1 | Dùng `record`, `switch` pattern, `sealed` khi phù hợp |
| Framework | Spring Boot 3.x (Web, Validation, Data JPA, Security, Actuator) | S1 | |
| Build | Maven | S1 | Một module ở giai đoạn đầu |
| DB | PostgreSQL 16 + **Flyway** | S1 | `ddl-auto: validate`, schema do Flyway quản lý |
| Mapping | Lombok + MapStruct | S1 | Entity ↔ DTO |
| Security | Spring Security 6 + `jjwt` | S1 | Tự viết `JwtAuthenticationFilter` |
| API docs | springdoc-openapi | S1 | Swagger UI để thử API |
| HTTP client | Spring `RestClient` | S2 | Gọi Mock T24, cấu hình connect/read timeout |
| Resilience | Resilience4j (`resilience4j-spring-boot3`) | S4 | Circuit breaker + retry cho lời gọi đọc |
| Messaging | Spring for Apache Kafka | S5 | Manual ack, Dead Letter Topic |
| Cache/Lock | Spring Data Redis | S5 | Chặn trùng sớm, khóa mềm, `@Cacheable` |
| Khóa scheduler | ShedLock (`shedlock-spring` + provider Redis) | S5 | Mỗi job chỉ chạy ở một instance; tắt được bằng cấu hình khi không có Redis |
| Báo cáo | FastExcel (hoặc Apache POI SXSSF) | S6 | Streaming |
| Test | JUnit 5, Mockito, AssertJ, **Testcontainers**, Awaitility, ArchUnit | S1 | Xem [§11](#11-chiến-lược-kiểm-thử) |
| Frontend | Angular (standalone components) + NG-ZORRO | S1 | |
| Hạ tầng local | Docker Compose (profile `core`, `full`) | S1 | `core` = Postgres; `full` = + Redis, Kafka, Kafka UI |

---

## 3. Kiến trúc tổng thể

### 3.1 Sơ đồ thành phần

```mermaid
flowchart LR
    subgraph FE["Angular + NG-ZORRO"]
        UI["Dashboard · Điện về · Treo · Cắt treo · Monitoring · Báo cáo"]
    end

    subgraph APP["Spring Boot app (1 deployable)"]
        direction TB
        API["REST Controllers + JWT Security"]
        ING["ingest: Parser theo kênh + Simulator"]
        STP["stp: Validation chain + PostingExecutor (DIRECT / HOLD / CUT_CREDIT / CUT_RETURN)"]
        SM["payment: PaymentStateMachine + payment_events + work_cases"]
        MAN["casework: hồ sơ Maker–Checker · repair (Điện về) · holding (Treo) · suspense (Cắt treo)"]
        MON["monitoring: RetryJob · RecoveryJob · Inquiry · chuyển xử lý lại"]
        RPT["dashboard + report"]
        CBC["corebanking: CoreBankingClient (RestClient + Resilience4j)"]
        subgraph T24["mockt24 (package riêng, /mock-t24/api)"]
            T24API["Accounts (KH + Nostro + TK TTTN + TK chờ hoàn trả) · Postings · Inquiry · Simulation mode"]
        end
    end

    PGC[("PostgreSQL schema clearing")]
    PGT[("PostgreSQL schema t24")]
    KAFKA[["Kafka (Sprint 5)"]]
    REDIS[("Redis (Sprint 5)")]

    UI -->|HTTP JSON + JWT| API
    API --> ING
    API --> MAN
    API --> MON
    API --> RPT
    ING --> STP
    STP --> SM
    MAN --> STP
    MAN --> SM
    MON --> SM
    STP --> CBC
    MAN --> CBC
    MON --> CBC
    CBC -->|HTTP localhost| T24API
    T24API --> PGT
    SM --> PGC
    RPT --> PGC
    KAFKA -.-> ING
    ING -.-> REDIS
```

**Vì sao gọi Mock T24 qua HTTP dù nằm chung app?** Vì như vậy read timeout, connection error, latency đều **xảy ra thật** ở tầng HTTP client, không phải giả lập bằng `if`. Khi muốn tách Mock T24 thành app riêng, chỉ cần đổi `clearing.t24.base-url`.

> Bản đầy đủ theo từng góc nhìn (ngữ cảnh, container, thành phần, triển khai) ở `architecture.md` §2–§4, §7.

### 3.2 Hai giai đoạn nhận điện

| Giai đoạn | Sprint | Nguồn điện | Cổng vào |
|---|---|---|---|
| A — Đồng bộ | 1–4 | Simulator gọi API | `MessageIngestGateway` → gọi thẳng `IngestService` |
| B — Bất đồng bộ | 5+ | Simulator publish lên Kafka | `MessageIngestGateway` → Kafka producer; consumer gọi `IngestService` |

Simulator chỉ biết `MessageIngestGateway`, nên chuyển từ A sang B chỉ cần đổi bean (theo `@ConditionalOnProperty("clearing.ingest.mode")`).

### 3.3 Luồng STP chuẩn

Điện được **lưu trước, xử lý sau**. Sau khi `RECEIVED` commit, `IngestService` phát `PaymentReceivedEvent`; một `@TransactionalEventListener(phase = AFTER_COMMIT)` + `@Async` sẽ kích hoạt STP. Cách này dùng chung cho cả giai đoạn A và B.

```mermaid
sequenceDiagram
    autonumber
    participant SRC as Simulator / Kafka
    participant ING as IngestService
    participant STP as StpService
    participant DB as PostgreSQL clearing
    participant T24 as Mock T24 (HTTP)

    SRC->>ING: raw message (channel, payload)
    ING->>ING: parse theo kênh thành IncomingMessage
    ING->>DB: TX1 INSERT payment RECEIVED + event
    Note over ING,DB: Trùng (channel, source_ref) thì bỏ qua, trả về bản ghi cũ
    ING-->>STP: PaymentReceivedEvent (AFTER_COMMIT, async)
    STP->>DB: TX2 RECEIVED sang PROCESSING + event
    STP->>T24: GET /accounts/{acc}
    alt Lỗi người hưởng (TK không tồn tại / không phải TK KH / khóa / đóng, sai tên)
        STP->>DB: TX3 sang HOLDING + hồ sơ TREO (ORIGINAL)
    else Lỗi dữ liệu (INVALID_FORMAT, CURRENCY_NOT_SUPPORTED)
        STP->>DB: TX3 sang REPAIR + hồ sơ DIEN_VE (ORIGINAL)
    else Lỗi kỹ thuật khi tra cứu (503, timeout, CB mở)
        STP->>DB: TX3 sang POSTED_ERROR (chưa hạch toán nên an toàn)
    else Hợp lệ
        STP->>T24: POST /postings (posting_ref, Nợ Nostro / Có TK KH)
        alt 200 OK
            STP->>DB: TX3 sang POSTED_SUCCESS (t24_ref)
        else 422 lỗi phía TK Có
            STP->>DB: TX3 sang HOLDING + hồ sơ TREO
        else 422 phía TK Nợ / 409 (Cần kiểm tra)
            STP->>DB: TX3 sang REPAIR + hồ sơ DIEN_VE
        else 503, connect error, CB mở
            STP->>DB: TX3 sang POSTED_ERROR (next_retry_at)
        else Read timeout
            STP->>DB: TX3 sang POSTING_UNKNOWN
        end
    end
```

STP **không bao giờ tự sinh bút toán thứ hai** cho một điện lỗi. Điện lỗi luôn dừng ở một hàng chờ có người phụ trách: **Treo** (`HOLDING`) hoặc **Điện về** (`REPAIR`), kèm một hồ sơ xử lý tạo trong cùng transaction ([§5.7](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung)). Lỗi tạm thời thì `RetryJob` tự chạy lại; hết lượt mới chuyển sang Điện về ([§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)).

---

## 4. Thiết kế Mock T24

### 4.1 Trách nhiệm

- Sở hữu **tài khoản** và **bút toán** (schema `t24`). Đây là nơi duy nhất thay đổi số dư.
- Có 4 loại tài khoản (`account_type`):

| Loại | Ví dụ | Theo dõi số dư? | Được âm? | Vai trò |
|---|---|---|---|---|
| `CUSTOMER` | `1903456789` | Có | Không | TK khách hàng nhận tiền |
| `NOSTRO` | `VND-NOSTRO-CITAD-HO` | **Không** (chỉ ghi bút toán) | — | Nguồn tiền về của từng kênh. Không khóa dòng, không cập nhật số dư để tránh mọi bút toán của một kênh bị xếp hàng trên một dòng |
| `SUSPENSE` | `VND-SUSP-CITAD-HO` | Có | **Không** | **TK trung gian (TTTN)** của từng kênh: giữ tiền của điện Treo đã duyệt vào TTTN, chờ Báo có / Trả lại |
| `RETURN_PENDING` | `VND-RTN-CITAD-HO` | Có | Không | TK chờ hoàn trả (điện đi hoàn trả nằm ngoài phạm vi) |

- Cung cấp 4 API nghiệp vụ: tra cứu tài khoản, tra số dư TK nội bộ, hạch toán (idempotent), truy vấn kết quả hạch toán.
- Cung cấp API quản trị để **bật/tắt các kịch bản lỗi** phục vụ học tập.

### 4.2 API của Mock T24

Prefix `/mock-t24/api`, bảo vệ bằng header `X-Internal-Key` (không dùng JWT).

| Method | Path | Mô tả | Phản hồi |
|---|---|---|---|
| GET | `/accounts/{accountNo}` | Tra cứu tài khoản | `200 {accountNo, accountName, accountType, status, currency}` · `404 ACC_NOT_FOUND` |
| GET | `/accounts/{accountNo}/balance` | Số dư TK nội bộ (`SUSPENSE`, `RETURN_PENDING`), dùng cho đối soát | `200 {accountNo, balance, asOf}` · `404` · `422 NOT_INTERNAL_ACCOUNT` |
| POST | `/postings` | Hạch toán một bút toán Nợ / Có (ghi Có KH, chuyển vào TK TTTN, Báo có, Trả lại) | `200 {postingRef, t24Ref, postedAt, duplicated}` · `409 POSTING_REF_CONFLICT` · `422 {code}` · `503 {code}` |
| GET | `/postings/{postingRef}` | Inquiry: đã hạch toán chưa | `200 {t24Ref, postedAt}` · `404` |
| GET | `/admin/simulation` | Xem chế độ giả lập hiện tại | |
| PUT | `/admin/simulation` | Đổi chế độ giả lập | |
| GET | `/admin/accounts` | Danh sách TK (cho Simulator chọn) | |
| PUT | `/admin/accounts/{accountNo}/status` | Khóa / mở khóa TK cho demo và kịch bản test (buổi 46, B5) | `200 AccountResponse` · `404 ACC_NOT_FOUND` |

Body `POST /postings` (cùng một API cho mọi chặng, chỉ khác cặp TK Nợ / Có):

```json
{
  "postingRef": "CITAD_HO-CT2610140000123",
  "debitAccount": "VND-NOSTRO-CITAD-HO",
  "creditAccount": "1903456789",
  "amount": "15000000",
  "currency": "VND",
  "narrative": "Thanh toan hop dong 12"
}
```

Ví dụ Báo có: `"postingRef": "CITAD_HO-CT2610140000123-C42"`, `"debitAccount": "VND-SUSP-CITAD-HO"`, `"creditAccount": "1903456790"`.

**Quy tắc hạch toán trong Mock T24 (một transaction):**

1. Kiểm tra chế độ giả lập (xem 4.3).
2. Nạp TK Nợ và TK Có. `SELECT … FOR UPDATE` **các TK có theo dõi số dư** (bỏ qua `NOSTRO`), **theo thứ tự `id` tăng dần**. Chặng Treo vào TTTN (Có TK TTTN) và chặng cắt treo (Nợ TK TTTN) đều chạm vào TK TTTN; nếu khóa theo thứ tự "Nợ trước, Có sau" thì hai bút toán ngược chiều có thể deadlock.
3. Nếu `idempotencyEnabled` và đã có bút toán cùng `postingRef` → trả lại kết quả cũ với `duplicated = true`, **không** hạch toán lại. Nếu cùng `postingRef` mà khác số tiền hoặc khác cặp TK → `409 POSTING_REF_CONFLICT`.
4. Kiểm tra (vi phạm → `422 {code}`):
   - TK Nợ phải là TK nội bộ (`NOSTRO` / `SUSPENSE`) và `ACTIVE` → nếu không: `INVALID_DEBIT_ACCOUNT`. Mock không cho ghi Nợ TK khách hàng.
   - TK Có `LOCKED` / `CLOSED` → `ACC_LOCKED` / `ACC_CLOSED`.
   - TK Nợ có theo dõi số dư mà số dư < số tiền → `INSUFFICIENT_BALANCE`. **Không thể cắt treo nhiều hơn số đang ở TK TTTN.**
5. Trừ số dư TK Nợ (nếu theo dõi), cộng số dư TK Có, ghi `ledger_entries` (số dư trước/sau của cả hai bên), sinh `t24Ref = FT + yyMMdd + seq`.

> Bút toán trùng `postingRef` luôn rơi vào cùng một cặp TK, nên khóa dòng ở bước 2 đủ để bước 3 kiểm tra trùng an toàn khi có nhiều request đồng thời. Với chặng `DIRECT` và `HOLD`, TK Nợ là Nostro (không khóa) nên thứ tự khóa quy về khóa một TK Có. Cột `posting_ref` chỉ có **index thường**, không `UNIQUE`, để còn tắt được idempotency và quan sát hậu quả (kịch bản T7).
>
> TK TTTN là **điểm nóng**: mọi bút toán vào / ra TK TTTN của một kênh xếp hàng trên cùng một dòng. Chấp nhận được vì số điện phải đưa vào TTTN nhỏ. Đây cũng là chủ đề tốt để giải thích khi phỏng vấn.

### 4.3 Chế độ giả lập

Lưu trong bộ nhớ (`AtomicReference<SimulationConfig>`), đổi qua API admin hoặc màn hình Monitoring.

| Chế độ | Hành vi của Mock T24 | Kết quả mong đợi ở Clearing In |
|---|---|---|
| `ONLINE` | Xử lý bình thường | `POSTED_SUCCESS`; điện lỗi người hưởng vào `HOLDING`, lỗi dữ liệu vào `REPAIR` |
| `SLOW` | `sleep(slowDelayMs)` (mặc định 8s > read timeout 5s) **trước** khi xử lý, rồi vẫn hạch toán | `POSTING_UNKNOWN` → inquiry thấy đã hạch toán → `POSTED_SUCCESS` |
| `COB_RUNNING` | Trả ngay `503 {code: T24_COB}` | `POSTED_ERROR` → `RetryJob` chạy lại khi về `ONLINE`; COB kéo dài quá 5 lần retry thì vào hàng chờ |
| `POSTED_THEN_TIMEOUT` | Hạch toán và **commit**, rồi `sleep` quá read timeout | `POSTING_UNKNOWN` → inquiry → `POSTED_SUCCESS`, số dư chỉ tăng 1 lần |
| `RANDOM_FAIL` | `failRatePercent`% request trả `503 T24_UNAVAILABLE` | Một phần vào `POSTED_ERROR`; khi tỷ lệ cao thì circuit breaker mở |

Cờ phụ: `idempotencyEnabled` (mặc định `true`). Tắt để chứng minh vì sao cần idempotency.

```java
public record SimulationConfig(
        SimulationMode mode,
        int slowDelayMs,
        int failRatePercent,
        boolean idempotencyEnabled) {

    public static SimulationConfig defaults() {
        return new SimulationConfig(SimulationMode.ONLINE, 8_000, 30, true);
    }
}
```

### 4.4 `CoreBankingClient` và ánh xạ lỗi

```java
public interface CoreBankingClient {
    AccountInfo getAccount(String accountNo);          // read-only → được retry
    BigDecimal getBalance(String internalAccountNo);   // read-only → được retry (đối soát TK TTTN)
    PostingResult post(PostingCommand command);        // KHÔNG retry tự động
    Optional<PostingResult> inquire(String postingRef);// read-only → được retry
}
```

Bảng dưới là ánh xạ **ở tầng client**. Trạng thái điện cuối cùng còn phụ thuộc vào chặng đang chạy, xem [§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi).

| Tình huống ở tầng HTTP | Exception (package `corebanking`) | Đã hạch toán chưa? | Trạng thái điện (chặng DIRECT) |
|---|---|---|---|
| `200` | — | Rồi | `POSTED_SUCCESS` |
| `404` / `422` kèm mã phía **TK Có** (`ACC_NOT_FOUND`, `ACC_LOCKED`, `ACC_CLOSED`) | `T24BusinessException(code)` | Chắc chắn chưa | `HOLDING` (hàng chờ Treo) |
| `422` kèm mã phía **TK Nợ** (`INVALID_DEBIT_ACCOUNT`, `INSUFFICIENT_BALANCE`) | `T24BusinessException(code)`, `needsInvestigation() = true` | Chắc chắn chưa | `REPAIR` (hàng chờ Điện về), **không** retry tự động (lỗi cấu hình / sai lệch, cần người kiểm tra) |
| `409 POSTING_REF_CONFLICT` | `T24BusinessException(code)`, `needsInvestigation() = true` | Chắc chắn chưa | Như dòng trên |
| `503` (`T24_COB`, `T24_UNAVAILABLE`) | `T24UnavailableException` | Chắc chắn chưa | `POSTED_ERROR` (tự retry; hết lượt → `REPAIR`) |
| Connection refused | `T24UnavailableException` | Chắc chắn chưa | `POSTED_ERROR` |
| Circuit breaker đang mở (`CallNotPermittedException`) | `T24UnavailableException` | Chưa gọi | `POSTED_ERROR` |
| **Read timeout khi `post`** | `T24TimeoutException` | **Không rõ** | `POSTING_UNKNOWN` |
| Read timeout khi `getAccount` / `inquire` | `T24TimeoutException` | Không liên quan (chỉ đọc) | `POSTED_ERROR` / giữ nguyên |

`HttpCoreBankingClient` dùng `RestClient` với `connectTimeout = 2s`, `readTimeout = 5s`, truyền header `X-Correlation-Id`. Lỗi HTTP được dịch sang các exception trên bằng `ResponseErrorHandler` / `onStatus(...)`.

---

## 5. Nghiệp vụ điện về & State machine

### 5.1 Kênh và format bản tin (tự quy ước)

| Kênh | Format | Parser |
|---|---|---|
| `CITAD_HO`, `CITAD_HCM` | Text phân cách `\|` (dùng chung format, khác trung tâm) | `CitadPipeParser` |
| `VCB` (song phương) | JSON | `VcbJsonParser` |
| `BIDV` (song phương) | XML | `BidvXmlParser` |

**CITAD** — thứ tự trường: `prefix|center|valueDate|sourceRef|senderBank|senderAccount|senderName|receiverAccount|receiverName|amount|currency|content`

```text
CITAD|HO|20261014|CT2610140000123|01310001|0011001234567|NGUYEN VAN A|1903456789|Tran Thi B|15000000|VND|Thanh toan hop dong 12
```

**VCB:**

```json
{
  "txnRef": "VCB2610140000456",
  "valueDate": "2026-10-14",
  "sender": { "bankCode": "01203001", "account": "0071000123456", "name": "LE VAN C" },
  "beneficiary": { "account": "1903456789", "name": "Trần Thị B" },
  "amount": "5000000",
  "currency": "VND",
  "remark": "Chuyen tien"
}
```

**BIDV:**

```xml
<Payment>
  <Ref>BIDV2610140000789</Ref>
  <ValueDate>2026-10-14</ValueDate>
  <Sender bank="01202001" acct="12010000123456">PHAM VAN D</Sender>
  <Receiver acct="1903456789">TRAN THI B</Receiver>
  <Amount ccy="VND">2500000</Amount>
  <Narrative>Hoan ung</Narrative>
</Payment>
```

**Strategy + registry:**

```java
public interface ChannelMessageParser {
    Set<Channel> supportedChannels();
    IncomingMessage parse(Channel channel, String rawPayload); // ném MessageParseException
}

@Component
public class ParserRegistry {
    private final Map<Channel, ChannelMessageParser> parsers;

    public ParserRegistry(List<ChannelMessageParser> all) {
        this.parsers = new EnumMap<>(Channel.class);
        all.forEach(p -> p.supportedChannels().forEach(c -> parsers.put(c, p)));
    }

    public ChannelMessageParser get(Channel channel) { /* ném lỗi nếu thiếu */ }
}
```

**Model chuẩn hóa** (mọi kênh parse về cùng một `record`):

```java
public record IncomingMessage(
        Channel channel, String sourceRef, LocalDate valueDate,
        String senderBankCode, String senderAccount, String senderName,
        String receiverAccount, String receiverName,
        BigDecimal amount, String currency, String content, String rawPayload) {}
```

- **Khóa chống trùng:** `(channel, source_ref)`.
- **`posting_ref`** gửi sang T24 = `channel + "-" + sourceRef` (tất định, không đổi qua mọi lần retry). Nhờ vậy, ngay cả khi lớp chặn trùng ở Clearing In bị lọt, T24 vẫn nhận ra đây là bút toán trùng. Lần ghi Có lại từ Điện về, chặng Treo và chặng cắt treo dùng `posting_ref` gốc cộng hậu tố theo hồ sơ ([§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)).
- Simulator có `ChannelMessageFormatter` làm chiều ngược lại của parser. Test round-trip: `parse(format(x)) == x`.

### 5.2 Validation chain

Gọi `getAccount` **một lần**, rồi chạy các rule theo thứ tự trên `PaymentContext`. Rule đầu tiên vi phạm sẽ dừng chuỗi.

```java
public interface PaymentRule {
    int order();
    Optional<RuleViolation> check(PaymentContext ctx);
}
```

| Thứ tự | Rule | Mã lỗi |
|---|---|---|
| 1 | `FormatRule`: số tiền > 0, số TK đúng mẫu khai báo, `currency` nằm trong danh mục khai báo | `INVALID_FORMAT`, `CURRENCY_NOT_SUPPORTED` |
| 2 | `AccountExistsRule` | `ACC_NOT_FOUND` |
| 3 | `AccountTypeRule`: TK nhận phải thuộc danh mục loại TK khai báo (mặc định chỉ `CUSTOMER`, nên điện ghi thẳng vào số TK TTTN / Nostro bị chặn) | `ACC_NOT_CUSTOMER` |
| 4 | `AccountStatusRule` | `ACC_LOCKED`, `ACC_CLOSED` |
| 5 | `NameMatchRule` (bỏ qua ở chặng `HOLD` và `CUT_CREDIT` vì Checker đã duyệt TK và tên; vẫn chạy khi Điện về chạy lại STP) | `NAME_MISMATCH` |
| 6 | `BlacklistRule`: số TK người hưởng / tên người hưởng / mã ngân hàng gửi nằm trong black list (§6.9) | `BLACKLISTED` |

Rule 6 thêm ở migration V7 và đặt **sau** 5 rule trên để không phải đánh số lại đặc tả. Hệ quả đã chấp nhận: điện vừa sai TK vừa nằm trong black list sẽ báo lý do của rule chạy trước; khi Maker sửa TK ở Điện về rồi chạy lại STP thì rule 6 bắt được.

Mẫu số TK (rule 1), danh mục loại tiền (rule 1), danh mục loại TK được ghi Có (rule 3) và bảng convert tên (rule 5) **không còn viết cứng trong mã nguồn** — chúng nằm trong `clearing.validation_parameters` / `clearing.name_convert_rules`, sửa qua menu Quản trị tham số (§6.9).

Chặng `HOLD` ghi Có TK KH và chặng `CUT_CREDIT` (Báo có) chạy lại rule 2–4 với TK đích **ngay trước khi** gọi `POST /postings` (quy tắc M5). Validation chain kiểm tra `credit_account` / `credit_name` (lúc nhận điện bằng TK / tên trên điện gốc).

**Chuẩn hóa tên** trước khi so khớp:

```java
public static String normalize(String s) {
    String n = s.replace('đ', 'd').replace('Đ', 'D');
    n = Normalizer.normalize(n, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    return n.toUpperCase(Locale.ROOT)
            .replaceAll("[^A-Z0-9 ]", " ")
            .trim()
            .replaceAll("\\s+", " ");
}
// "Trần  Thị B." -> "TRAN THI B"
```

Từ V7, bước trên nằm ở `common.TextNormalizer` (dùng chung với black list, để giá trị đã khai và giá trị đem so khớp qua đúng một phép biến đổi). `stp.NameNormalizer` gọi nó rồi áp tiếp **bảng convert tên** của kênh (`clearing.name_convert_rules`, §6.9) theo `apply_order`, ví dụ `CTY TNHH` → `CONG TY TNHH`. Dòng `REGEX` hỏng chỉ bị bỏ qua kèm log cảnh báo, không chặn luồng STP — biểu thức được kiểm tra biên dịch ngay lúc Checker duyệt.

### 5.3 Mã lý do và nơi điện đến

Bảng dưới áp dụng cho chặng `DIRECT` (STP lần đầu, hoặc chạy lại từ Điện về). Ở các chặng `HOLD` / `CUT_*`, cùng các mã này nhưng kết quả theo bảng ánh xạ ở [§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi).

| Nhóm | Mã | Trạng thái điện | Hàng chờ |
|---|---|---|---|
| Dữ liệu | `INVALID_FORMAT`, `CURRENCY_NOT_SUPPORTED` | `REPAIR` + hồ sơ `DIEN_VE` | **Điện về** |
| Người hưởng | `ACC_NOT_FOUND`, `ACC_NOT_CUSTOMER`, `ACC_LOCKED`, `ACC_CLOSED`, `NAME_MISMATCH`, `BLACKLISTED` | `HOLDING` + hồ sơ `TREO` | **Treo** |
| Kỹ thuật, chắc chắn chưa hạch toán | `T24_COB`, `T24_UNAVAILABLE`, `T24_CIRCUIT_OPEN` | `POSTED_ERROR`, `RetryJob` tự chạy lại; hết lượt → `REPAIR` với `RETRY_EXHAUSTED` | Monitoring (xem) → Điện về |
| Kỹ thuật, chưa rõ kết quả | `T24_TIMEOUT`, `PROCESSING_STUCK` | `POSTING_UNKNOWN`, inquiry trước khi làm gì khác (P5) | Monitoring (Inquiry) |
| Cần kiểm tra | `INVALID_DEBIT_ACCOUNT`, `INSUFFICIENT_BALANCE`, `POSTING_REF_CONFLICT` | `REPAIR` + hồ sơ `DIEN_VE` ngay, **không** retry tự động | **Điện về** |

`reason_code` lần đầu điện vào Treo (ví dụ `NAME_MISMATCH`) được giữ trong cột `hold_reason_code` để hàng chờ Treo và Cắt treo hiển thị **lý do treo**, kể cả khi `reason_code` sau đó bị ghi đè bởi lỗi của các chặng sau.

### 5.4 Trạng thái điện

Trạng thái điện cho biết **tiền đang nằm ở đâu**. Trạng thái của quy trình duyệt (chờ Maker, chờ Checker…) nằm trên hồ sơ xử lý ([§5.7](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung)), không nằm trên điện.

| Trạng thái | Nhãn | Tiền đang ở | Ý nghĩa | Kết thúc? | Menu |
|---|---|---|---|---|---|
| `RECEIVED` | Đã tiếp nhận | Nostro | Đã lưu, chưa xử lý | Không | — |
| `PROCESSING` | Đang xử lý | Đang chuyển | Đang gọi T24 ở một chặng (có `processing_started_at`) | Không | — |
| `POSTED_SUCCESS` | **Hạch toán thành công** | TK KH | Đã ghi Có TK KH (trực tiếp, qua Treo hoặc qua Báo có), có `t24_ref` | **Có** | — |
| `REPAIR` | **Điện về – chờ sửa** | Nostro | Lỗi dữ liệu / Cần kiểm tra / hết lượt retry ở chặng `DIRECT`; **chưa hạch toán**; có hồ sơ `DIEN_VE` | Không | Điện về |
| `HOLDING` | **Đang treo** | Nostro | Lỗi người hưởng; **chưa hạch toán**; có hồ sơ `TREO` | Không | Treo |
| `SUSPENDED` | **Ở TK trung gian** | TK TTTN | Đã hạch toán Nợ Nostro / Có TK TTTN (`suspense_t24_ref`); có hồ sơ `CAT_TREO` | Không | Cắt treo |
| `POSTED_ERROR` | Hạch toán lỗi | Như trước chặng | Lỗi kỹ thuật ở chặng hiện tại, chắc chắn chưa hạch toán, chờ `RetryJob` | Không | Monitoring |
| `POSTING_UNKNOWN` | Chưa rõ kết quả | Chưa rõ | Timeout / kẹt ở chặng hiện tại | Không | Monitoring |
| `RETURNED` | Đã trả lại | TK chờ hoàn trả | Đã cắt treo sang TK chờ hoàn trả | **Có** | — |

- `PROCESSING`, `POSTED_ERROR`, `POSTING_UNKNOWN` dùng chung cho mọi chặng. Muốn biết đang ở chặng nào thì xem cột `posting_leg`. Ví dụ `POSTED_ERROR` + `CUT_CREDIT` = "Báo có đang lỗi kỹ thuật, tiền vẫn ở TK TTTN".
- `REPAIR`, `HOLDING`, `SUSPENDED` luôn đi kèm **đúng một hồ sơ đang mở** cùng loại (quy tắc M2).

### 5.5 Quy tắc chuyển trạng thái

```mermaid
stateDiagram-v2
    [*] --> RECEIVED
    RECEIVED --> PROCESSING: STP bắt đầu / RecoveryJob
    PROCESSING --> POSTED_SUCCESS: T24 200 (DIRECT, HOLD vào TK KH, CUT_CREDIT)
    PROCESSING --> HOLDING: Lỗi người hưởng (DIRECT) / hạch toán Treo thất bại (HOLD)
    PROCESSING --> REPAIR: Lỗi dữ liệu, Cần kiểm tra (DIRECT)
    PROCESSING --> SUSPENDED: Treo vào TK TTTN OK (HOLD) / cắt treo thất bại (CUT_*)
    PROCESSING --> RETURNED: Trả lại OK (CUT_RETURN)
    PROCESSING --> POSTED_ERROR: Lỗi kỹ thuật, chắc chắn chưa hạch toán
    PROCESSING --> POSTING_UNKNOWN: Timeout khi POST / kẹt quá hạn
    POSTED_ERROR --> PROCESSING: RetryJob chạy lại cùng chặng, cùng ref
    POSTED_ERROR --> REPAIR: Hết lượt retry (DIRECT)
    POSTED_ERROR --> HOLDING: Hết lượt retry (HOLD)
    POSTED_ERROR --> SUSPENDED: Hết lượt retry (CUT_*)
    POSTING_UNKNOWN --> POSTED_SUCCESS: Inquiry 200 (DIRECT, HOLD vào TK KH, CUT_CREDIT)
    POSTING_UNKNOWN --> SUSPENDED: Inquiry 200 (HOLD vào TK TTTN)
    POSTING_UNKNOWN --> RETURNED: Inquiry 200 (CUT_RETURN)
    POSTING_UNKNOWN --> PROCESSING: Inquiry 404, hạch toán lại cùng ref
    REPAIR --> PROCESSING: Checker duyệt Điện về (DIRECT, ref -D)
    HOLDING --> PROCESSING: Checker duyệt Treo (HOLD, ref -H)
    SUSPENDED --> PROCESSING: Checker duyệt Cắt treo (CUT_*, ref -C / -R)
    POSTED_SUCCESS --> [*]
    RETURNED --> [*]
```

| Từ | Sang | Kích hoạt bởi | Actor |
|---|---|---|---|
| `RECEIVED` | `PROCESSING` | STP; hoặc `RecoveryJob` khi điện nằm ở `RECEIVED` quá 1 phút | SYSTEM |
| `PROCESSING` | `POSTED_SUCCESS` / `REPAIR` / `HOLDING` / `SUSPENDED` / `RETURNED` / `POSTED_ERROR` / `POSTING_UNKNOWN` | Kết quả gọi T24, **tùy chặng** (bảng ánh xạ ở [§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)) | SYSTEM |
| `PROCESSING` | `POSTING_UNKNOWN` | `RecoveryJob`: `processing_started_at` quá 5 phút (app sập giữa chừng) | SYSTEM |
| `POSTED_ERROR` | `PROCESSING` | `RetryJob` chạy lại **đúng chặng** đang dở, cùng `current_posting_ref` | SYSTEM |
| `POSTED_ERROR` | `REPAIR` / `HOLDING` / `SUSPENDED` | `RetryJob` hết lượt (quá 5 lần): điện về hàng chờ của chặng ([§6.4](#64-monitoring)) | SYSTEM |
| `POSTING_UNKNOWN` | `POSTED_SUCCESS` / `SUSPENDED` / `RETURNED` | Inquiry `current_posting_ref` trả 200 (đích đến tùy chặng) | SYSTEM / OPERATOR |
| `POSTING_UNKNOWN` | `PROCESSING` | Inquiry trả 404, hạch toán lại cùng chặng, cùng `posting_ref` | SYSTEM / OPERATOR |
| `REPAIR` | `PROCESSING` (`posting_leg = DIRECT`, ref `-D{caseId}`) | Checker duyệt hồ sơ Điện về | CHECKER |
| `HOLDING` | `PROCESSING` (`posting_leg = HOLD`) | Checker duyệt hồ sơ Treo | CHECKER |
| `SUSPENDED` | `PROCESSING` (`posting_leg = CUT_CREDIT` / `CUT_RETURN`) | Checker duyệt hồ sơ Cắt treo | CHECKER |

```java
public enum PaymentStatus {
    RECEIVED, PROCESSING, POSTED_SUCCESS, REPAIR, HOLDING, SUSPENDED,
    POSTED_ERROR, POSTING_UNKNOWN, RETURNED;

    private static final Map<PaymentStatus, Set<PaymentStatus>> ALLOWED = Map.of(
        RECEIVED,        EnumSet.of(PROCESSING),
        PROCESSING,      EnumSet.of(POSTED_SUCCESS, REPAIR, HOLDING, SUSPENDED, RETURNED,
                                    POSTED_ERROR, POSTING_UNKNOWN),
        REPAIR,          EnumSet.of(PROCESSING),
        HOLDING,         EnumSet.of(PROCESSING),
        SUSPENDED,       EnumSet.of(PROCESSING),
        POSTED_ERROR,    EnumSet.of(PROCESSING, REPAIR, HOLDING, SUSPENDED),
        POSTING_UNKNOWN, EnumSet.of(POSTED_SUCCESS, SUSPENDED, RETURNED, PROCESSING),
        POSTED_SUCCESS,  EnumSet.noneOf(PaymentStatus.class),
        RETURNED,        EnumSet.noneOf(PaymentStatus.class));

    public boolean canTransitionTo(PaymentStatus target) {
        return ALLOWED.get(this).contains(target);
    }
}
```

`PaymentStateMachine.transition(payment, target, actor, reasonCode, detail)`: kiểm tra `canTransitionTo` (sai → `InvalidStateTransitionException` → HTTP 409), cập nhật trạng thái + các cột liên quan, ghi `payment_events`. Phải được gọi **bên trong** một transaction.

Ngoài cặp trạng thái, state machine còn kiểm tra **đích đến khớp với chặng** (`posting_leg` hiện tại):

| Đích | Chặng hợp lệ |
|---|---|
| `POSTED_SUCCESS` | `DIRECT`, `HOLD` (đích TK KH), `CUT_CREDIT` |
| `REPAIR` | `DIRECT` |
| `HOLDING` | `DIRECT`, `HOLD` |
| `SUSPENDED` | `HOLD` (đích TK TTTN), `CUT_CREDIT`, `CUT_RETURN` |
| `RETURNED` | `CUT_RETURN` |

Khi đích là `REPAIR` / `HOLDING` / `SUSPENDED`, state machine gọi `WorkCaseLedger.ensureOpen(payment, caseType, reasonCode)` **trong cùng transaction**: nếu điện chưa có hồ sơ mở cùng loại thì tạo hồ sơ `ORIGINAL`; nếu đang có hồ sơ mở **khác loại** thì ném `IllegalStateException` (lỗi lập trình). Vì vậy người gọi phải **đóng hồ sơ cũ trước, rồi mới chuyển trạng thái điện** (ví dụ Treo vào TK TTTN thành công: đóng hồ sơ `TREO` rồi chuyển sang `SUSPENDED`, state machine tạo hồ sơ `CAT_TREO`).

### 5.6 Chặng hạch toán và định tuyến lỗi

**Khái niệm**

- **Điện về:** điện lỗi dữ liệu / cần kiểm tra / hết lượt retry, **chưa có bút toán**. Khi Checker duyệt, hệ thống **chạy lại STP** (chặng `DIRECT`) với dữ liệu Maker đã sửa. Không sinh bút toán nào khác.
- **Treo:** điện lỗi người hưởng, **chưa có bút toán** (tiền ở Nostro). Khi Checker duyệt, hệ thống hạch toán **một** bút toán Nợ Nostro, Có TK KH (Maker đã tìm được TK đúng) hoặc Có **TK trung gian (TTTN)** của kênh (chưa xác định được người hưởng, hoặc sẽ trả lại).
- **Cắt treo:** điện **đã ở TK TTTN**. Khi Checker duyệt, hệ thống hạch toán Nợ TK TTTN, Có TK KH (**Báo có**) hoặc Có TK chờ hoàn trả của kênh (**Trả lại**). Luôn cắt toàn bộ số tiền của điện.

```mermaid
flowchart LR
    STP["STP ghi Có tự động<br/>(chặng DIRECT)"]
    OK(["POSTED_SUCCESS"])
    DV["Điện về<br/>REPAIR · hồ sơ DIEN_VE"]
    TR["Treo<br/>HOLDING · hồ sơ TREO"]
    CT["Cắt treo<br/>SUSPENDED · hồ sơ CAT_TREO"]
    RT(["RETURNED"])
    MON["Monitoring<br/>hồ sơ báo lỗi"]

    STP -->|"200"| OK
    STP -->|"lỗi người hưởng"| TR
    STP -->|"lỗi dữ liệu / cần kiểm tra / hết lượt retry"| DV
    DV -->|"Checker duyệt: chạy lại STP"| STP
    TR -->|"duyệt: Có TK KH"| OK
    TR -->|"duyệt: Có TK TTTN"| CT
    CT -->|"duyệt: Báo có"| OK
    CT -->|"duyệt: Trả lại"| RT
    TR -.->|"bút toán lỗi"| MON
    CT -.->|"bút toán lỗi"| MON
    MON -.->|"chuyển xử lý lại"| TR
    MON -.->|"chuyển xử lý lại"| CT
```

**Các chặng hạch toán (`posting_leg`)**

| `posting_leg` | Khi nào | Ghi Nợ | Ghi Có | `posting_ref` | Thành công → |
|---|---|---|---|---|---|
| `DIRECT` | STP lần đầu; hoặc Checker duyệt hồ sơ Điện về | Nostro kênh | TK KH (`credit_account`) | Lần đầu: `{channel}-{sourceRef}`; chạy lại từ Điện về: `{posting_ref}-D{caseId}` | `POSTED_SUCCESS` |
| `HOLD` | Checker duyệt hồ sơ Treo | Nostro kênh | TK KH (`CREDIT_CUSTOMER`) hoặc TK TTTN kênh (`TO_TTTN`) | `{posting_ref}-H{caseId}` | `POSTED_SUCCESS` / `SUSPENDED` + hồ sơ `CAT_TREO` |
| `CUT_CREDIT` | Checker duyệt hồ sơ Cắt treo – **Báo có** | TK TTTN kênh | TK KH | `{posting_ref}-C{caseId}` | `POSTED_SUCCESS` |
| `CUT_RETURN` | Checker duyệt hồ sơ Cắt treo – **Trả lại** | TK TTTN kênh | TK chờ hoàn trả kênh | `{posting_ref}-R{caseId}` | `RETURNED` |

- **Vì sao mỗi lần duyệt một ref theo `caseId`:** lần làm lại (sau khi Operator "chuyển xử lý lại", hoặc Điện về chạy lại STP) có thể đổi TK đích, tức là một bút toán khác, nên cần ref khác. Retry / inquiry của **cùng một hồ sơ** luôn dùng đúng một ref, nên vẫn idempotent.
- **Chỉ bắt đầu chặng mới khi chặng trước chắc chắn chưa hạch toán (P5).** Điện chỉ vào `REPAIR` / `HOLDING` từ kết quả "chắc chắn chưa hạch toán" (lỗi nghiệp vụ, 503, hết lượt retry `POSTED_ERROR`), **không bao giờ** từ `POSTING_UNKNOWN`.
- Cặp TK Nợ / Có của mỗi chặng được `PostingCommandFactory` (5 method `forDirect`/`forHoldToCustomer`/`forHoldToSuspense`/`forCutCredit`/`forCutReturn`, mỗi method chỉ nhận `payment`) suy ra từ `channel`, `posting_leg`, `credit_account` (đã được bên gọi ghi lên điện) và cấu hình ([§9.5](#95-cấu-hình-ứng-dụng-applicationyml-rút-gọn)). TK TTTN và TK chờ hoàn trả luôn lấy từ cấu hình, Maker không nhập (M9). Không lưu cặp TK trên điện.
- **Khác với câu trước ở các bản cũ hơn** (`PostingCommandFactory.build(payment, workCase)` tự suy `posting_ref` từ hồ sơ): factory chỉ đọc `payment.getCurrentPostingRef()`, không tự sinh ref. Bên gọi `PostingExecutor.execute` (`StpService` cho `DIRECT`; `casework.CaseApprovalService` cho `HOLD`/`CUT_CREDIT`/`CUT_RETURN`, buổi 26) tự tính `posting_ref = {payment.posting_ref}-{suffix}{caseId}` và truyền vào tham số `postingRef`/`creditAccount`/`creditName` của `execute`; `PostingExecutor` ghi các giá trị này lên điện (`PaymentStateMachine.startLeg`) trước khi gọi factory. Quyết định chốt ở buổi 26 — giữ nguyên code buổi 22–24, sửa lại đoạn mô tả này cho khớp thay vì refactor `PostingCommandFactory`.
- `current_posting_ref` trên điện luôn là ref của chặng đang chạy hoặc vừa chạy. `RetryJob` / Inquiry chỉ làm việc với cột này.

**Ánh xạ kết quả T24 theo chặng** (`LegResultMapper`)

"Hồ sơ báo lỗi" = hồ sơ `AUTHORISED` + `t24_status = ERROR` + `error_code`, chưa đóng. Hồ sơ này hiện trên Monitoring cho tới khi Operator chuyển xử lý lại ([§6.4](#64-monitoring)).

| Chặng | `200` | Lỗi nghiệp vụ phía TK Có (`ACC_*`) | `503` / connect / CB mở | Read timeout | Cần kiểm tra (`INVALID_DEBIT_ACCOUNT`, `INSUFFICIENT_BALANCE`, `409`) |
|---|---|---|---|---|---|
| `DIRECT` | `POSTED_SUCCESS` | `HOLDING` + hồ sơ `TREO` | `POSTED_ERROR` (tự retry; hết lượt → `REPAIR` + hồ sơ `DIEN_VE`) | `POSTING_UNKNOWN` | `REPAIR` + hồ sơ `DIEN_VE` |
| `HOLD` | `POSTED_SUCCESS` (đích TK KH) / `SUSPENDED` + hồ sơ `CAT_TREO` (đích TTTN) | Về `HOLDING`, hồ sơ báo lỗi | `POSTED_ERROR` (tự retry; hết lượt → `HOLDING`, hồ sơ báo lỗi) | `POSTING_UNKNOWN` | Về `HOLDING`, hồ sơ báo lỗi |
| `CUT_CREDIT` | `POSTED_SUCCESS` | Về `SUSPENDED` (tiền vẫn ở TK TTTN), hồ sơ báo lỗi | `POSTED_ERROR` (tự retry; hết lượt → `SUSPENDED`, hồ sơ báo lỗi) | `POSTING_UNKNOWN` | Về `SUSPENDED`, hồ sơ báo lỗi |
| `CUT_RETURN` | `RETURNED` | Về `SUSPENDED`, hồ sơ báo lỗi | `POSTED_ERROR` (tự retry; hết lượt → `SUSPENDED`, hồ sơ báo lỗi) | `POSTING_UNKNOWN` | Về `SUSPENDED`, hồ sơ báo lỗi |

- Khi chặng `DIRECT` chạy lại từ một hồ sơ `DIEN_VE`, kết quả cuối **đóng hồ sơ đó**: `POSTED_SUCCESS` → `SUCCESS`; điện rơi lại vào Treo / Điện về → `ERROR` kèm mã lỗi, và state machine tạo hồ sơ mới ở hàng chờ tương ứng. Hồ sơ Điện về không bao giờ lên Monitoring.
- Khi chặng **bắt đầu**: `retry_count = 0`, `next_retry_at = null`, cập nhật `posting_leg` và `current_posting_ref` trong cùng transaction với lần chuyển sang `PROCESSING`.

**Luồng duyệt một hồ sơ** (ví dụ Treo; Điện về và Cắt treo đi đúng khung này, chỉ khác chặng)

```mermaid
sequenceDiagram
    autonumber
    actor MK as Maker
    actor CK as Checker
    participant SVC as HoldingCaseService (khung casework)
    participant EXE as PostingExecutor
    participant DB as PostgreSQL clearing
    participant T24 as Mock T24

    MK->>SVC: Nhận GD, chọn hướng (TK KH hoặc TK TTTN), gửi duyệt
    SVC->>DB: hồ sơ ORIGINAL sang PENDING
    CK->>SVC: Duyệt (version)
    SVC->>DB: TX1 hồ sơ PROCESSING, posting_ref = ...-H42 · điện HOLDING sang PROCESSING, leg = HOLD
    SVC-->>EXE: Sau commit (ngoài transaction)
    opt Đích là TK KH
        EXE->>T24: GET /accounts/{TK KH} (kiểm tra lại M5)
    end
    EXE->>T24: POST /postings (...-H42) Nợ Nostro / Có TK KH hoặc TK TTTN
    alt 200 OK
        EXE->>DB: TX2 hồ sơ AUTHORISED SUCCESS (đóng) · điện POSTED_SUCCESS, hoặc SUSPENDED + hồ sơ CAT_TREO mới
    else Lỗi nghiệp vụ / Cần kiểm tra
        EXE->>DB: TX2 hồ sơ AUTHORISED ERROR (lên Monitoring) · điện về HOLDING
    else 503 / CB mở
        EXE->>DB: TX2 điện POSTED_ERROR, hồ sơ giữ PROCESSING (RetryJob chạy lại ...-H42)
    else Read timeout
        EXE->>DB: TX2 điện POSTING_UNKNOWN, hồ sơ giữ PROCESSING (inquiry ...-H42)
    end
```

**Bất biến** (kiểm chứng bằng test T25 và thẻ đối soát trên Dashboard)

| Mã | Bất biến | Cưỡng chế / phát hiện |
|---|---|---|
| I1 | Số dư TK TTTN kênh X (T24) = Σ `amount` các điện kênh X có `suspense_t24_ref IS NOT NULL AND cleared_at IS NULL` | Đối soát qua `getBalance`; lệch thì cảnh báo đỏ |
| I2 | Mỗi điện có **tối đa 1** bút toán rời Nostro thành công (`DIRECT` hoặc `HOLD`) và **tối đa 1** bút toán rời TK TTTN thành công (`CUT_*`) | Chặng mới chỉ bắt đầu từ `REPAIR` / `HOLDING` / `SUSPENDED` (chắc chắn chưa hạch toán); 1 hồ sơ mở mỗi điện (M2); `@Version` trên điện và hồ sơ; ref theo hồ sơ |
| I3 | TK TTTN không bao giờ âm, tức là không thể cắt treo nhiều hơn số đang ở TK TTTN | `422 INSUFFICIENT_BALANCE` trong Mock T24 + `CHECK (balance >= 0 OR account_type = 'NOSTRO')` ở DB |
| I4 | Khi không còn điện `PROCESSING` / `POSTED_ERROR` / `POSTING_UNKNOWN`: Σ bút toán Nợ Nostro kênh X trên T24 = Σ `amount` điện kênh X ở `POSTED_SUCCESS`, `SUSPENDED`, `RETURNED`; điện ở `REPAIR`, `HOLDING` **không có bút toán nào** | Test T25 |

### 5.7 Hồ sơ xử lý (Maker–Checker dùng chung)

Một **hồ sơ** (`work_cases`) là một lần xử lý một điện ở một hàng chờ. `case_type`: `DIEN_VE` (menu Điện về), `TREO` (menu Treo), `CAT_TREO` (menu Cắt treo). Ba menu dùng chung khung này (package `casework`); mỗi menu có service, API và màn hình riêng.

- Hồ sơ **do hệ thống tạo** (M1): trong cùng transaction với lần điện vào `REPAIR` / `HOLDING` / `SUSPENDED` ([§5.5](#55-quy-tắc-chuyển-trạng-thái)), hoặc khi Operator "chuyển xử lý lại". Không có API tạo hồ sơ bằng tay.
- Trạng thái quy trình (`status`) tách khỏi kết quả hạch toán (`t24_status`), giống cặp `status` / `statusT24` của hệ thống thật.

```mermaid
stateDiagram-v2
    [*] --> ORIGINAL: hệ thống tạo
    ORIGINAL --> PENDING: Maker gửi duyệt
    PENDING --> ORIGINAL: Checker trả về (bắt buộc ghi chú)
    PENDING --> PROCESSING: Checker duyệt
    PROCESSING --> AUTHORISED: có kết quả cuối (t24_status SUCCESS / ERROR)
    AUTHORISED --> [*]: SUCCESS; hoặc ERROR đã chuyển xử lý lại
```

| `status` | Ý nghĩa | `t24_status` | Đóng (`closed_at`)? |
|---|---|---|---|
| `ORIGINAL` | Chờ Maker xử lý | `NULL` | Không |
| `PENDING` | Đã gửi duyệt, chờ Checker | `NULL` | Không |
| `PROCESSING` | Checker đã duyệt, đang hạch toán (kể cả lúc `RetryJob` / inquiry đang chạy) | `NULL` | Không |
| `AUTHORISED` | Đã có kết quả cuối | `SUCCESS` | Có, ngay khi có kết quả |
| `AUTHORISED` | Đã có kết quả cuối, hạch toán lỗi (chắc chắn chưa hạch toán) | `ERROR` | Treo / Cắt treo: khi Operator chuyển xử lý lại (`superseded_by` trỏ sang hồ sơ mới). Điện về: ngay khi có kết quả |

**Thao tác**

| Thao tác | Điều kiện | Ai | Kết quả |
|---|---|---|---|
| Nhận GD | `ORIGINAL`, chưa ai giữ | MAKER | `assignee_id` = mình (M8) |
| Gán | `ORIGINAL`, chưa ai giữ | CHECKER | `assignee_id` = Maker do Checker chỉ định (M8); không ghi đè hồ sơ đã có người giữ |
| Trả lại hàng chờ | `ORIGINAL`, mình đang giữ | MAKER | `assignee_id = NULL` |
| Gỡ | `ORIGINAL`, đang có người giữ | CHECKER | `assignee_id = NULL`; chỉ gỡ được khi còn `ORIGINAL` (không gỡ được hồ sơ đã `PENDING`) |
| Chuyển người xử lý | `ORIGINAL`, đang có người giữ | CHECKER | `assignee_id` = Maker khác, **một câu lệnh nguyên tử** kèm người giữ Checker đang thấy (M8); không làm bằng Gỡ rồi Gán. Tăng `version` để thao tác ghi của Maker cũ bị từ chối |
| Sửa | `ORIGINAL`, mình đang giữ | MAKER | Điện về: TK có, tên, nội dung · Treo: hướng hạch toán (TK KH / TK TTTN), TK KH, nội dung · Cắt treo: Báo có (TK KH) / Trả lại |
| Gửi duyệt | `ORIGINAL`, mình đang giữ | MAKER | `PENDING`; kiểm tra M5; ghi `maker_id`, `submitted_at` |
| Trả về | `PENDING` | CHECKER | `ORIGINAL`, bắt buộc `checker_note`; vẫn giữ người nhận |
| Duyệt | `PENDING` | CHECKER | M3, M4; sinh `posting_ref`; `PROCESSING` rồi chạy chặng ([§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)) |
| Chuyển xử lý lại | `AUTHORISED` + `ERROR`, chưa đóng; chỉ `TREO`, `CAT_TREO` | OPERATOR, ADMIN | Đóng hồ sơ cũ; tạo hồ sơ mới `ORIGINAL` cùng loại, chép hướng xử lý và TK đã nhập, giữ người nhận cũ (M7) |

**Quy tắc nghiệp vụ**

| Mã | Quy tắc | Cách cưỡng chế |
|---|---|---|
| M1 | Hồ sơ chỉ do hệ thống tạo (khi điện vào hàng chờ, hoặc khi chuyển xử lý lại) | Không có API tạo; `WorkCaseLedger.ensureOpen` gọi từ state machine trong cùng transaction |
| M2 | Mỗi điện tối đa 1 hồ sơ **đang mở** | **Partial unique index** `WHERE closed_at IS NULL` |
| M3 | Người duyệt ≠ người gửi duyệt | Service (→ 403 `SELF_APPROVAL_NOT_ALLOWED`) + `CHECK` constraint |
| M4 | Không sửa / duyệt / trả về trùng | `@Version` trên `work_cases`; client gửi kèm `version` đã thấy |
| M5 | TK KH đích (Điện về, Treo → TK KH, Báo có) phải tồn tại, `ACTIVE`, loại **`CUSTOMER`** | Kiểm tra lúc gửi duyệt (→ 400 `INVALID_CREDIT_ACCOUNT`) **và** ngay trước khi hạch toán |
| M6 | Hạch toán toàn bộ số tiền của điện, không một phần | `PostingCommandFactory` luôn dùng `payment.amount` |
| M7 | Chỉ chuyển xử lý lại hồ sơ `AUTHORISED` + `ERROR` chưa đóng (chắc chắn chưa hạch toán). Hồ sơ còn `PROCESSING` (gồm cả khi điện `POSTING_UNKNOWN`) thì không. Hồ sơ lỗi không tự chạy lại | Service (→ 409 `NOT_TRANSFERABLE`) |
| M8 | Chỉ người đang giữ hồ sơ mới được sửa / gửi duyệt; hai Maker không cùng nhận một hồ sơ. Checker có thể **Gán** hồ sơ đang trống cho một Maker cụ thể (cùng câu lệnh nguyên tử, chỉ khác người được gán), **Gỡ** hồ sơ đang có người giữ (chỉ khi còn `ORIGINAL`), hoặc **Chuyển** thẳng sang Maker khác (nguyên tử, chỉ khi còn `ORIGINAL`) | `UPDATE … SET assignee_id = :target WHERE id = :id AND assignee_id IS NULL` (→ 409 `CASE_ALREADY_ASSIGNED`); chuyển: `UPDATE … SET assignee_id = :target, version = version + 1 WHERE id = :id AND status = 'ORIGINAL' AND assignee_id = :from` (0 hàng → 409 `CONCURRENT_MODIFICATION`, hồ sơ không còn `ORIGINAL` → 409 `INVALID_CASE_STATE`); sửa khi không giữ → 403 `CASE_NOT_ASSIGNED_TO_YOU`; gán cho tài khoản không phải Maker ACTIVE → 404 `MAKER_NOT_FOUND`; gỡ hồ sơ chưa ai giữ → 409 `CASE_NOT_ASSIGNED`; gỡ hồ sơ đã `PENDING` → 409 `INVALID_CASE_STATE` |
| M9 | Treo vào TTTN chỉ dùng TK TTTN của đúng kênh; Trả lại chỉ dùng TK chờ hoàn trả của đúng kênh | `PostingCommandFactory` lấy từ cấu hình, Maker không nhập số TK |

Sprint 5 thêm **khóa mềm Redis** `lock:case:{caseId}` khi một người đang mở hồ sơ để sửa hoặc duyệt ([§6.7](#67-kafka--redis-sprint-5)). Khóa mềm chỉ để báo "đang có người xử lý"; thứ giữ đúng dữ liệu vẫn là M2, M4, M8.

---

## 6. Đặc tả 6 chức năng

> Module 0 (Auth) là nền cho các chức năng khác, xem [§10.3](#103-security). Mỗi chức năng ứng với một menu trên giao diện.

### 6.0 Menu và vai trò

| Menu | Nội dung | MAKER | CHECKER | OPERATOR | ADMIN |
|---|---|:-:|:-:|:-:|:-:|
| **Dashboard** | Thống kê trong ngày, thẻ đối soát TK TTTN | ✓ | ✓ | ✓ | ✓ |
| **Điện về** | Tab *Điện lỗi cần sửa* (hồ sơ `DIEN_VE`) · tab *Tra cứu điện* (toàn bộ điện, drawer chi tiết, Simulator) | ✓ | ✓ | ✓ (tra cứu, Simulator) | ✓ (tra cứu, Simulator) |
| **Treo** | Hàng chờ hồ sơ `TREO`: điện chưa hạch toán do lỗi người hưởng | ✓ | ✓ | | |
| **Cắt treo** | Hàng chờ hồ sơ `CAT_TREO`: điện đang ở TK TTTN | ✓ | ✓ | | |
| **Monitoring** | Bút toán lỗi, Inquiry, chuyển xử lý lại, điều khiển Mock T24, thẻ sức khỏe | ✓ (xem) | ✓ (xem) | ✓ | ✓ |
| **Báo cáo** | Xuất Excel | ✓ | ✓ | ✓ | ✓ |
| **Quản trị tham số** | TK hạch toán, Convert tên, Black list, Tham số kiểm tra điện — đề xuất và duyệt ngay trên từng bảng (§6.9) | | ✓ (duyệt) | | ✓ (đề xuất) |

Menu dựng từ `roles` trong `/api/auth/me`; route guard theo bảng này. Backend vẫn kiểm quyền bằng `@PreAuthorize` ([§8](#8-danh-mục-api)). "(xem)" nghĩa là thấy menu và dữ liệu nhưng không có nút thao tác.

**Tra soát** ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)) không phải menu. Đó là một khối trong **chi tiết điện**, nên ở đâu mở được chi tiết điện thì thấy khối này: drawer *Tra cứu điện*, drawer hồ sơ Điện về lỗi, Treo và Cắt treo. Mọi vai trò xem được. MAKER lập, sửa, gửi lại và xóa. CHECKER duyệt và trả về.

**Ba hàng chờ khác nhau thế nào**

| | Điện về | Treo | Cắt treo |
|---|---|---|---|
| Điện vào khi | Lỗi dữ liệu, Cần kiểm tra, hết lượt retry ở chặng `DIRECT` | Lỗi người hưởng ở chặng `DIRECT` | Treo được duyệt vào TK TTTN |
| Trạng thái điện | `REPAIR` | `HOLDING` | `SUSPENDED` |
| Tiền đang ở | Nostro (chưa hạch toán) | Nostro (chưa hạch toán) | TK TTTN |
| Maker làm gì | Sửa TK có, tên, nội dung | Chọn hướng: ghi Có TK KH, hoặc chuyển vào TK TTTN | Chọn Báo có (nhập TK KH) hoặc Trả lại |
| Checker duyệt thì | Chạy lại STP (`DIRECT`, ref `-D`) | 1 bút toán Nợ Nostro (`HOLD`, ref `-H`) | 1 bút toán Nợ TK TTTN (`CUT_*`, ref `-C` / `-R`) |
| Bút toán lỗi thì | Điện tự vào lại hàng chờ phù hợp | Hồ sơ lên Monitoring | Hồ sơ lên Monitoring |

### 6.1 Điện về

**Màn hình (NG-ZORRO)**

- **Tab *Điện lỗi cần sửa*** — `nz-table` các hồ sơ `DIEN_VE` đang mở. Cột: kênh, `source_ref`, số tiền, TK / tên trên điện gốc, mã lỗi (`entry_reason_code` kèm mô tả), số lần đã gửi lại, người đang giữ, tình trạng hồ sơ (*Chờ xử lý* / *Chờ duyệt* / *Đang chạy lại*). Lọc theo kênh, tình trạng, "của tôi".
  - **Maker:** *Nhận GD* / *Trả lại hàng chờ*. Form sửa: TK có (nút "Tra cứu" → tên chủ TK, loại TK, trạng thái), tên người hưởng, nội dung hạch toán; TK Nợ hiển thị Nostro của kênh, không sửa được; ghi chú → **Gửi duyệt**. Điện lỗi do cấu hình (`INVALID_DEBIT_ACCOUNT`…) có thể gửi duyệt mà không sửa gì, sau khi đã sửa cấu hình.
  - **Checker:** tab *Chờ duyệt*; màn hình so sánh hai cột *Điện gốc* ↔ *Dữ liệu đã sửa* (tô màu ô khác nhau) → **Duyệt** / **Trả về** (bắt buộc ghi chú).
- **Tab *Tra cứu điện*** — danh sách **toàn bộ** điện: `nz-table` phân trang phía server; lọc theo ngày giá trị, kênh, trạng thái, `source_ref`, `t24_ref`, TK nhận, khoảng số tiền. Trạng thái hiển thị bằng `nz-tag` theo bảng màu ở [§10.6](#106-hiển-thị-trạng-thái-trên-giao-diện).
  - Drawer chi tiết (`nz-drawer`): thông tin chuẩn hóa · bản tin gốc (`raw_message`, hiển thị dạng code) · dòng thời gian (`nz-timeline` từ `payment_events`) · khối **"Hồ sơ xử lý"** (mọi hồ sơ của điện: loại, người gửi / duyệt, kết quả) · khối **"Bút toán"** (ref, `t24_ref`, Nợ / Có, thời điểm).
  - Simulator (`nz-modal`, quyền OPERATOR / ADMIN): bắn 1 điện (chọn kênh, có thể sửa TK / tên / số tiền) hoặc bắn lô với tỷ lệ kịch bản:

```json
{ "count": 20, "channel": null,
  "mix": { "VALID": 65, "NAME_MISMATCH": 10, "ACC_NOT_FOUND": 10, "ACC_LOCKED": 5,
           "BAD_ACCOUNT_FORMAT": 5, "DUPLICATE": 5 } }
```

**Backend**

1. `IngestService.receive(channel, raw)`: parse → TX1 insert `RECEIVED` (`credit_account = receiver_account`, `credit_name = receiver_name`, `posting_narrative = payment_content`) + event `RECEIVED`. Gặp `DataIntegrityViolationException` trên `uq_payment_source` → trả về bản ghi cũ (không lỗi).
2. `@TransactionalEventListener(AFTER_COMMIT)` + `@Async("stpExecutor")` → `StpService.process(paymentId)`: validation chain rồi giao `PostingExecutor` chạy chặng `DIRECT` ([§3.3](#33-luồng-stp-chuẩn)). Lỗi → `HOLDING` / `REPAIR`; state machine tạo hồ sơ trong cùng transaction.
3. `RepairCaseService` (khung `casework`, [§5.7](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung)). Duyệt:
   - **TX1:** khóa optimistic hồ sơ → M3 → hồ sơ `PROCESSING`, `posting_ref = {payment.posting_ref}-D{caseId}`. Điện `REPAIR → PROCESSING`, `posting_leg = DIRECT`, `current_posting_ref` = ref mới; chép `credit_account`, `credit_name`, `posting_narrative` từ hồ sơ sang điện. Commit.
   - **Ngoài TX:** `StpService` chạy lại **đủ validation chain** (kể cả `NameMatchRule`) rồi `post`.
   - **TX2:** theo bảng ánh xạ chặng `DIRECT` ([§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi)); đóng hồ sơ `DIEN_VE` với `SUCCESS` hoặc `ERROR` + mã lỗi. Điện rơi lại vào Treo / Điện về thì có hồ sơ mới ở hàng chờ đó.
4. Truy vấn danh sách dùng `Specification` + `Pageable`; trả DTO qua MapStruct; tránh N+1.

### 6.2 Treo

Điện vào Treo khi chặng `DIRECT` gặp **lỗi người hưởng** (kể cả lần chạy lại từ Điện về). Điện ở `HOLDING`, **chưa có bút toán**, tiền vẫn ở Nostro của kênh.

**Màn hình**

- Hàng chờ hồ sơ `TREO`, bố cục như tab *Tra cứu điện*: thanh nút thao tác trên các dòng tích chọn, bộ lọc có ô **Status** *Tất cả* / *Chờ xử lý* / *Chờ duyệt* / *Đang hạch toán* (thay cho chia tab — chốt 19/11/2026 theo mẫu giao diện của người học), cột chọn dòng. Cột: kênh, số tiền, TK / tên trên điện gốc, **lý do treo** (`hold_reason_code`), **ngày treo / số ngày treo** (`held_at`), người đang giữ, tình trạng hồ sơ. Đầu trang: số điện và tổng tiền **đang treo** theo kênh (Σ `HOLDING`).
- **Maker** (đã nhận GD) chọn hướng hạch toán:
  - *Ghi Có TK KH:* nhập TK (mặc định là TK trên điện) → nút "Tra cứu" → tên chủ TK, loại TK, trạng thái → nội dung → **Gửi duyệt**. Xem trước bút toán: *Nợ `VND-NOSTRO-CITAD-HO` / Có `1903456790` — 15.000.000*.
  - *Chuyển vào TK trung gian (TTTN):* khi chưa xác định được người hưởng hoặc sẽ trả lại tiền → ghi lý do → **Gửi duyệt**. Xem trước: *Nợ `VND-NOSTRO-CITAD-HO` / Có `VND-SUSP-CITAD-HO`*.
- **Checker:** màn hình so sánh hai cột *Điện gốc + lý do treo* ↔ *Hướng xử lý của Maker + bút toán xem trước* → **Duyệt** / **Trả về** (bắt buộc ghi chú). Sprint 5: **Duyệt đã chọn** ([§6.8](#68-duyệt-theo-lô-sprint-5)).
- **Hậu kiểm** (V9): checkbox **HK** + nút **Xác nhận HK** cho hồ sơ Treo đã xử lý xong, dùng chung đặc tả và `PostAuditService` với Cắt treo — xem khối *Hậu kiểm* ở [§6.3](#63-cắt-treo). Hướng hợp lệ ở menu này là `CREDIT_CUSTOMER` / `TO_TTTN` (HK3); endpoint `POST /api/holding/post-audit`.

**Backend** — `HoldingCaseService` trên khung `casework`; duyệt chạy chặng `HOLD` theo sơ đồ ở [§5.6](#56-chặng-hạch-toán-và-định-tuyến-lỗi):

- **TX1:** hồ sơ `PROCESSING`, `posting_ref = {payment.posting_ref}-H{caseId}`; điện `HOLDING → PROCESSING`, `posting_leg = HOLD`; với *Ghi Có TK KH* thì chép `credit_account`, `credit_name` sang điện.
- **Ngoài TX:** `PostingExecutor`. Với đích TK KH: kiểm tra lại M5 bằng `getAccount` (rule 2–4), rồi `POST /postings`.
- **TX2:**
  - Thành công, đích TK KH → điện `POSTED_SUCCESS` (`t24_ref`); hồ sơ `SUCCESS`, đóng.
  - Thành công, đích TTTN → đóng hồ sơ `TREO` (`SUCCESS`), rồi điện `SUSPENDED` (`suspense_account`, `suspense_t24_ref`, `suspended_at`); state machine **tạo hồ sơ `CAT_TREO`**.
  - Lỗi nghiệp vụ / Cần kiểm tra / hết lượt retry → điện về `HOLDING`; hồ sơ báo lỗi → Monitoring.

### 6.3 Cắt treo

Điện vào Cắt treo khi Treo được duyệt vào TK TTTN. Điện ở `SUSPENDED`, **tiền đang ở TK TTTN** của kênh.

**Màn hình**

- Hàng chờ hồ sơ `CAT_TREO`, bố cục và ô lọc Status như Treo. Cột: kênh, số tiền, **TK TTTN**, **bút toán vào TTTN** (`suspense_t24_ref`), **ngày vào TTTN / số ngày** (`suspended_at`), lý do treo gốc, người đang giữ, tình trạng hồ sơ. Đầu trang: số điện và tổng tiền đang ở TK TTTN theo kênh (vế phải của I1).
- **3 menu con theo bước xử lý** (chốt 19/11/2026 theo mẫu giao diện của người học; lọc bằng tham số `action` của `GET /api/suspense/cases`, xem §8):
  - *Danh sách cắt treo* — hồ sơ **chưa chọn hướng** (`action=NONE`). Maker chọn nhiều dòng, bấm **Chuyển XL báo có** / **Chuyển XL trả lại** = Nhận GD (nếu chưa giữ) rồi đặt hướng `BAOCO` / `TRALAI` (Báo có lấy TK mặc định là TK trên điện — CHECK `chk_credit_account`); hồ sơ rời Danh sách, sang menu con tương ứng.
  - *Báo có* (`action=BAOCO`) / *Trả lại* (`action=TRALAI`) — vế Nợ TK TTTN, vế Có TK KH / TK chờ hoàn trả. Thanh nút: **Gửi duyệt**, **Sửa thông tin** (Maker; hồ sơ chưa ai giữ thì Nhận GD trước; đổi hướng thì hồ sơ sang menu con kia), **Duyệt** (Checker, mở màn so sánh), **Trả lại GD** (Checker trả hồ sơ Chờ duyệt về Maker, bắt buộc ghi chú — tức thao tác *Trả về* §5.7).
  - *Hậu kiểm* — xem khối **Hậu kiểm** bên dưới.
  - Nút có trên mẫu nhưng chưa có trong đặc tả (*Điều chỉnh*, *Hủy điều chỉnh*, *Bảng kê PHT Excel / PDF*, *Xuất màn hình*) hiện nhưng khóa.
- **Maker** chọn:
  - *Báo có:* nhập TK KH → "Tra cứu" → nội dung → **Gửi duyệt**. Xem trước: *Nợ `VND-SUSP-CITAD-HO` / Có `1903456790`*.
  - *Trả lại:* ghi lý do → **Gửi duyệt**. Xem trước: *Nợ `VND-SUSP-CITAD-HO` / Có `VND-RTN-CITAD-HO`*. Trả lại dừng ở TK chờ hoàn trả; sinh điện đi hoàn trả nằm ngoài phạm vi.
- **Checker:** so sánh *Điện gốc + bút toán vào TTTN* ↔ *Đề xuất của Maker + bút toán xem trước* → **Duyệt** / **Trả về**. Sprint 5: **Duyệt đã chọn**.

**Backend** — `SuspenseCaseService`; duyệt chạy chặng `CUT_CREDIT` (Báo có) hoặc `CUT_RETURN` (Trả lại):

- **TX1:** hồ sơ `PROCESSING`, `posting_ref = {payment.posting_ref}-C{caseId}` / `-R{caseId}`; điện `SUSPENDED → PROCESSING`; với Báo có thì chép `credit_account`, `credit_name` sang điện.
- **Ngoài TX:** `PostingExecutor`. Báo có kiểm tra lại M5 rồi `POST /postings` Nợ TK TTTN / Có TK KH; Trả lại thì `POST /postings` Nợ TK TTTN / Có TK chờ hoàn trả.
- **TX2:** thành công → `POSTED_SUCCESS` / `RETURNED`, `t24_ref`, `cleared_at`; hồ sơ `SUCCESS`, đóng. Lỗi → điện về `SUSPENDED` (tiền vẫn ở TK TTTN); hồ sơ báo lỗi → Monitoring.

**Hậu kiểm** (migration V9) — xác nhận một hồ sơ **đã xử lý xong** đã được kiểm tra lại sau xử lý. Áp dụng cho **cả hai menu Treo và Cắt treo** (Điện về không có bước này). Hậu kiểm **không di chuyển tiền và không đổi trạng thái** gì cả (P8): chỉ ghi `work_cases.audited_by` / `audited_at`, cùng tinh thần với Tra soát ([ADR 0016](adr/0016-payment-investigations.md)).

- **Màn hình.** Cột checkbox **HK** trên dòng + nút **Xác nhận HK** chạy trên các dòng đang tích chọn (nhiều dòng một lần). Cột *Người hậu kiểm* / *Thời điểm hậu kiểm*. Ô lọc **Tình trạng hậu kiểm**: *Tất cả* / *Đã hậu kiểm* / *Chưa hậu kiểm*.
- **Hồ sơ đã duyệt xong không còn trong hàng chờ** — duyệt thành công là hồ sơ đóng ngay (`closed_at`), mà hàng chờ chỉ liệt kê hồ sơ đang mở. Nên màn hậu kiểm đọc bằng `GET /api/{holding,suspense}/cases?lifecycle=CLOSED&auditStatus=NOT_AUDITED` (tham số `lifecycle` thêm ở V9, mặc định `OPEN` để ba hàng chờ giữ nguyên hành vi; xem §8).
- **Backend** — `casework.PostAuditService` dùng chung, `POST /api/holding/post-audit` và `POST /api/suspense/post-audit` body `{caseIds}` (CHECKER). Một transaction ngắn, không gọi T24; mỗi hồ sơ ghi một `payment_events` `CASE_POST_AUDITED`. Endpoint khai báo ở từng controller chứ không đặt ở `AbstractCaseController` dùng chung — `RepairController` cũng kế thừa lớp đó, mà Điện về không có hậu kiểm.
- **Mỗi menu chỉ hậu kiểm hồ sơ của mình**: gửi `caseId` của hồ sơ loại khác → `404 CASE_NOT_FOUND`, như mọi thao tác hồ sơ khác.

| Mã | Quy tắc |
|---|---|
| HK1 | `audited_by` và `audited_at` luôn đi cùng nhau; `NULL` = chưa hậu kiểm (CHECK `chk_audited`) |
| HK2 | Chỉ hậu kiểm hồ sơ đã duyệt xong — `status = AUTHORISED` (CHECK `chk_audited_authorised`) |
| HK3 | Thêm nữa, chỉ hậu kiểm hồ sơ **hạch toán thành công** (`t24_status = SUCCESS`) và có hướng xử lý hợp lệ của menu đó (Treo: `CREDIT_CUSTOMER` / `TO_TTTN`; Cắt treo: `BAOCO` / `TRALAI` — kiểm qua `CaseActionPolicy`). Hồ sơ `AUTHORISED` + `ERROR` là hồ sơ báo lỗi — tiền chưa đi, còn chờ chuyển xử lý lại ([§6.4](#64-monitoring)), chưa phải "đã hoàn tất xử lý" |
| HK4 | Hậu kiểm một lần: hồ sơ đã có `audited_by` thì từ chối (409 `INVALID_CASE_STATE`) |
| HK5 | Cả lô được kiểm hết trước khi ghi — một hồ sơ không hợp lệ thì **toàn bộ lô không đổi gì**, người dùng tải lại danh sách rồi chọn lại |
| HK6 | Hậu kiểm không đổi `status` hồ sơ, không đổi trạng thái điện, không sinh bút toán (P2, P3, P8) |

### 6.4 Monitoring

**Màn hình**

- **Ai dùng:** OPERATOR, ADMIN xem và thao tác. MAKER, CHECKER **chỉ xem**: thấy danh sách lỗi, thẻ sức khỏe và chế độ Mock T24 đang chạy, nhưng không có nút Inquiry, Chuyển xử lý lại, không đổi được chế độ. Maker nhờ vậy biết hồ sơ nào của mình đang lỗi để chờ Operator chuyển về hàng chờ.
- Thanh điều khiển Mock T24: chọn chế độ (`ONLINE`, `SLOW`, `COB_RUNNING`, `POSTED_THEN_TIMEOUT`, `RANDOM_FAIL`), các tham số, công tắc `idempotencyEnabled` (MAKER, CHECKER chỉ thấy chế độ hiện tại).
- **Danh sách lỗi**, chia 4 nhóm (tab):

| Nhóm | Gồm | Thao tác |
|---|---|---|
| Ghi Có tự động | Điện chặng `DIRECT` đang `POSTED_ERROR` (chờ tự retry) hoặc `POSTING_UNKNOWN` | Inquiry (dòng `POSTING_UNKNOWN`) |
| Treo | Hồ sơ `TREO` báo lỗi; điện chặng `HOLD` đang `POSTED_ERROR` / `POSTING_UNKNOWN` | **Chuyển xử lý lại** (hồ sơ báo lỗi); Inquiry |
| Báo có | Hồ sơ `CAT_TREO` Báo có báo lỗi; điện chặng `CUT_CREDIT` đang lỗi / chưa rõ | Như trên |
| Trả lại | Hồ sơ `CAT_TREO` Trả lại báo lỗi; điện chặng `CUT_RETURN` đang lỗi / chưa rõ | Như trên |

  Cột: kênh, số tiền, chặng, `current_posting_ref`, mã lỗi, `retry_count`, `next_retry_at`, nhãn (*Đang tự retry* / *Chưa rõ kết quả – cần inquiry* / *Lỗi – chờ chuyển xử lý lại*), người duyệt, thời điểm. Dòng Báo có / Trả lại có cảnh báo *tiền đang ở TK TTTN*. Chọn nhiều dòng → **Chuyển xử lý lại**.
- Không có nút Retry thủ công: lỗi tạm thời do `RetryJob` tự chạy lại; lỗi cần người quyết định đã nằm ở hàng chờ Điện về, hoặc chờ chuyển xử lý lại.
- Thẻ sức khỏe: trạng thái circuit breaker `t24`, DB pool (HikariCP), heap; Sprint 5 thêm Kafka consumer lag. Giai đoạn 2 (buổi 85, ADR 0012): thẻ Kafka đo group `clearing-core` trên `clearing.payments.received` và thêm **cảnh báo DLT** — số sự kiện đang nằm trong `clearing.payments.received.DLT` (`kafka.deadLetter.count`) cùng thời điểm sự kiện gần nhất (`lastAt`). `count > 0` là cảnh báo (thẻ viền vàng), không kéo `status` xuống `DOWN`: sự kiện hỏng không chặn consumer, nên đây là chỗ duy nhất người vận hành thấy có điện bị kẹt giữa `ingest-service` và core.

**Chuyển xử lý lại** (`CaseTransferService`) — `POST /api/monitoring/cases/transfer` body `{caseIds, note}`; mỗi hồ sơ một transaction:

1. Khóa hồ sơ (`@Version`), kiểm M7: `AUTHORISED` + `ERROR`, chưa đóng, loại `TREO` / `CAT_TREO`; điện đang ở `HOLDING` / `SUSPENDED` tương ứng.
2. Đóng hồ sơ cũ (`closed_at`, `transferred_by`, `transferred_at`), tạo hồ sơ mới `ORIGINAL` cùng loại: chép `action`, `credit_account`, `credit_name`, `narrative`, giữ người nhận cũ; ghi `superseded_by` của hồ sơ cũ.
3. Ghi `payment_events` `CASE_TRANSFERRED` (actor = Operator). Điện **không đổi trạng thái**: vẫn `HOLDING` / `SUSPENDED`, tiền vẫn ở chỗ cũ.

Phản hồi: số hồ sơ đã chuyển và danh sách bị từ chối kèm mã (`NOT_TRANSFERABLE`, `CONCURRENT_MODIFICATION`).

**Backend**

| Thành phần | Mô tả |
|---|---|
| Circuit breaker `t24` | Bọc cả 4 phương thức của `CoreBankingClient`; ghi nhận `T24UnavailableException`, `T24TimeoutException`; bỏ qua `T24BusinessException` |
| Retry `t24-read` | **Chỉ** cho `getAccount`, `getBalance` và `inquire` (3 lần, 500ms). `post` không retry tự động |
| `RetryJob` (`@Scheduled(fixedDelay = 30s)`) | Bỏ qua nếu circuit breaker đang `OPEN`. Lấy tối đa 50 điện `POSTED_ERROR` / `POSTING_UNKNOWN` có `next_retry_at <= now()` bằng `FOR UPDATE SKIP LOCKED`. `POSTING_UNKNOWN` → **inquiry `current_posting_ref` trước**; `POSTED_ERROR` → `PostingExecutor` chạy lại **đúng chặng** đang dở (`DIRECT` chạy lại validation chain; `HOLD` đích TK KH và `CUT_CREDIT` kiểm tra lại M5; `HOLD` đích TTTN và `CUT_RETURN` gọi thẳng `post`) |
| Backoff và hết lượt | `next_retry_at = now + [1m, 2m, 5m, 10m, 30m][retry_count]`. Quá 5 lần = **hết lượt**: điện về hàng chờ của chặng — `DIRECT` → `REPAIR` (`RETRY_EXHAUSTED`, hồ sơ `DIEN_VE` mới; nếu chặng chạy từ một hồ sơ `DIEN_VE` thì đóng hồ sơ đó trước); `HOLD` → `HOLDING`; `CUT_*` → `SUSPENDED`; hồ sơ `AUTHORISED` + `ERROR`. Điện `POSTING_UNKNOWN` **không bao giờ** hết lượt sang hàng chờ: inquiry lỗi mãi thì giữ nguyên, hiện trên Monitoring |
| `RecoveryJob` (`@Scheduled(fixedDelay = 60s)`) | `RECEIVED` quá 1 phút → đẩy lại STP; `PROCESSING` quá 5 phút (mọi chặng) → `POSTING_UNKNOWN (PROCESSING_STUCK)`. Sprint 5: dòng duyệt lô `QUEUED` quá 1 phút → phát lại lên Kafka, tối đa 3 lần ([§6.8](#68-duyệt-theo-lô-sprint-5)) |
| ShedLock (Sprint 5) | `@SchedulerLock` trên `RetryJob`, `RecoveryJob`, provider Redis. Chỉ bật khi `clearing.scheduler.lock.enabled = true` (cấu hình `@EnableSchedulerLock` đặt sau `@ConditionalOnProperty`), nên profile `core` không cần Redis. ShedLock chỉ tránh chạy job **thừa**; thứ giữ đúng dữ liệu vẫn là `SKIP LOCKED` + `@Version` (P4) |
| Cập nhật hồ sơ khi chặng kết thúc từ Monitoring | Khi retry / inquiry đưa một chặng có hồ sơ (`HOLD`, `CUT_*`, `DIRECT` chạy từ Điện về) tới kết quả cuối, cập nhật hồ sơ (`AUTHORISED`, `SUCCESS` / `ERROR`; tạo hồ sơ `CAT_TREO` nếu vào TTTN) **trong cùng transaction** (tìm hồ sơ theo `posting_ref`) |

### 6.5 Dashboard

- Thẻ thống kê (`nz-statistic`): tổng số điện và tổng tiền trong ngày; số lượng và tỷ lệ theo nhóm *Thành công / Điện về chờ sửa (`REPAIR`) / **Đang treo** (`HOLDING`) / Ở TK trung gian (`SUSPENDED`) / Lỗi (`POSTED_ERROR` + `POSTING_UNKNOWN`) / Đang xử lý / Đã trả lại*.
- **Thẻ đối soát TK TTTN** (theo từng kênh, **không lọc theo ngày** vì điện có thể nằm ở TK TTTN qua nhiều ngày): *Số dư TK TTTN trên T24* (`getBalance`) ↔ *Σ điện đang ở TK TTTN* (bất biến I1). Khớp thì hiển thị xanh; lệch thì đỏ, kèm số chênh. Thẻ này không cache, để luôn thấy lệch ngay.
- Biểu đồ: số điện theo giờ, phân theo 4 kênh.
- Truy vấn tổng hợp (projection `record`), cache Redis `@Cacheable(cacheNames = "dashboard", key = "#date")` TTL 30 giây (Sprint 6, vì Redis vào ở Sprint 5).

```sql
SELECT channel, status, COUNT(*) AS cnt, SUM(amount) AS total
FROM clearing.incoming_payments
WHERE value_date = :date
GROUP BY channel, status;

SELECT date_trunc('hour', received_at AT TIME ZONE 'Asia/Ho_Chi_Minh') AS hour, channel, COUNT(*)
FROM clearing.incoming_payments
WHERE value_date = :date
GROUP BY 1, 2
ORDER BY 1;

-- Σ điện đang ở TK TTTN theo kênh (vế phải của I1)
SELECT channel, COUNT(*) AS cnt, SUM(amount) AS total
FROM clearing.incoming_payments
WHERE suspense_t24_ref IS NOT NULL AND cleared_at IS NULL
GROUP BY channel;
```

### 6.6 Báo cáo

| Mã báo cáo | Nội dung | Bộ lọc |
|---|---|---|
| `payments` | Tổng hợp điện về | Từ ngày – đến ngày, kênh, trạng thái |
| `suspense-outstanding` | Điện đang ở TK TTTN (`suspense_t24_ref` có, `cleared_at` rỗng): lý do treo gốc, TK TTTN, `suspense_t24_ref`, ngày vào TTTN, **số ngày**, tình trạng hồ sơ cắt treo; dòng tổng theo kênh để đối chiếu số dư TK TTTN | Đến ngày, kênh |
| `suspense-movements` | Phát sinh TK TTTN trong kỳ: bút toán vào TTTN (Có, chặng `HOLD`) và cắt treo (Nợ, chặng `CUT_*`) kèm ref, người duyệt; số dư đầu kỳ / cuối kỳ suy ra | Từ ngày – đến ngày, kênh |
| `posting-journal` | Danh sách điện đã hạch toán kèm `t24_ref` (ghi Có trực tiếp, qua Treo và qua Báo có) | Từ ngày – đến ngày, kênh |

**Kỹ thuật streaming** — điểm dễ sai: `StreamingResponseBody` chạy trên **luồng khác, sau khi controller đã return**, nên không còn transaction hay persistence context. Cách làm:

- Bên trong lambda, dùng `TransactionTemplate` (read-only) + `JdbcTemplate` với `setFetchSize(1000)` và `RowCallbackHandler`. Driver PostgreSQL chỉ stream khi `autoCommit = false` + có `fetchSize`.
- Ghi từng dòng vào FastExcel worksheet, `flush` theo lô (ví dụ mỗi 5.000 dòng).
- Mục tiêu kiểm chứng: xuất 100.000 dòng với `-Xmx256m` không bị `OutOfMemoryError`.

**Bảng xem trước** (bổ sung buổi 52) — màn Báo cáo hiển thị dữ liệu trước khi xuất, dạng "bảng kê": nhóm theo **ngày nhóm** (gập / mở được) rồi theo **kênh**, STT đánh lại trong từng kênh, phân trang phía server. `GET /api/reports/{type}/preview` (cùng bộ lọc với `/export`, thêm `page` từ 0, `size` mặc định 100, tối đa 500) trả:

- `groups`: số dòng theo ngày nhóm × kênh trên **toàn kỳ lọc** (để tiêu đề nhóm đúng khi nhóm trải qua nhiều trang); kênh theo thứ tự CITAD HO, CITAD HCM, VCB, BIDV.
- `content`: một trang dòng, sắp ngày nhóm → kênh (cùng thứ tự) → thời điểm → id. Cột bám theo file Excel cùng tên; `payments` có thêm bút toán, ngân hàng chuyển (`sender_bank_code` + tên người chuyển), nội dung, Maker / Checker của hồ sơ gần nhất.
- Ngày nhóm: `payments` = ngày giá trị; `suspense-outstanding` = ngày vào TK TTTN; `suspense-movements`, `posting-journal` = ngày hạch toán (giờ VN).

Hai câu SQL (đếm theo nhóm, lấy trang) chạy trong một transaction read-only `REPEATABLE_READ` để cùng một ảnh chụp dữ liệu. Xuất PDF chưa hỗ trợ (nút hiện nhưng khóa).

### 6.7 Kafka & Redis (Sprint 5)

**Kafka**

| Hạng mục | Thiết kế |
|---|---|
| Topic | `clearing.incoming.raw` (3 partition), key = `channel:sourceRef` |
| Giá trị | Envelope JSON `{channel, payload, sentAt, correlationId}` |
| DLT | `clearing.incoming.raw.DLT` — **chỉ** cho bản tin không parse được |
| Consumer | `AckMode.MANUAL_IMMEDIATE`, concurrency 3 |
| Error handler | `DefaultErrorHandler(DeadLetterPublishingRecoverer, FixedBackOff(1s, 2))`; `NonRetryableException` (lớp gốc, gồm `MessageParseException`) khai báo là non-retryable → đi thẳng vào DLT |
| Topic duyệt lô | `clearing.case.approve` (3 partition), key = `paymentId`; DLT `clearing.case.approve.DLT` ([§6.8](#68-duyệt-theo-lô-sprint-5)) |

**Phân loại lỗi ở consumer** (dùng chung cho mọi consumer; hai lớp gốc đặt trong `common`):

| Lớp gốc | Ví dụ | Error handler làm gì |
|---|---|---|
| `NonRetryableException` | `MessageParseException`, payload thiếu trường bắt buộc | Không thử lại, chuyển thẳng vào DLT |
| `RetryableException` | DB tạm thời không kết nối được, lỗi hạ tầng khác | Thử lại theo `FixedBackOff`, hết lượt thì vào DLT |
| Không phải lỗi | Trùng `uq_payment_source`; hồ sơ bị từ chối nghiệp vụ khi duyệt lô | Ghi nhận kết quả và ack, **không ném exception** |

Lỗi T24 (`T24*Exception`) không bao giờ thoát ra tới consumer: `PostingExecutor` đã chuyển chúng thành trạng thái điện (`POSTED_ERROR` / `POSTING_UNKNOWN`) hoặc hồ sơ báo lỗi để Monitoring xử lý. Consumer không tự thử lại lời gọi hạch toán (P5).

Luồng consumer:

1. Parse envelope → gọi `IngestService.receive(...)` (TX1 lưu `RECEIVED`).
2. **Ack ngay sau khi TX1 commit.** Từ lúc này DB là nguồn sự thật, việc của Kafka đã xong; STP chạy bất đồng bộ như giai đoạn A.
3. Gặp trùng (`uq_payment_source`) → coi là đã xử lý, ack.
4. App sập sau commit nhưng trước ack → Kafka gửi lại → bước 3 xử lý. Điện `RECEIVED` chưa được STP xử lý sẽ do `RecoveryJob` nhặt lại.

**Redis**

| Mục đích | Key | Thiết kế |
|---|---|---|
| Chặn trùng sớm | `idem:{channel}:{sourceRef}` | **Kiểm tra trước** khi insert; **ghi key sau khi TX1 commit** (TTL 24h). Không ghi trước, để tránh chặn nhầm khi xử lý lỗi giữa chừng. DB `UNIQUE` vẫn là chốt chặn cuối |
| Khóa mềm hồ sơ | `lock:case:{caseId}` | `SET NX PX 300000` khi một người mở hồ sơ để sửa hoặc duyệt (Điện về, Treo, Cắt treo) qua `POST /api/{menu}/cases/{id}/lock`, value = username; người khác thấy "Đang được xử lý bởi maker01". Sửa / gửi duyệt / duyệt / trả về từ chối khi **người khác** đang giữ khóa (409 `CASE_LOCKED`); không ai giữ thì cho qua — khóa là cảnh báo, M4 và M8 mới là thứ giữ đúng dữ liệu. Redis lỗi hoặc khóa tắt thì bỏ qua (fail-open, `architecture.md` L3). Nhả khóa bằng Lua compare-and-delete (`/unlock`, và tự nhả khi hồ sơ rời tay người gọi: gửi duyệt, duyệt, trả về, trả lại hàng chờ); Checker gán / chuyển / gỡ người xử lý thì xóa thẳng khóa của người giữ cũ |
| Cache dashboard | `dashboard::{date}` | `@Cacheable`, TTL 30 giây |
| Khóa scheduler | do ShedLock quản lý | Một key cho mỗi job, có `lockAtMostFor` ([§6.4](#64-monitoring)) |

### 6.8 Duyệt theo lô (Sprint 5)

**Vì sao cần.** Duyệt đồng bộ giữ request của Checker cho tới khi T24 trả lời, tối đa 5 giây mỗi điện. Duyệt 30 điện một lần thì không thể chờ như vậy. Hệ thống thật giải quyết bằng cách nhận lô, trả lời ngay, rồi xử lý từng điện ở consumer. Phần này làm đúng ý đó nhưng **không viết lại luồng duyệt**: consumer gọi lại chính `CaseApprovalService.approve(...)` của khung `casework`. Áp dụng cho **Treo** và **Cắt treo**; Điện về vẫn duyệt từng hồ sơ.

**Quy tắc**

| Mã | Quy tắc | Cách cưỡng chế |
|---|---|---|
| B1 | Mọi quy tắc M1–M9 chỉ được kiểm ở `approve`, không kiểm lại ở API nhận lô | API nhận lô chỉ kiểm hình thức: 1 đến `batch-max-size` dòng, không trùng `caseId`, đúng loại hồ sơ của menu (→ 400 `VALIDATION_ERROR`) |
| B2 | Một hồ sơ hỏng không làm hỏng cả lô | Mỗi dòng một message, một kết quả riêng |
| B3 | Message giao lại (trùng) không sinh bút toán thứ hai và không ghi kết quả sai | Dòng không còn `QUEUED` → ack ngay; `approve` vẫn được `@Version` (M4) và `posting_ref` bảo vệ |
| B4 | Không mất dòng khi app sập giữa "commit lô" và "publish" | `RecoveryJob` phát lại dòng `QUEUED` quá 1 phút, tối đa 3 lần; quá thì `SKIPPED` với `DISPATCH_FAILED` |
| B5 | Kết quả hạch toán không lưu hai nơi | Dòng của lô chỉ ghi **có duyệt được hay không**; kết quả hạch toán đọc từ `work_cases.status` / `t24_status` |

**Trạng thái một dòng (`approval_batch_items.status`)**

| Trạng thái | Ý nghĩa |
|---|---|
| `QUEUED` | Đã ghi nhận, chờ consumer |
| `APPROVED` | Đã qua TX1 của `approve`, chặng đã chạy. Thành công, lỗi hay đang chờ Monitoring thì xem `t24_status` của hồ sơ |
| `SKIPPED` | Không duyệt được; `result_code` là mã lỗi nghiệp vụ (`CONCURRENT_MODIFICATION`, `SELF_APPROVAL_NOT_ALLOWED`, `INVALID_CASE_STATE`, `CASE_NOT_FOUND`, `DISPATCH_FAILED`) |

Lô **không có cột trạng thái**: "xong" nghĩa là không còn dòng `QUEUED`, tính lúc đọc. Nhờ vậy hai consumer xử lý xong hai dòng cuối cùng lúc cũng không làm lô kẹt ở "đang xử lý".

**Luồng**

```mermaid
sequenceDiagram
    autonumber
    actor CK as Checker
    participant API as HoldingController / SuspenseController
    participant DB as PostgreSQL clearing
    participant K as Kafka clearing.case.approve
    participant C as ApprovalBatchConsumer
    participant APV as CaseApprovalService.approve

    CK->>API: POST approve-batch (items: caseId + version, note)
    API->>DB: TX ghi approval_batches + các dòng QUEUED
    API-->>K: Sau commit: mỗi dòng 1 message, key = paymentId
    API-->>CK: 202 {batchId, total}
    K->>C: message
    C->>DB: Đọc dòng
    alt Dòng không còn QUEUED
        C->>K: ack (message trùng)
    else Hồ sơ đã được chính Checker của lô duyệt
        C->>DB: Dòng sang APPROVED (lần giao trước đã chạy TX1)
        C->>K: ack
    else Bình thường
        C->>APV: approve(caseId, version, checker, note)
        Note over APV: Như §5.6: TX1, gọi T24 ngoài TX, TX2
        alt Bị từ chối nghiệp vụ
            C->>DB: Dòng sang SKIPPED + result_code
        else Đã duyệt
            C->>DB: Dòng sang APPROVED
        end
        C->>K: ack
    end
    CK->>API: GET approval-batches/{id} (2 giây một lần)
```

- **Key = `paymentId`:** mọi message của cùng một điện vào cùng partition, nên được xử lý tuần tự.
- **Ack sau khi ghi kết quả dòng.** Lời gọi T24 nằm trong `approve` (ngoài transaction, P2) và bị chặn bởi read timeout 5 giây, nên không vượt `max.poll.interval`.
- **Sập giữa TX1 của `approve` và lúc ghi dòng:** message được giao lại, hồ sơ đã được chính Checker của lô duyệt nên dòng được ghi `APPROVED` (nhánh thứ hai của sơ đồ). Điện đang `PROCESSING` do `RecoveryJob` chuyển sang `POSTING_UNKNOWN` rồi inquiry như mọi chặng khác.
- **Publish sau commit** bằng `@TransactionalEventListener(AFTER_COMMIT)`. Đây cùng loại rủi ro với K2 (`architecture.md` §10); B4 là lưới đỡ. Giai đoạn 2 có thể thay bằng Transactional Outbox.
- Consumer dùng `AckMode.MANUAL_IMMEDIATE`, concurrency 3, cùng error handler với consumer nhận điện ([§6.7](#67-kafka--redis-sprint-5)).
- Tính năng chỉ bật khi `clearing.casework.batch-approve.enabled = true` (cần Kafka). Khi tắt, các API của lô không được đăng ký; duyệt đồng bộ vẫn chạy bình thường.

**Phản hồi `GET /api/approval-batches/{id}`**

```json
{
  "batchId": 7, "caseType": "CAT_TREO", "total": 20, "queued": 0, "approved": 18, "skipped": 2, "done": true,
  "items": [
    { "caseId": 42, "status": "APPROVED", "caseStatus": "AUTHORISED", "t24Status": "SUCCESS", "paymentStatus": "POSTED_SUCCESS" },
    { "caseId": 43, "status": "APPROVED", "caseStatus": "AUTHORISED", "t24Status": "ERROR", "paymentStatus": "SUSPENDED" },
    { "caseId": 44, "status": "SKIPPED", "resultCode": "CONCURRENT_MODIFICATION" }
  ]
}
```

**Màn hình.** Tab *Chờ duyệt* của Treo và Cắt treo có ô chọn nhiều dòng và nút **Duyệt đã chọn** (ghi chú chung cho cả lô). Sau khi gửi, một `nz-modal` hiển thị thanh tiến độ và kết quả từng dòng, hỏi lại API mỗi 2 giây cho tới khi `done = true`. Trả về vẫn làm từng hồ sơ vì bắt buộc ghi chú riêng.

### 6.9 Quản trị tham số (migration V7)

**Vì sao cần.** Trước V7, những thứ nghiệp vụ muốn đổi thường xuyên lại nằm cứng ở hai chỗ không đổi được lúc đang chạy: số TK Nostro / TTTN / chờ hoàn trả của từng kênh ở `application.yml` (đổi phải khởi động lại app), còn mẫu số TK, danh mục loại tiền, danh mục loại TK được ghi Có và quy tắc chuẩn hóa tên thì nằm trong mã nguồn (đổi phải build lại).

**Bốn màn hình**

| Màn hình | Bảng | Ai đọc khi chạy |
|---|---|---|
| **TK hạch toán** | `posting_accounts` | `PostingCommandFactory` (cả 4 chặng), `PaymentHistoryService`, `SuspenseReconciliationService`, `GET /api/casework/posting-accounts` |
| **Convert tên** | `name_convert_rules` | `stp.NameNormalizer` → `NameMatchRule` (rule 5) |
| **Black list** | `blacklist_entries` | `BlacklistRule` (rule 6) |
| **Tham số kiểm tra điện** | `validation_parameters` | `FormatRule` (rule 1), `AccountTypeRule` (rule 3) |

**Màn hình** (chốt 27/11/2026 theo mẫu giao diện "Khai báo thông tin …" của người học). Mỗi bảng một màn, cùng bố cục: thanh nút *Thêm mới* / *Duyệt* / *Xóa* / *Sửa thông tin* / *Xuất màn hình* chạy trên dòng tích chọn; ô lọc cột chính của bảng, *User nhập*, *User duyệt*, *Trạng thái*; phân trang. Dòng cha là giá trị **đang có hiệu lực** (cột Hành động / User nhập / Thời gian nhập / User duyệt / Thời gian duyệt lấy từ đề xuất đã duyệt gần nhất của dòng); đề xuất *Cập nhật* / *Xóa* đang chờ hiện thành **dòng con** ngay dưới dòng cha, đề xuất *Tạo mới* đang chờ là dòng riêng. Checker duyệt / trả về ngay trên màn bảng (modal so sánh giá trị hiện tại ↔ đề xuất); cột *Lịch sử* mở nhật ký `parameter_changes` của dòng. **Không có màn hàng chờ duyệt riêng** — bản đầu có menu con *Chờ duyệt*, bỏ đi vì trùng với dòng con trên từng bảng. `GET /api/parameters/changes?table=` vẫn dùng để dựng dòng con và cột người nhập / duyệt.

**Quy tắc**

| Mã | Quy tắc | Cách cưỡng chế |
|---|---|---|
| G1 | Tham số chỉ đổi khi Checker duyệt; đề xuất đang chờ không ảnh hưởng luồng chạy | Giá trị thật chỉ được ghi trong transaction duyệt |
| G2 | Người duyệt khác người đề xuất (M3) | `chk_param_maker_ne_checker` + kiểm trong `ParameterChangeService` → 403 `SELF_APPROVAL_NOT_ALLOWED` |
| G3 | Checker duyệt đúng giá trị Maker đã gửi (M4) | Thân đề xuất lưu JSON ở `new_value`; `version` của đề xuất kiểm tường minh → 409 `CONCURRENT_MODIFICATION` |
| G4 | Mỗi dòng tham số chỉ có tối đa một đề xuất đang chờ | `uq_one_pending_param_change` → 409 `PARAMETER_CHANGE_PENDING` |
| G5 | Không kênh nào được mất TK hạch toán | Không cho xóa TK đang hiệu lực (chỉ cho đổi số TK); `PostingAccountValidator` kiểm đủ 4 kênh × 3 vai trò lúc khởi động |
| G6 | Validation chain không được mất tham số | Không cho xóa dòng `channel = 'ALL'` của `validation_parameters` |
| G7 | Giá trị `REGEX` phải biên dịch được | Kiểm lúc đề xuất và kiểm lại lúc duyệt → 400 `INVALID_PARAMETER_VALUE` |
| G8 | Thay đổi có hiệu lực ngay, không chờ hết TTL | Xóa cache `parameters` **sau khi** transaction duyệt commit (xóa trước thì luồng khác nạp lại đúng giá trị cũ chưa commit) |

**Cache.** Mỗi loại tham số là một entry trong cache `parameters` (TTL 30 giây, cùng cơ chế với Dashboard: `TtlCacheManager` hoặc Redis theo `clearing.cache.type`). Một entry chứa cả bảng chứ không phải mỗi dòng một entry, vì validation chain chạy trên **mọi** điện nên cần đúng một lần tra cho mỗi loại.

**Nhật ký.** `parameter_changes` vừa là hàng chờ duyệt vừa là nhật ký: dòng `APPROVED` / `REJECTED` giữ lại `old_value` và `new_value` dạng JSON. Không dùng lại `work_cases` vì bảng đó bắt buộc `payment_id`, mà thay đổi tham số không gắn với điện nào.

**Hiệu lực theo ngày.** `posting_accounts` và `blacklist_entries` có `effective_from` / `effective_to`: đóng bản cũ rồi mở bản mới thay vì xóa, để tra lại được TK đã dùng tại thời điểm hạch toán. `uq_posting_account_active` giữ mỗi kênh × vai trò × loại tiền đúng một bản đang hiệu lực.

### 6.10 Tra soát điện đã hạch toán (migration V8)

**Vì sao cần.** Sau khi điện đã ghi Có cho khách (`POSTED_SUCCESS`), nghiệp vụ vẫn có lúc phải lập **tra soát**, ví dụ "TRA LAI … DO TEN VA TAI KHOAN KHONG KHOP …". Đây là văn bản có người lập và người duyệt, gắn với một điện, kèm **mã KBNN 4 số** và **mã đơn vị**. Ở giai đoạn này tra soát **chỉ được ghi nhận** trong hệ thống. Không sinh bản tin gửi ra kênh, không gọi T24, không đổi trạng thái điện, không di chuyển tiền (P8). Nếu sau này cần thật sự trả lại tiền thì đó là một chặng hạch toán mới, phải có đặc tả riêng.

**Ở đâu.** Tra soát là khối cuối của **chi tiết điện** (`PaymentDetail`), nên hiện ở mọi nơi mở chi tiết điện: drawer *Tra cứu điện*, drawer hồ sơ Điện về lỗi, Treo và Cắt treo. Khối chỉ hiện khi điện ở `POSTED_SUCCESS`.

**Vòng đời một tra soát** (bảng `clearing.payment_investigations`):

```mermaid
stateDiagram-v2
    [*] --> PENDING: Maker "Gửi duyệt TS" (tạo mới)
    PENDING --> PENDING: Maker sửa và "Gửi duyệt TS" lại
    PENDING --> APPROVED: Checker "Duyệt TS"
    PENDING --> RETURNED: Checker "Trả về TS" (bắt buộc ghi chú)
    RETURNED --> PENDING: Maker sửa và "Gửi duyệt TS" lại
    PENDING --> DELETED: Maker "Xóa TS"
    RETURNED --> DELETED: Maker "Xóa TS"
    APPROVED --> [*]
    DELETED --> [*]
```

- Tra soát **đang mở** là tra soát ở `PENDING` hoặc `RETURNED`.
- "Gửi lại" chỉ đổi trạng thái và nội dung **của chính bản ghi đó**, không tạo bản ghi mới. Mỗi lần gửi lại, `maker_id` và `submitted_at` thành người và thời điểm gửi lần cuối. `checker_id`, `checker_note` và `decided_at` được xóa trắng. Ghi chú trả về cũ vẫn còn trong `payment_events`.
- `APPROVED` và `DELETED` là trạng thái cuối. Sau khi một tra soát đã duyệt, Maker được lập tra soát **mới** cho cùng điện, nên một điện có thể có nhiều tra soát (lịch sử).
- Xóa là **xóa mềm**: dòng giữ lại với `status = DELETED`, `deleted_by`, `deleted_at`.

**Quy tắc**

| Mã | Quy tắc | Cưỡng chế |
|---|---|---|
| TS1 | Chỉ lập tra soát cho điện `POSTED_SUCCESS`. Đây là trạng thái cuối ([§5.5](#55-quy-tắc-chuyển-trạng-thái)) nên kiểm một lần lúc tạo là đủ, không cần khóa điện | Service → 409 `INVESTIGATION_NOT_ALLOWED` |
| TS2 | Mỗi điện có **tối đa một** tra soát đang mở (`PENDING` / `RETURNED`). Đã có thì Maker sửa và gửi lại tra soát đó, không lập thêm | Partial unique index `uq_one_open_investigation_per_payment`. Service kiểm trước; hai Maker tạo cùng lúc thì index chặn → 409 `INVESTIGATION_OPEN_EXISTS` (P4) |
| TS3 | Người duyệt hoặc trả về phải khác người gửi duyệt lần cuối (`maker_id`), giống M3 | `chk_inv_maker_ne_checker` + service → 403 `SELF_APPROVAL_NOT_ALLOWED` |
| TS4 | Mọi thao tác ghi trên một tra soát đã có (gửi lại, duyệt, trả về, xóa) gửi kèm `version` người dùng đã thấy. Service **so tường minh** với `version` đã nạp, không chỉ gán vào entity (bài học B6). Checker duyệt đúng nội dung mình đã đọc: Maker gửi lại giữa chừng thì `version` đổi | → 409 `CONCURRENT_MODIFICATION` |
| TS5 | Thao tác phải khớp trạng thái: duyệt / trả về chỉ khi `PENDING`; gửi lại / xóa chỉ khi đang mở | → 409 `INVALID_INVESTIGATION_STATE` |
| TS6 | Trả về bắt buộc có ghi chú. Nội dung 1–500 ký tự (bỏ khoảng trắng hai đầu). Mã KBNN đúng 4 chữ số. Mã đơn vị 1–20 ký tự chữ in hoa hoặc số (ví dụ `VN0010002`). Cả ba trường **bắt buộc** | Bean Validation → 400 `VALIDATION_ERROR`; CHECK ở DB là chốt cuối |
| TS7 | Tra soát không đổi `status` điện, không gọi `CoreBankingClient`, không sinh bút toán (P2, P8). Mỗi thao tác ghi **đúng 1** event không đổi trạng thái vào `payment_events` (`from_status = to_status = POSTED_SUCCESS`, giống `INQUIRY`): `INVESTIGATION_SUBMITTED` (tạo và gửi lại, `detail.resubmit`), `INVESTIGATION_RETURNED` (`detail.note`), `INVESTIGATION_APPROVED`, `INVESTIGATION_DELETED`. `detail` luôn có `investigationId`, `leg`, `postingRef` | Ghi event trong cùng transaction với thao tác. Event qua `payment`, package `investigation` không tự insert vào `payment_events` |

**Thao tác và vai trò**

| Nút (theo mẫu) | Ai | Điều kiện | Kết quả |
|---|---|---|---|
| *Gửi duyệt TS* (chưa có tra soát đang mở) | MAKER | Điện `POSTED_SUCCESS` (TS1, TS2) | Tạo dòng `PENDING` |
| *Gửi duyệt TS* (đang có tra soát mở) | MAKER (bất kỳ, không cần "nhận GD") | `PENDING` / `RETURNED`, đúng `version` | Cập nhật nội dung, về `PENDING` |
| *Duyệt TS* | CHECKER ≠ người gửi | `PENDING`, đúng `version` | `APPROVED`, ghi `checker_id`, `decided_at` |
| *Trả về TS* | CHECKER ≠ người gửi | `PENDING`, đúng `version`, có ghi chú | `RETURNED`, ghi `checker_id`, `checker_note`, `decided_at` |
| *Xóa TS* | MAKER | `PENDING` / `RETURNED`, đúng `version` | `DELETED` |

Mẫu giao diện gốc chỉ có ba nút *Gửi duyệt TS / Duyệt TS / Xóa TS*. Nút **Trả về TS** được thêm vào để Maker sửa và gửi lại đúng bản ghi cũ (chốt 27/11/2026). Không có bước "nhận GD": tra soát không có hàng chờ và không có người giữ. Hai Maker cùng sửa thì `version` (TS4) chặn người lưu sau.

**Màn hình** (theo mẫu của người học):

- Dòng 1: *Nội dung tra soát* trải hết chiều ngang.
- Dòng 2: *Mã KBNN 4 số*, *Mã đơn vị*, *Inputer: {username} - {dd/MM/yyyy HH:mm:ss}*, *Authoriser: {username} - {thời điểm}*.
- Dòng 3: các nút canh phải, *Xóa TS* màu đỏ.
- Khối hiện tra soát đang mở nếu có. Nếu không có, MAKER thấy form trống để lập mới, các vai trò khác thấy tra soát đã duyệt gần nhất (chỉ đọc) hoặc dòng "Chưa có tra soát".
- Tra soát `RETURNED` hiện ghi chú trả về của Checker ngay trên form.
- Điện có từ hai tra soát trở lên thì bên dưới có bảng *Lịch sử tra soát* (mọi trạng thái, mới trước).
- Nút ẩn / khóa theo vai trò và trạng thái chỉ để dễ dùng. Backend vẫn là nơi chặn.

**Vì sao bảng riêng** ([ADR 0016](adr/0016-payment-investigations.md)): `work_cases` là hàng chờ của điện **chưa** hạch toán. Mỗi hồ sơ gắn chặng, `posting_ref`, `t24_status`, và M2 chỉ cho mỗi điện một hồ sơ mở. Gộp tra soát vào đó sẽ làm sai M1 (hồ sơ chỉ hệ thống tạo), M2, cùng các CHECK về `posting_ref` / `t24_status`. `parameter_changes` lưu JSON chung cho mọi bảng tham số, không có `payment_id`.

---

## 7. Thiết kế Database

### 7.1 Tổng quan

- Một database `clearing_in`, hai schema: **`clearing`** (ứng dụng) và **`t24`** (Mock T24). Flyway quản lý cả hai: `spring.flyway.schemas=clearing,t24`.
- Tổng cộng 16 bảng: `clearing` 14 bảng (2 bảng duyệt lô thêm ở Sprint 5, 5 bảng tham số thêm ở V7, 1 bảng tra soát thêm ở V8), `t24` 2 bảng.

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : has
    ROLES ||--o{ USER_ROLES : granted
    USERS ||--o{ WORK_CASES : "maker / checker / nguoi giu"
    INCOMING_PAYMENTS ||--o{ PAYMENT_EVENTS : timeline
    INCOMING_PAYMENTS ||--o{ WORK_CASES : "ho so xu ly"
    WORK_CASES |o--o| WORK_CASES : "superseded_by"
    USERS ||--o{ APPROVAL_BATCHES : checker
    APPROVAL_BATCHES ||--|{ APPROVAL_BATCH_ITEMS : gom
    WORK_CASES ||--o{ APPROVAL_BATCH_ITEMS : "duoc duyet trong"
    INCOMING_PAYMENTS ||--o{ PAYMENT_INVESTIGATIONS : "tra soat"
    USERS ||--o{ PAYMENT_INVESTIGATIONS : "maker / checker"
    T24_ACCOUNTS ||--o{ T24_LEDGER_ENTRIES : "ghi Co"
    T24_ACCOUNTS ||--o{ T24_LEDGER_ENTRIES : "ghi No"
```

> `incoming_payments.posting_ref` / `current_posting_ref` / `work_cases.posting_ref` ↔ `t24.ledger_entries.posting_ref` là liên kết **logic**, không có khóa ngoại (khác hệ thống). Một điện ứng với 1 bút toán (ghi Có trực tiếp, hoặc Treo ghi Có TK KH) hoặc 2 bút toán thành công (Treo vào TK TTTN + cắt treo). Điện ở `REPAIR` / `HOLDING` chưa có bút toán nào.

### 7.2 Flyway migrations

| File | Nội dung |
|---|---|
| `V1__create_schemas.sql` | `CREATE SCHEMA clearing; CREATE SCHEMA t24;` |
| `V2__auth_tables.sql` | `users`, `roles`, `user_roles` + seed 4 role |
| `V3__t24_tables.sql` | `t24.accounts`, `t24.ledger_entries` + seed **12 TK nội bộ** (4 Nostro, 4 TK TTTN, 4 TK chờ hoàn trả). Nạp ở mọi profile vì là cấu hình, không phải dữ liệu mẫu |
| `V4__payment_tables.sql` | `incoming_payments`, `payment_events` |
| `V5__work_cases.sql` | `work_cases` + partial unique index `uq_one_open_case_per_payment` + `UNIQUE (posting_ref)` + các CHECK |
| `V6__approval_batches.sql` | `approval_batches`, `approval_batch_items` (Sprint 5, [§6.8](#68-duyệt-theo-lô-sprint-5)) |
| `V7__system_parameters.sql` | `posting_accounts`, `name_convert_rules`, `blacklist_entries`, `validation_parameters`, `parameter_changes` ([§6.9](#69-quản-trị-tham-số-migration-v7)) + seed giữ nguyên giá trị đang chạy trước V7 (12 TK nội bộ lấy từ `application.yml`, 3 tham số kiểm tra điện lấy từ `FormatRule` / `AccountTypeRule`) |
| `V8__payment_investigations.sql` | `payment_investigations` + partial unique index `uq_one_open_investigation_per_payment` + các CHECK ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)). Không có seed |
| `V9__work_case_post_audit.sql` | `work_cases` thêm `audited_by`, `audited_at` + CHECK `chk_audited` / `chk_audited_authorised` + index `idx_case_pending_audit` (hậu kiểm Cắt treo, [§6.3](#63-cắt-treo)). Không có seed |
| `dev/R__seed_t24_accounts.sql` | 20 tài khoản KH mẫu (15 `ACTIVE`, 3 `LOCKED`, 2 `CLOSED`) — chỉ nạp ở profile `dev` |

User mẫu được tạo bởi `DevDataSeeder` (`@Profile("dev")`, `CommandLineRunner`) để mã hóa mật khẩu bằng `PasswordEncoder`, không hard-code hash.

### 7.3 Schema `clearing`

```sql
CREATE TABLE clearing.users (
    id             BIGSERIAL PRIMARY KEY,
    username       VARCHAR(50)  NOT NULL UNIQUE,
    password_hash  VARCHAR(100) NOT NULL,
    full_name      VARCHAR(100) NOT NULL,
    branch_code    VARCHAR(20),
    status         VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',   -- ACTIVE, LOCKED
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE clearing.roles (
    id    BIGSERIAL PRIMARY KEY,
    code  VARCHAR(30)  NOT NULL UNIQUE,   -- ROLE_MAKER, ROLE_CHECKER, ROLE_OPERATOR, ROLE_ADMIN
    name  VARCHAR(100) NOT NULL
);

CREATE TABLE clearing.user_roles (
    user_id BIGINT NOT NULL REFERENCES clearing.users(id),
    role_id BIGINT NOT NULL REFERENCES clearing.roles(id),
    PRIMARY KEY (user_id, role_id)
);

CREATE TABLE clearing.incoming_payments (
    id                    BIGSERIAL PRIMARY KEY,
    channel               VARCHAR(20)   NOT NULL,          -- CITAD_HO, CITAD_HCM, VCB, BIDV
    source_ref            VARCHAR(50)   NOT NULL,          -- mã tham chiếu của kênh
    posting_ref           VARCHAR(80)   NOT NULL UNIQUE,   -- ref gốc channel-sourceRef (lần ghi Có đầu tiên)
    posting_leg           VARCHAR(20)   NOT NULL DEFAULT 'DIRECT', -- DIRECT, HOLD, CUT_CREDIT, CUT_RETURN
    current_posting_ref   VARCHAR(100)  NOT NULL,          -- ref của chặng đang/vừa chạy; RetryJob, inquiry dùng cột này
    raw_message           TEXT          NOT NULL,
    sender_bank_code      VARCHAR(20),
    sender_account        VARCHAR(30),
    sender_name           VARCHAR(140),
    receiver_account      VARCHAR(30)   NOT NULL,          -- theo điện gốc, không sửa
    receiver_name         VARCHAR(140)  NOT NULL,
    credit_account        VARCHAR(30)   NOT NULL,          -- TK thực hạch toán: lúc nhận = receiver_account;
    credit_name           VARCHAR(140)  NOT NULL,          --   đổi khi Điện về / Treo (TK KH) / Báo có được duyệt
    amount                NUMERIC(19,4) NOT NULL CHECK (amount > 0),
    currency              CHAR(3)       NOT NULL DEFAULT 'VND',
    payment_content       VARCHAR(500),                    -- nội dung trên điện gốc, không sửa
    posting_narrative     VARCHAR(500),                    -- nội dung hạch toán: lúc nhận = payment_content; Điện về / Treo sửa được
    value_date            DATE          NOT NULL,
    status                VARCHAR(20)   NOT NULL,
    reason_code           VARCHAR(30),
    reason_message        VARCHAR(500),
    t24_ref               VARCHAR(30),                     -- bút toán cuối: ghi Có KH (trực tiếp / Treo / Báo có) hoặc sang TK chờ hoàn trả
    hold_reason_code      VARCHAR(30),                     -- lý do treo lần đầu (giữ nguyên dù reason_code bị ghi đè sau)
    held_at               TIMESTAMPTZ,                     -- lần đầu vào HOLDING
    suspense_account      VARCHAR(40),                     -- TK TTTN đã dùng
    suspense_t24_ref      VARCHAR(30),                     -- bút toán vào TK TTTN (chặng HOLD)
    suspended_at          TIMESTAMPTZ,                     -- thời điểm vào TK TTTN
    cleared_at            TIMESTAMPTZ,                     -- thời điểm cắt treo thành công
    retry_count           INT           NOT NULL DEFAULT 0,
    next_retry_at         TIMESTAMPTZ,
    processing_started_at TIMESTAMPTZ,
    received_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
    version               BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT uq_payment_source UNIQUE (channel, source_ref),
    CONSTRAINT chk_cleared_after_suspended CHECK (cleared_at IS NULL OR suspense_t24_ref IS NOT NULL),
    CONSTRAINT chk_suspended_has_ref       CHECK (status <> 'SUSPENDED' OR suspense_t24_ref IS NOT NULL),
    CONSTRAINT chk_queue_not_posted        CHECK (status NOT IN ('REPAIR', 'HOLDING') OR (t24_ref IS NULL AND suspense_t24_ref IS NULL))
);
CREATE INDEX idx_payment_retry      ON clearing.incoming_payments (status, next_retry_at);
CREATE INDEX idx_payment_value_date ON clearing.incoming_payments (value_date, channel, status);
CREATE INDEX idx_payment_receiver   ON clearing.incoming_payments (receiver_account);
CREATE INDEX idx_payment_suspense_outstanding ON clearing.incoming_payments (channel, suspended_at)
    WHERE suspense_t24_ref IS NOT NULL AND cleared_at IS NULL;   -- hàng chờ Cắt treo, đối soát I1, báo cáo tồn

CREATE TABLE clearing.payment_events (
    id           BIGSERIAL PRIMARY KEY,
    payment_id   BIGINT      NOT NULL REFERENCES clearing.incoming_payments(id),
    event_type   VARCHAR(40) NOT NULL,   -- RECEIVED, STATUS_CHANGED, T24_CALLED, RETRY_SCHEDULED, INQUIRY,
                                         -- CASE_CREATED, CASE_CLAIMED, CASE_SUBMITTED, CASE_RETURNED,
                                         -- CASE_APPROVED, CASE_COMPLETED, CASE_TRANSFERRED,
                                         -- INVESTIGATION_SUBMITTED / _RETURNED / _APPROVED / _DELETED (V8, §6.10)
    from_status  VARCHAR(20),
    to_status    VARCHAR(20),
    actor        VARCHAR(50) NOT NULL,   -- 'SYSTEM' hoặc username
    detail       JSONB,                  -- Hibernate 6: @JdbcTypeCode(SqlTypes.JSON); luôn có leg, postingRef; event CASE_* có caseId, caseType
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_event_payment ON clearing.payment_events (payment_id, created_at);

CREATE TABLE clearing.work_cases (
    id                 BIGSERIAL PRIMARY KEY,
    payment_id         BIGINT       NOT NULL REFERENCES clearing.incoming_payments(id),
    case_type          VARCHAR(20)  NOT NULL,              -- DIEN_VE, TREO, CAT_TREO
    status             VARCHAR(20)  NOT NULL DEFAULT 'ORIGINAL', -- ORIGINAL, PENDING, PROCESSING, AUTHORISED
    t24_status         VARCHAR(10),                        -- NULL (chưa có kết quả), SUCCESS, ERROR
    entry_reason_code  VARCHAR(30)  NOT NULL,              -- lý do điện vào hàng chờ: NAME_MISMATCH, RETRY_EXHAUSTED, TRANSFERRED...
    action             VARCHAR(20),                        -- DIEN_VE: RESEND · TREO: CREDIT_CUSTOMER, TO_TTTN · CAT_TREO: BAOCO, TRALAI
    credit_account     VARCHAR(30),                        -- TK KH đích (Điện về, Treo → TK KH, Báo có)
    credit_name        VARCHAR(140),
    narrative          VARCHAR(500),
    assignee_id        BIGINT       REFERENCES clearing.users(id),   -- Maker đang giữ hồ sơ (M8)
    maker_id           BIGINT       REFERENCES clearing.users(id),   -- người gửi duyệt
    maker_note         VARCHAR(500),
    submitted_at       TIMESTAMPTZ,
    checker_id         BIGINT       REFERENCES clearing.users(id),
    checker_note       VARCHAR(500),                       -- bắt buộc khi trả về
    decided_at         TIMESTAMPTZ,
    posting_ref        VARCHAR(100) UNIQUE,                -- sinh khi duyệt: {payment.posting_ref}-D / -H / -C / -R{id}
    t24_ref            VARCHAR(30),
    error_code         VARCHAR(30),
    error_message      VARCHAR(500),
    closed_at          TIMESTAMPTZ,                        -- NULL = hồ sơ đang mở (M2)
    superseded_by      BIGINT       REFERENCES clearing.work_cases(id), -- hồ sơ mới sau "chuyển xử lý lại"
    transferred_by     BIGINT       REFERENCES clearing.users(id),
    transferred_at     TIMESTAMPTZ,
    audited_by         BIGINT       REFERENCES clearing.users(id),   -- V9: hậu kiểm; NULL = chưa hậu kiểm (HK1)
    audited_at         TIMESTAMPTZ,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version            BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT chk_maker_ne_checker CHECK (checker_id IS NULL OR checker_id <> maker_id),
    CONSTRAINT chk_action_by_type   CHECK (action IS NULL
        OR (case_type = 'DIEN_VE'  AND action = 'RESEND')
        OR (case_type = 'TREO'     AND action IN ('CREDIT_CUSTOMER', 'TO_TTTN'))
        OR (case_type = 'CAT_TREO' AND action IN ('BAOCO', 'TRALAI'))),
    CONSTRAINT chk_credit_account   CHECK (action NOT IN ('CREDIT_CUSTOMER', 'BAOCO') OR credit_account IS NOT NULL),
    CONSTRAINT chk_submitted        CHECK (status = 'ORIGINAL' OR (action IS NOT NULL AND maker_id IS NOT NULL)),
    CONSTRAINT chk_t24_status       CHECK ((status = 'AUTHORISED') = (t24_status IS NOT NULL)),
    CONSTRAINT chk_closed           CHECK (closed_at IS NULL OR status = 'AUTHORISED'),
    -- V9 (hậu kiểm, §6.3)
    CONSTRAINT chk_audited            CHECK ((audited_by IS NULL) = (audited_at IS NULL)),           -- HK1
    CONSTRAINT chk_audited_authorised CHECK (audited_by IS NULL OR status = 'AUTHORISED')            -- HK2
);
CREATE UNIQUE INDEX uq_one_open_case_per_payment
    ON clearing.work_cases (payment_id) WHERE closed_at IS NULL;          -- M2
CREATE INDEX idx_case_queue
    ON clearing.work_cases (case_type, status, created_at) WHERE closed_at IS NULL;   -- hàng chờ, Monitoring
CREATE INDEX idx_case_pending_audit
    ON clearing.work_cases (case_type, decided_at) WHERE audited_by IS NULL;          -- V9: danh sách chưa hậu kiểm

-- Sprint 5: duyệt theo lô (§6.8)
CREATE TABLE clearing.approval_batches (
    id            BIGSERIAL PRIMARY KEY,
    case_type     VARCHAR(20)  NOT NULL,   -- TREO, CAT_TREO
    checker_id    BIGINT       NOT NULL REFERENCES clearing.users(id),
    checker_note  VARCHAR(500),
    total         INT          NOT NULL CHECK (total > 0),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
    -- không có cột status: lô "xong" khi không còn dòng QUEUED
);

CREATE TABLE clearing.approval_batch_items (
    id                BIGSERIAL PRIMARY KEY,
    batch_id          BIGINT      NOT NULL REFERENCES clearing.approval_batches(id),
    case_id           BIGINT      NOT NULL REFERENCES clearing.work_cases(id),
    case_version      BIGINT      NOT NULL,              -- version Checker đã thấy (M4)
    status            VARCHAR(20) NOT NULL DEFAULT 'QUEUED',  -- QUEUED, APPROVED, SKIPPED
    result_code       VARCHAR(40),                       -- mã lỗi khi SKIPPED
    publish_attempts  INT         NOT NULL DEFAULT 1,    -- số lần đã phát lên Kafka (B4)
    queued_at         TIMESTAMPTZ NOT NULL DEFAULT now(),-- cập nhật mỗi lần phát lại
    processed_at      TIMESTAMPTZ,
    CONSTRAINT uq_batch_case      UNIQUE (batch_id, case_id),
    CONSTRAINT chk_item_processed CHECK ((status = 'QUEUED') = (processed_at IS NULL)),
    CONSTRAINT chk_item_skipped   CHECK (status <> 'SKIPPED' OR result_code IS NOT NULL)
);
CREATE INDEX idx_batch_item_queued ON clearing.approval_batch_items (queued_at) WHERE status = 'QUEUED';
```

Năm bảng tham số của V7 ([§6.9](#69-quản-trị-tham-số-migration-v7)):

```sql
CREATE TABLE clearing.posting_accounts (
    id              BIGSERIAL PRIMARY KEY,
    channel         VARCHAR(20)  NOT NULL,              -- CITAD_HO, CITAD_HCM, VCB, BIDV
    account_role    VARCHAR(20)  NOT NULL,              -- NOSTRO, SUSPENSE, RETURN_PENDING
    account_no      VARCHAR(30)  NOT NULL,
    currency        VARCHAR(3)   NOT NULL DEFAULT 'VND',
    effective_from  DATE         NOT NULL,
    effective_to    DATE,                               -- NULL = bản đang hiệu lực
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version         BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT chk_posting_account_role CHECK (account_role IN ('NOSTRO', 'SUSPENSE', 'RETURN_PENDING')),
    CONSTRAINT chk_posting_account_effective CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE UNIQUE INDEX uq_posting_account_active                       -- G5
    ON clearing.posting_accounts (channel, account_role, currency) WHERE effective_to IS NULL;

CREATE TABLE clearing.name_convert_rules (
    id            BIGSERIAL PRIMARY KEY,
    channel       VARCHAR(20)  NOT NULL DEFAULT 'ALL',  -- 'ALL' thay cho NULL để UNIQUE chặn được trùng
    pattern       VARCHAR(200) NOT NULL,
    replacement   VARCHAR(200) NOT NULL DEFAULT '',
    match_type    VARCHAR(10)  NOT NULL DEFAULT 'LITERAL',
    apply_order   INT          NOT NULL,
    enabled       BOOLEAN      NOT NULL DEFAULT TRUE,
    note          VARCHAR(200),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uq_name_convert UNIQUE (channel, pattern),
    CONSTRAINT chk_name_convert_type CHECK (match_type IN ('LITERAL', 'REGEX'))
);

CREATE TABLE clearing.blacklist_entries (
    id                BIGSERIAL PRIMARY KEY,
    entry_type        VARCHAR(20)  NOT NULL,            -- ACCOUNT, NAME, BANK_CODE
    value_raw         VARCHAR(200) NOT NULL,
    value_normalized  VARCHAR(200) NOT NULL,            -- qua common.TextNormalizer với NAME
    reason            VARCHAR(500) NOT NULL,
    source            VARCHAR(50),
    effective_from    DATE         NOT NULL,
    effective_to      DATE,
    enabled           BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version           BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT chk_blacklist_type CHECK (entry_type IN ('ACCOUNT', 'NAME', 'BANK_CODE')),
    CONSTRAINT chk_blacklist_effective CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE UNIQUE INDEX uq_blacklist_active
    ON clearing.blacklist_entries (entry_type, value_normalized) WHERE effective_to IS NULL;
CREATE INDEX idx_blacklist_lookup ON clearing.blacklist_entries (value_normalized) WHERE enabled;

CREATE TABLE clearing.validation_parameters (
    id            BIGSERIAL PRIMARY KEY,
    param_group   VARCHAR(30)  NOT NULL,                -- CURRENCY, ACCOUNT_FORMAT, ACCOUNT_TYPE
    param_key     VARCHAR(60)  NOT NULL,
    channel       VARCHAR(20)  NOT NULL DEFAULT 'ALL',  -- dòng của kênh đè lên dòng ALL
    param_value   VARCHAR(500) NOT NULL,
    value_type    VARCHAR(10)  NOT NULL,                -- STRING, NUMBER, BOOLEAN, REGEX, CSV
    description   VARCHAR(200),
    enabled       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT uq_validation_param UNIQUE (param_group, param_key, channel),
    CONSTRAINT chk_validation_group CHECK (param_group IN ('CURRENCY', 'ACCOUNT_FORMAT', 'ACCOUNT_TYPE')),
    CONSTRAINT chk_validation_value_type CHECK (value_type IN ('STRING', 'NUMBER', 'BOOLEAN', 'REGEX', 'CSV'))
);

CREATE TABLE clearing.parameter_changes (
    id            BIGSERIAL PRIMARY KEY,
    param_table   VARCHAR(40)  NOT NULL,                -- posting_accounts, name_convert_rules, ...
    param_id      BIGINT,                               -- NULL khi change_type = CREATE
    change_type   VARCHAR(10)  NOT NULL,                -- CREATE, UPDATE, DELETE
    old_value     TEXT,                                 -- JSON dạng chuỗi, để hiển thị / truy vết
    new_value     TEXT,
    status        VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    maker_id      BIGINT       NOT NULL REFERENCES clearing.users(id),
    maker_note    VARCHAR(500),
    submitted_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    checker_id    BIGINT       REFERENCES clearing.users(id),
    checker_note  VARCHAR(500),
    decided_at    TIMESTAMPTZ,
    version       BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT chk_param_change_type   CHECK (change_type IN ('CREATE', 'UPDATE', 'DELETE')),
    CONSTRAINT chk_param_change_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    CONSTRAINT chk_param_change_target CHECK ((change_type = 'CREATE') = (param_id IS NULL)),
    CONSTRAINT chk_param_change_value  CHECK (change_type = 'DELETE' OR new_value IS NOT NULL),
    CONSTRAINT chk_param_maker_ne_checker CHECK (checker_id IS NULL OR checker_id <> maker_id),   -- G2
    CONSTRAINT chk_param_change_decided CHECK ((status = 'PENDING') = (decided_at IS NULL)),
    CONSTRAINT chk_param_change_rejected CHECK (status <> 'REJECTED' OR checker_note IS NOT NULL)
);
CREATE UNIQUE INDEX uq_one_pending_param_change                     -- G4
    ON clearing.parameter_changes (param_table, param_id) WHERE status = 'PENDING' AND param_id IS NOT NULL;
CREATE INDEX idx_param_change_pending ON clearing.parameter_changes (submitted_at) WHERE status = 'PENDING';
```

Bảng tra soát của V8 ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)):

```sql
CREATE TABLE clearing.payment_investigations (
    id             BIGSERIAL PRIMARY KEY,
    payment_id     BIGINT       NOT NULL REFERENCES clearing.incoming_payments(id),
    content        VARCHAR(500) NOT NULL,                -- Nội dung tra soát
    treasury_code  VARCHAR(4)   NOT NULL,                -- Mã KBNN 4 số
    unit_code      VARCHAR(20)  NOT NULL,                -- Mã đơn vị, ví dụ VN0010002
    status         VARCHAR(20)  NOT NULL DEFAULT 'PENDING', -- PENDING, RETURNED, APPROVED, DELETED
    maker_id       BIGINT       NOT NULL REFERENCES clearing.users(id),  -- người gửi duyệt lần cuối (Inputer)
    submitted_at   TIMESTAMPTZ  NOT NULL,
    checker_id     BIGINT       REFERENCES clearing.users(id),           -- người duyệt / trả về (Authoriser)
    checker_note   VARCHAR(500),
    decided_at     TIMESTAMPTZ,
    deleted_by     BIGINT       REFERENCES clearing.users(id),
    deleted_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    version        BIGINT       NOT NULL DEFAULT 0,
    CONSTRAINT chk_inv_status         CHECK (status IN ('PENDING', 'RETURNED', 'APPROVED', 'DELETED')),
    CONSTRAINT chk_inv_content        CHECK (length(btrim(content)) > 0),
    CONSTRAINT chk_inv_treasury_code  CHECK (treasury_code ~ '^[0-9]{4}$'),
    CONSTRAINT chk_inv_unit_code      CHECK (unit_code ~ '^[A-Z0-9]{1,20}$'),
    CONSTRAINT chk_inv_maker_ne_checker CHECK (checker_id IS NULL OR checker_id <> maker_id),         -- TS3
    CONSTRAINT chk_inv_pending        CHECK (status <> 'PENDING'  OR (checker_id IS NULL AND decided_at IS NULL)),
    CONSTRAINT chk_inv_approved       CHECK (status <> 'APPROVED' OR (checker_id IS NOT NULL AND decided_at IS NOT NULL)),
    CONSTRAINT chk_inv_returned       CHECK (status <> 'RETURNED' OR (checker_id IS NOT NULL AND decided_at IS NOT NULL
                                                                      AND checker_note IS NOT NULL)),
    CONSTRAINT chk_inv_deleted        CHECK ((status = 'DELETED') = (deleted_by IS NOT NULL AND deleted_at IS NOT NULL))
);
-- TS2: mỗi điện tối đa một tra soát đang mở.
CREATE UNIQUE INDEX uq_one_open_investigation_per_payment
    ON clearing.payment_investigations (payment_id) WHERE status IN ('PENDING', 'RETURNED');
CREATE INDEX idx_inv_payment ON clearing.payment_investigations (payment_id, created_at);
```

> Xóa từ `RETURNED` giữ nguyên `checker_id` / `checker_note` / `decided_at` của lần trả về, để biết tra soát bị xóa sau khi Checker trả về. `chk_inv_maker_ne_checker` vẫn đúng vì xóa không đổi `maker_id`.

### 7.4 Schema `t24`

```sql
CREATE TABLE t24.accounts (
    id              BIGSERIAL PRIMARY KEY,
    account_number  VARCHAR(40)   NOT NULL UNIQUE,
    account_type    VARCHAR(20)   NOT NULL DEFAULT 'CUSTOMER', -- CUSTOMER, NOSTRO, SUSPENSE, RETURN_PENDING
    customer_cif    VARCHAR(20),                 -- bắt buộc với CUSTOMER
    account_name    VARCHAR(140)  NOT NULL,      -- in hoa, không dấu
    currency        CHAR(3)       NOT NULL DEFAULT 'VND',
    balance         NUMERIC(19,4) NOT NULL DEFAULT 0,
    status          VARCHAR(20)   NOT NULL,      -- ACTIVE, LOCKED, CLOSED
    version         BIGINT        NOT NULL DEFAULT 0,
    CONSTRAINT chk_customer_cif     CHECK (account_type <> 'CUSTOMER' OR customer_cif IS NOT NULL),
    CONSTRAINT chk_balance_not_neg  CHECK (balance >= 0 OR account_type = 'NOSTRO')   -- chốt chặn I3
);

CREATE TABLE t24.ledger_entries (
    id                    BIGSERIAL PRIMARY KEY,
    posting_ref           VARCHAR(100)  NOT NULL,          -- index thường, xem §4.2
    t24_ref               VARCHAR(30)   NOT NULL UNIQUE,   -- FT + yyMMdd + seq
    debit_account_id      BIGINT        NOT NULL REFERENCES t24.accounts(id),
    credit_account_id     BIGINT        NOT NULL REFERENCES t24.accounts(id),
    amount                NUMERIC(19,4) NOT NULL CHECK (amount > 0),
    debit_balance_before  NUMERIC(19,4),                   -- NULL khi TK Nợ là NOSTRO (không theo dõi số dư)
    debit_balance_after   NUMERIC(19,4),
    credit_balance_before NUMERIC(19,4) NOT NULL,
    credit_balance_after  NUMERIC(19,4) NOT NULL,
    narrative             VARCHAR(500),
    posted_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_diff_accounts CHECK (debit_account_id <> credit_account_id)
);
CREATE INDEX idx_ledger_posting_ref ON t24.ledger_entries (posting_ref);
CREATE INDEX idx_ledger_debit       ON t24.ledger_entries (debit_account_id, posted_at);
CREATE INDEX idx_ledger_credit      ON t24.ledger_entries (credit_account_id, posted_at);
```

---

## 8. Danh mục API

Mọi API `/api/**` yêu cầu JWT; lỗi trả về dạng `ProblemDetail` ([§10.1](#101-xử-lý-lỗi)). Ba hàng chờ (Điện về, Treo, Cắt treo) có cùng bộ thao tác của khung hồ sơ ([§5.7](#57-hồ-sơ-xử-lý-makerchecker-dùng-chung)) nhưng **prefix riêng**; mọi thao tác ghi gửi kèm `version` đã thấy.

| Menu | Method | Path | Quyền | Sprint |
|---|---|---|---|---|
| Auth | POST | `/api/auth/login` | public | 1 |
| Auth | GET | `/api/auth/me` (kèm `id` để frontend biết hồ sơ nào mình đang giữ / mình gửi duyệt, `roles` để dựng menu) | đã đăng nhập | 1 |
| Điện về – tra cứu | GET | `/api/payments?valueDateFrom&valueDateTo&channel&status&q&page&size&sort` | tất cả | 2 |
| Điện về – tra cứu | GET | `/api/payments/{id}` | tất cả | 2 |
| Điện về – tra cứu | GET | `/api/payments/{id}/events` | tất cả | 2 |
| Điện về – tra cứu | GET | `/api/payments/{id}/cases` (lịch sử hồ sơ, cả đã đóng, cũ trước; dạng `CaseDto`) · `/api/payments/{id}/postings` (bút toán đã hạch toán thành công: `{leg, postingRef, t24Ref, debitAccount, creditAccount, creditName, toSuspense, amount (chuỗi), currency, postedAt, caseId}` — dựng từ event `STATUS_CHANGED` thành công có `t24Ref` + hồ sơ cùng `posting_ref` + cấu hình TK kênh, không đọc T24) | tất cả | 3 |
| Simulator | POST | `/api/simulator/messages` | OPERATOR, ADMIN | 2 |
| Simulator | POST | `/api/simulator/batches` | OPERATOR, ADMIN | 2 |
| Dùng chung | GET | `/api/accounts/lookup/{accountNo}` (trả cả `accountType`; TK nội bộ → 400 `INVALID_CREDIT_ACCOUNT`) | MAKER | 3 |
| Dùng chung | GET | `/api/casework/makers` (danh sách Maker ACTIVE, để Checker chọn khi gán hồ sơ) | CHECKER | 5 (bổ sung) |
| Dùng chung | GET | `/api/casework/posting-accounts` (TK Nostro / TK TTTN / TK chờ hoàn trả theo kênh, lấy từ cấu hình — cho khối xem trước bút toán) | MAKER, CHECKER | 3 (bổ sung buổi 29) |
| Dùng chung | POST | `/api/{repair\|holding\|suspense}/cases/{id}/lock` · `/unlock` — khóa mềm Redis khi mở / đóng hồ sơ ([§6.7](#67-kafka--redis-sprint-5)). Trả `{caseId, acquired, holder, expiresAt}`; người khác đang giữ thì vẫn `200` với `acquired = false` và `holder` để màn hình hiện "Đang được maker01 xử lý". `GET` cùng đường dẫn = xem ai đang giữ | MAKER, CHECKER | 5 |
| Điện về – sửa | GET | `/api/repair/cases?status&channel&mine&page` | MAKER, CHECKER | 4 |
| Điện về – sửa | POST | `/api/repair/cases/{id}/claim` · `/release` | MAKER | 4 |
| Điện về – sửa | POST | `/api/repair/cases/{id}/assign` body `{assigneeId}` · `/unassign` · `/reassign` body `{fromAssigneeId, assigneeId}` (đổi Maker nguyên tử) | CHECKER | 5 (bổ sung) |
| Điện về – sửa | PUT | `/api/repair/cases/{id}` body `{action: RESEND, creditAccount, creditName, narrative, note, version}` — `creditName` là tên người hưởng Maker nhập (bỏ trống = giữ tên trên điện), **không** tự lấy theo chủ TK, để `NameMatchRule` kiểm lại khi duyệt (T43(b)) | MAKER (người giữ) | 4 |
| Điện về – sửa | POST | `/api/repair/cases/{id}/submit` body `{version}` — hồ sơ chưa lưu lần nào (`action` NULL) → 400 `VALIDATION_ERROR` | MAKER (người giữ) | 4 |
| Điện về – sửa | POST | `/api/repair/cases/{id}/approve` · `/return` body `{version, note}` | CHECKER | 4 |
| Treo | GET | `/api/holding/cases?status&channel&mine&valueDateFrom&valueDateTo&currency&amountFrom&amountTo&sourceRef&creditAccount&creditName&narrative&reasonCode&page&sort` (`CaseSearchCriteria`; `status`, `channel` lặp được, ví dụ `channel=CITAD_HO&channel=CITAD_HCM`; ô chữ lọc "chứa"; mỗi dòng kèm `heldAt` để tính số ngày treo, `valueDate`, `paymentContent` và username người giữ / Maker / Checker) | MAKER, CHECKER | 3 |
| Treo | GET | `/api/holding/summary` (số điện, tổng tiền đang treo theo kênh) | MAKER, CHECKER | 3 |
| Treo | POST | `/api/holding/cases/{id}/claim` · `/release` | MAKER | 3 |
| Treo | POST | `/api/holding/cases/{id}/assign` body `{assigneeId}` · `/unassign` · `/reassign` body `{fromAssigneeId, assigneeId}` (đổi Maker nguyên tử) | CHECKER | 5 (bổ sung) |
| Treo | PUT | `/api/holding/cases/{id}` body `{action: CREDIT_CUSTOMER \| TO_TTTN, creditAccount?, narrative, note, version}` | MAKER (người giữ) | 3 |
| Treo | POST | `/api/holding/cases/{id}/submit` body `{version}` | MAKER (người giữ) | 3 |
| Treo | POST | `/api/holding/cases/{id}/approve` · `/return` body `{version, note}` | CHECKER | 3 |
| Treo | POST | `/api/holding/cases/approve-batch` body `{items: [{caseId, version}], note}` → `202 {batchId, total}` | CHECKER | 5 |
| Cắt treo | GET | `/api/suspense/cases?…&action` (cùng bộ lọc `CaseSearchCriteria` như Treo; kèm `suspendedAt` để tính số ngày ở TK TTTN). `action` lặp được, `NONE` = chưa chọn hướng — 3 menu con Danh sách (`NONE`) / Báo có (`BAOCO`) / Trả lại (`TRALAI`), §6.3 | MAKER, CHECKER | 3 |
| Treo, Cắt treo | GET | `…/cases?lifecycle=OPEN \| CLOSED \| ALL` (mặc định `OPEN` = hồ sơ đang mở, hành vi hàng chờ) `&auditStatus=ALL \| AUDITED \| NOT_AUDITED` — màn hậu kiểm dùng `lifecycle=CLOSED&auditStatus=NOT_AUDITED` ([§6.3](#63-cắt-treo)) | MAKER, CHECKER | V9 (bổ sung) |
| Treo, Cắt treo | POST | `/api/holding/post-audit` · `/api/suspense/post-audit` body `{caseIds}` → danh sách hồ sơ đã hậu kiểm. Xác nhận hậu kiểm, không hạch toán (HK1–HK6, [§6.3](#63-cắt-treo)). Điện về **không** có endpoint này | CHECKER | V9 (bổ sung) |
| Cắt treo | GET | `/api/suspense/summary` (số điện, tổng tiền đang ở TK TTTN theo kênh) | MAKER, CHECKER | 3 |
| Cắt treo | POST | `/api/suspense/cases/{id}/claim` · `/release` | MAKER | 3 |
| Cắt treo | POST | `/api/suspense/cases/{id}/assign` body `{assigneeId}` · `/unassign` · `/reassign` body `{fromAssigneeId, assigneeId}` (đổi Maker nguyên tử) | CHECKER | 5 (bổ sung) |
| Cắt treo | PUT | `/api/suspense/cases/{id}` body `{action: BAOCO \| TRALAI, creditAccount?, narrative, note, version}` | MAKER (người giữ) | 3 |
| Cắt treo | POST | `/api/suspense/cases/{id}/submit` body `{version}` | MAKER (người giữ) | 3 |
| Cắt treo | POST | `/api/suspense/cases/{id}/approve` · `/return` body `{version, note}` | CHECKER | 3 |
| Cắt treo | POST | `/api/suspense/cases/approve-batch` → `202 {batchId, total}` ([§6.8](#68-duyệt-theo-lô-sprint-5)) | CHECKER | 5 |
| Treo / Cắt treo | GET | `/api/approval-batches/{id}` — tiến độ và kết quả từng dòng | CHECKER (người tạo lô) | 5 |
| Monitoring | GET | `/api/monitoring/items?group=DIRECT\|HOLD\|BAOCO\|TRALAI` (hồ sơ báo lỗi + điện đang `POSTED_ERROR` / `POSTING_UNKNOWN`) | tất cả | 4 |
| Monitoring | POST | `/api/monitoring/payments/{id}/inquiry` | OPERATOR, ADMIN | 4 |
| Monitoring | POST | `/api/monitoring/cases/transfer` body `{caseIds, note}` — chuyển xử lý lại | OPERATOR, ADMIN | 4 |
| Monitoring | GET | `/api/monitoring/t24-simulation` (chế độ hiện tại, chuyển tiếp tới Mock T24) | tất cả | 4 |
| Monitoring | PUT | `/api/monitoring/t24-simulation` (đổi chế độ) | OPERATOR, ADMIN | 4 |
| Monitoring | GET | `/api/monitoring/health` (tổng hợp Actuator + circuit breaker) | tất cả | 4 |
| Monitoring | PUT | `/api/monitoring/accounts/{accountNo}/status` body `{status}` — khóa / mở khóa TK cho demo (buổi 46, B5) | OPERATOR, ADMIN | 4 |
| Dashboard | GET | `/api/dashboard/summary?date` | tất cả | 6 |
| Dashboard | GET | `/api/dashboard/hourly?date` | tất cả | 6 |
| Dashboard | GET | `/api/dashboard/suspense-reconciliation` (số dư TK TTTN trên T24 ↔ Σ điện đang ở TK TTTN, theo kênh) | tất cả | 6 |
| Báo cáo | GET | `/api/reports/{type}/export?from&to&channel&status` → `.xlsx` | tất cả | 6 |
| Báo cáo | GET | `/api/reports/{type}/preview?from&to&channel&status&page&size` → `{groups[], content[], totalElements, page, size}` (bảng xem trước, nhóm ngày → kênh; `size` ≤ 500) | tất cả | 6 |

| Quản trị tham số | GET | `/api/parameters/{posting-accounts\|name-convert-rules\|blacklist\|validation}` — đọc thẳng bảng, không qua cache, có cả dòng đã tắt / hết hiệu lực | CHECKER, ADMIN | V7 |
| Quản trị tham số | POST | `/api/parameters/{posting-accounts\|name-convert-rules\|blacklist\|validation}/changes` body `{envelope: {changeType, paramId, makerNote}, …trường của bảng}` → `201` đề xuất `PENDING` | ADMIN | V7 |
| Quản trị tham số | GET | `/api/parameters/changes?status&table` (mặc định `PENDING`, cũ trước; có `table` thì trả nhật ký của bảng đó, mới trước) · `/api/parameters/changes/{id}` | CHECKER, ADMIN | V7 |
| Quản trị tham số | POST | `/api/parameters/changes/{id}/approve` body `{version, note}` · `/reject` body `{version, note}` (`note` bắt buộc khi trả về) | CHECKER | V7 |
| Tra soát | GET | `/api/payments/{id}/investigations` — mọi tra soát của điện, kể cả `DELETED`, mới trước. Mỗi dòng `InvestigationDto {id, paymentId, content, treasuryCode, unitCode, status, makerId, makerUsername, submittedAt, checkerId, checkerUsername, checkerNote, decidedAt, deletedByUsername, deletedAt, version}` | tất cả | V8 |
| Tra soát | POST | `/api/payments/{id}/investigations` body `{content, treasuryCode, unitCode}` → `201` `InvestigationDto` (`PENDING`). Điện không `POSTED_SUCCESS` → 409 `INVESTIGATION_NOT_ALLOWED`; đã có tra soát đang mở → 409 `INVESTIGATION_OPEN_EXISTS` | MAKER | V8 |
| Tra soát | PUT | `/api/investigations/{id}` body `{content, treasuryCode, unitCode, version}` — sửa và **gửi lại** (về `PENDING`), chỉ khi `PENDING` / `RETURNED` | MAKER | V8 |
| Tra soát | POST | `/api/investigations/{id}/approve` body `{version}` · `/return` body `{version, note}` (`note` bắt buộc) — chỉ khi `PENDING` | CHECKER | V8 |
| Tra soát | POST | `/api/investigations/{id}/delete` body `{version}` — xóa mềm, chỉ khi `PENDING` / `RETURNED` | MAKER | V8 |

Mock T24: xem [§4.2](#42-api-của-mock-t24).

**Ma trận phân quyền**

| Chức năng | MAKER | CHECKER | OPERATOR | ADMIN |
|---|:-:|:-:|:-:|:-:|
| Xem Dashboard, Báo cáo, tra cứu điện, Monitoring | ✓ | ✓ | ✓ | ✓ |
| Simulator | | | ✓ | ✓ |
| Điện về / Treo / Cắt treo: nhận GD, sửa, gửi duyệt | ✓ | | | |
| Điện về / Treo / Cắt treo: duyệt, trả về | | ✓ | | |
| Monitoring: Inquiry, chuyển xử lý lại, đổi chế độ Mock T24 | | | ✓ | ✓ |
| Quản trị tham số: xem | | ✓ | | ✓ |
| Quản trị tham số: đề xuất thay đổi | | | | ✓ |
| Quản trị tham số: duyệt, trả về | | ✓ | | |
| Tra soát: xem | ✓ | ✓ | ✓ | ✓ |
| Tra soát: lập, sửa và gửi lại, xóa | ✓ | | | |
| Tra soát: duyệt, trả về | | ✓ | | |

User mẫu: `maker01`, `maker02` (MAKER) · `checker01`, `checker02` (CHECKER) · `operator01` (OPERATOR) · `admin` (ADMIN) · **`lead01` (MAKER + CHECKER)** — dùng để kiểm tra quy tắc M3 (không tự duyệt hồ sơ mình gửi).

---

## 9. Cấu trúc project & cấu hình

### 9.1 Repository

```text
clearing-in/
├── backend/                 # Spring Boot
├── frontend/                # Angular + NG-ZORRO
├── infra/
│   └── docker-compose.yml
├── docs/
│   ├── master_plan_v4.md    # tài liệu này (đặc tả)
│   ├── architecture.md      # tài liệu kiến trúc hệ thống
│   ├── interview_questions.md
│   └── adr/                 # 0001-mock-t24-boundary.md, 0002-timeout-inquiry.md, 0003-holding-and-suspense.md, ...
└── README.md
```

### 9.2 Backend — package theo tính năng (package-by-feature)

```text
backend/src/main/java/com/learning/clearingin/
├── ClearingInApplication.java
├── common/        # exception, GlobalExceptionHandler, CorrelationIdFilter, TextNormalizer, Money utils, AsyncConfig
├── auth/          # SecurityConfig, JwtTokenProvider, JwtAuthenticationFilter, CustomUserDetailsService,
│                  # User, Role, AuthController, DevDataSeeder
├── payment/       # lõi miền: IncomingPayment, PaymentStatus, PaymentStateMachine, PaymentEvent,
│                  # WorkCase, CaseType, CaseStatus, WorkCaseLedger (mở / đóng hồ sơ trong cùng TX),
│                  # repositories, PaymentSpecifications, PaymentQueryController
├── ingest/        # parser/ (ChannelMessageParser + 3 impl, ParserRegistry), IngestService,
│                  # MessageIngestGateway, simulator/ (SimulatorController, formatters), kafka/ (Sprint 5)
├── stp/           # StpService, PaymentContext, rule/ (PaymentRule + impl), StpEventListener,
│                  # posting/ (PostingLeg, PostingCommandFactory, PostingExecutor, LegResultMapper)
├── corebanking/   # CoreBankingClient, HttpCoreBankingClient, DTO, T24*Exception, T24ClientConfig
├── casework/      # khung Maker–Checker dùng chung: CaseWorkflowService (nhận, sửa, gửi duyệt, trả về),
│                  # CaseApprovalService (duyệt 2 transaction), AccountLookupController,
│                  # batch/ (ApprovalBatch, ApprovalBatchItem, ApprovalBatchService, ApprovalBatchConsumer — Sprint 5)
├── repair/        # menu Điện về: RepairCaseService, RepairController
├── holding/       # menu Treo: HoldingCaseService, HoldingController
├── suspense/      # menu Cắt treo: SuspenseCaseService, SuspenseController
├── monitoring/    # RetryJob, RecoveryJob, InquiryService, CaseTransferService, MonitoringController
├── parameter/     # Quản trị tham số (V7): PostingAccount / NameConvertRule / BlacklistEntry /
│                  # ValidationParameter / ParameterChange + repository, ParameterSnapshots (nơi duy nhất
│                  # có @Cacheable), PostingAccountDirectory, ValidationParameterCatalog, BlacklistCatalog,
│                  # PostingAccountValidator, ParameterChangeService, ParameterController
├── investigation/ # Tra soát (V8, §6.10): PaymentInvestigation, InvestigationStatus, repository,
│                  # InvestigationService, InvestigationController, InvestigationDto
├── dashboard/     # + SuspenseReconciliationService (bất biến I1)
├── report/
└── mockt24/       # MockT24 controllers/services/entities, SimulationConfig — độc lập với phần còn lại
```

`WorkCase` nằm trong `payment` (không nằm trong `casework`) để `stp` mở / đóng hồ sơ trong cùng transaction với lần chuyển trạng thái điện mà không phụ thuộc ngược vào `casework`. Chiều phụ thuộc: `repair` / `holding` / `suspense` → `casework` → `stp` → `payment` → `common`; `monitoring` → `casework`, `stp`.

`parameter` chỉ phụ thuộc `common` và `auth` (để biết maker / checker là ai); `stp`, `casework`, `dashboard` phụ thuộc `parameter`, không có chiều ngược lại. Danh sách 4 kênh lặp lại thành hằng số trong `PostingAccountValidator` thay vì import `ingest.Channel`, giữ `parameter` không phụ thuộc `ingest` (cùng lý do đã ghi ở `T24ClientProperties`).

`investigation` chỉ phụ thuộc `payment` (đọc trạng thái điện, ghi event qua `PaymentStateMachine`), `auth` (biết maker / checker là ai) và `common`. Nó **không** phụ thuộc `stp`, `casework`, `corebanking`: tra soát không hạch toán nên không có đường nào tới T24 (P2, P8). Không package nào phụ thuộc ngược vào `investigation`.

Ranh giới P1 được kiểm tra tự động bằng **ArchUnit**:

```java
@ArchTest
static final ArchRule mockT24IsIsolated = noClasses()
        .that().resideOutsideOfPackage("..mockt24..")
        .should().dependOnClassesThat().resideInAPackage("..mockt24..");

@ArchTest
static final ArchRule mockT24DependsOnlyOnCommon = classes()
        .that().resideInAPackage("..mockt24..")
        .should().onlyDependOnClassesThat()
        .resideInAnyPackage("..mockt24..", "..common..", "java..", "jakarta..", "org.springframework..",
                            "org.slf4j..", "lombok..", "com.fasterxml..");
```

### 9.3 Frontend

```text
frontend/src/app/
├── core/        # auth.service, jwt.interceptor, error.interceptor, auth.guard, role.guard,
│                # menu.ts (6 mục theo §6.0), api clients
├── shared/      # status-tag, case-status-tag, money pipe, channel-label pipe, page layout,
│                # case-actions (nhận / trả lại / gửi duyệt / duyệt / trả về dùng chung), posting-preview
└── features/
    ├── login/
    ├── dashboard/
    ├── incoming/     # menu Điện về: repair-queue, repair-form, repair-compare (tab Điện lỗi cần sửa)
    │                 #   · payment-list, payment-drawer, simulator-modal (tab Tra cứu điện)
    ├── holding/      # menu Treo: holding-queue, holding-form (TK KH / TK TTTN + xem trước bút toán), holding-compare
    ├── suspense/     # menu Cắt treo: suspense-queue, suspense-form (Báo có / Trả lại + xem trước), suspense-compare,
    │                 #   batch-approve-modal (Sprint 5, dùng chung với Treo)
    ├── monitoring/   # t24-control, error-list (4 nhóm, chuyển xử lý lại), health-cards
    └── reports/
```

Tải file Excel: `HttpClient.get(url, { responseType: 'blob', observe: 'response' })`, lấy tên file từ header `Content-Disposition`.

### 9.4 Docker Compose

| Service | Image | Profile | Port |
|---|---|---|---|
| postgres | `postgres:16` | `core`, `full` | 5432 |
| redis | `redis:7` | `full` | 6379 |
| kafka | `apache/kafka` (KRaft, 1 broker) | `full` | 9092 |
| kafka-ui | `provectuslabs/kafka-ui` | `full` | 8081 |

Sprint 1–4: `docker compose --profile core up -d`. Từ Sprint 5: `--profile full`.

### 9.5 Cấu hình ứng dụng (`application.yml`, rút gọn)

```yaml
spring:
  jpa:
    open-in-view: false
    hibernate.ddl-auto: validate
  flyway:
    schemas: clearing,t24
  threads.virtual.enabled: false   # giữ thread pool truyền thống để học ThreadPoolTaskExecutor

clearing:
  ingest:
    mode: direct                    # direct | kafka (Sprint 5)
  t24:
    base-url: http://localhost:8080/mock-t24/api
    connect-timeout: 2s
    read-timeout: 5s
    internal-key: ${T24_INTERNAL_KEY:dev-internal-key}
    # TK Nostro / TTTN / chờ hoàn trả theo kênh đã chuyển xuống bảng clearing.posting_accounts
    # từ migration V7 (§6.9) — sửa qua menu Quản trị tham số, không cần khởi động lại app.
  stp:
    received-stuck-after: 1m
  casework:
    soft-lock:                      # Sprint 5, khóa mềm hồ sơ trên Redis (buổi 59)
      enabled: false                # true khi chạy profile full (cần Redis)
      ttl: 5m                       # SET NX PX 300000
      key-prefix: lock:case         # key đầy đủ: lock:case:{caseId}
    batch-approve:                  # Sprint 5, §6.8
      enabled: false                # true khi chạy profile full (cần Kafka)
      topic: clearing.case.approve
      batch-max-size: 50
      requeue-after: 1m             # dòng QUEUED quá hạn → RecoveryJob phát lại
      max-publish-attempts: 3
  scheduler:
    lock:
      enabled: false                # true khi chạy profile full (ShedLock cần Redis)
    processing-stuck-after: 5m
  retry:
    fixed-delay: 30s
    batch-size: 50
    backoff: [1m, 2m, 5m, 10m, 30m] # quá 5 lần = hết lượt → điện về hàng chờ (§6.4)
  security:
    jwt-secret: ${JWT_SECRET:change-me-to-a-32-byte-dev-secret!!}
    access-token-ttl: 30m

resilience4j:
  circuitbreaker:
    instances:
      t24:
        sliding-window-size: 20
        failure-rate-threshold: 50
        wait-duration-in-open-state: 30s
        permitted-number-of-calls-in-half-open-state: 3
        record-exceptions:
          - com.learning.clearingin.corebanking.T24UnavailableException
          - com.learning.clearingin.corebanking.T24TimeoutException
        ignore-exceptions:
          - com.learning.clearingin.corebanking.T24BusinessException
  retry:
    instances:
      t24-read:
        max-attempts: 3
        wait-duration: 500ms
        retry-exceptions:
          - com.learning.clearingin.corebanking.T24UnavailableException
          - com.learning.clearingin.corebanking.T24TimeoutException

management:
  endpoints.web.exposure.include: health,info,metrics,circuitbreakers
  endpoint.health.show-details: always
  health.circuitbreakers.enabled: true
```

Các giá trị `clearing.*` được bind vào `@ConfigurationProperties` dạng `record` (có `@Validated`), không dùng `@Value` rải rác. Lúc khởi động, validator kiểm tra **đủ 3 TK nội bộ cho cả 4 kênh**; thiếu thì app không lên (fail fast).

---

## 10. Các vấn đề xuyên suốt (cross-cutting)

### 10.1 Xử lý lỗi

`@RestControllerAdvice` trả về `ProblemDetail` (RFC 9457), bổ sung `code` và `correlationId`:

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Hồ sơ đã được người khác xử lý, vui lòng tải lại",
  "code": "CONCURRENT_MODIFICATION",
  "correlationId": "7f3c2a9e-..."
}
```

| `code` | HTTP | Nguồn |
|---|---|---|
| `VALIDATION_ERROR` | 400 | `MethodArgumentNotValidException` (kèm danh sách field) |
| `UNAUTHORIZED` / `FORBIDDEN` | 401 / 403 | `AuthenticationEntryPoint`, `AccessDeniedHandler` |
| `SELF_APPROVAL_NOT_ALLOWED` | 403 | Quy tắc M3 |
| `CASE_NOT_ASSIGNED_TO_YOU` | 403 | M8: sửa / gửi duyệt hồ sơ mình không giữ |
| `PAYMENT_NOT_FOUND`, `CASE_NOT_FOUND` | 404 | Service |
| `MAKER_NOT_FOUND` | 404 | Checker gán hồ sơ cho tài khoản không tồn tại / không còn vai trò MAKER / không `ACTIVE` |
| `INVALID_STATE_TRANSITION` | 409 | `PaymentStateMachine` |
| `INVALID_CASE_STATE` | 409 | Thao tác không hợp với trạng thái hồ sơ (ví dụ sửa hồ sơ đang `PENDING`) |
| `CONCURRENT_MODIFICATION` | 409 | `ObjectOptimisticLockingFailureException` |
| `CASE_ALREADY_ASSIGNED` | 409 | M8: hồ sơ đã có người nhận |
| `CASE_NOT_ASSIGNED` | 409 | Checker gỡ một hồ sơ hiện chưa có ai giữ |
| `CASE_LOCKED` | 409 | Khóa mềm Redis ([§6.7](#67-kafka--redis-sprint-5)): người khác đang mở hồ sơ để sửa / duyệt (`detail` kèm username người giữ). Redis lỗi / khóa tắt thì không bao giờ trả mã này (fail-open, `architecture.md` L3) |
| `OPEN_CASE_EXISTS` | 409 | Vi phạm `uq_one_open_case_per_payment` (M2) |
| `NOT_TRANSFERABLE` | 409 | M7: chuyển xử lý lại hồ sơ chưa chắc chắn chưa hạch toán |
| `INVALID_CREDIT_ACCOUNT` | 400 | M5: TK đích không tồn tại / không `ACTIVE` / không phải TK KH |
| `BATCH_NOT_FOUND` | 404 | Lô duyệt không tồn tại hoặc không phải của người gọi ([§6.8](#68-duyệt-theo-lô-sprint-5)) |
| `INTERNAL_ERROR` | 500 | Còn lại (không lộ stack trace) |
| `TOO_MANY_REQUESTS` | 429 | Giai đoạn 2, buổi 78 (T33): **gateway** chặn `/api/simulator/**` vượt ngưỡng (`RequestRateLimiter` + Redis, bucket theo người dùng; mặc định 2 request/giây, dồn tối đa 10). Kèm header `Retry-After: 1` và `X-RateLimit-*`; request bị chặn không tới `clearing-app`. Redis lỗi thì gateway fail-open, không bao giờ trả mã này |
| `T24_UNAVAILABLE` | 503 | `T24UnavailableException` thoát ra tới controller (T24 lỗi COB / không phục vụ / circuit breaker "t24" đang mở) — buổi 42 (B3), trước đó bị `GlobalExceptionHandler.handleUnexpected` bắt nhầm và trả 500 |

Khi duyệt theo lô, các mã lỗi nghiệp vụ của từng hồ sơ (`CONCURRENT_MODIFICATION`, `SELF_APPROVAL_NOT_ALLOWED`…) không trả về qua HTTP mà ghi vào `approval_batch_items.result_code`.

Mã lỗi của menu Quản trị tham số ([§6.9](#69-quản-trị-tham-số-migration-v7)):

| `code` | HTTP | Khi nào |
|---|---|---|
| `INVALID_PARAMETER_VALUE` | 400 | Giá trị đề xuất không hợp lệ — thông báo nêu rõ chỗ sai (G5, G6, G7). Khác `VALIDATION_ERROR` ở chỗ có thông báo cụ thể, vì màn hình tham số nhiều trường |
| `PARAMETER_NOT_FOUND` | 404 | Dòng tham số bị nhắm tới không tồn tại |
| `PARAMETER_CHANGE_NOT_FOUND` | 404 | Đề xuất không tồn tại |
| `PARAMETER_CHANGE_ALREADY_DECIDED` | 409 | Đề xuất đã được duyệt hoặc trả về trước đó |
| `PARAMETER_CHANGE_PENDING` | 409 | Dòng tham số đã có một đề xuất đang chờ duyệt (G4, `uq_one_pending_param_change`) |

Dùng lại mã sẵn có: `SELF_APPROVAL_NOT_ALLOWED` (403, G2) và `CONCURRENT_MODIFICATION` (409, G3).

Mã lỗi của Tra soát ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)):

| `code` | HTTP | Khi nào |
|---|---|---|
| `INVESTIGATION_NOT_FOUND` | 404 | Tra soát không tồn tại |
| `INVESTIGATION_NOT_ALLOWED` | 409 | Lập tra soát cho điện không ở `POSTED_SUCCESS` (TS1) |
| `INVESTIGATION_OPEN_EXISTS` | 409 | Điện đã có tra soát đang mở (TS2, `uq_one_open_investigation_per_payment`) |
| `INVALID_INVESTIGATION_STATE` | 409 | Thao tác không khớp trạng thái tra soát (TS5), ví dụ duyệt tra soát `RETURNED`, gửi lại / xóa tra soát `APPROVED` |

Dùng lại mã sẵn có: `PAYMENT_NOT_FOUND` (404), `VALIDATION_ERROR` (400, TS6), `SELF_APPROVAL_NOT_ALLOWED` (403, TS3), `CONCURRENT_MODIFICATION` (409, TS4).

### 10.2 Logging & truy vết

- `CorrelationIdFilter`: đọc hoặc sinh `X-Correlation-Id`, đặt vào MDC, trả lại trong response header.
- Truyền `correlationId` sang Mock T24 (header HTTP), sang Kafka (record header) và sang luồng `@Async` (`TaskDecorator` sao chép MDC).
- Pattern log có `%X{correlationId}` và `paymentId` khi có.
- **Che số tài khoản trong log**: `1903456789` → `190****789` (`MaskingUtils`).

### 10.3 Security

- Stateless (`SessionCreationPolicy.STATELESS`), tắt CSRF cho `/api/**`, CORS cho `http://localhost:4200`.
- Mật khẩu `BCryptPasswordEncoder`; JWT HS256, hạn 30 phút, claim: `sub`, `roles`, `fullName`.
- `JwtAuthenticationFilter extends OncePerRequestFilter`: đọc `Authorization: Bearer`, xác thực, nạp `UserDetails` (role được fetch cùng user bằng `@EntityGraph` để tránh `LazyInitializationException`).
- `@EnableMethodSecurity` + `@PreAuthorize("hasRole('CHECKER')")`.
- `/mock-t24/api/**` dùng một `SecurityFilterChain` riêng (`@Order(1)`) kiểm tra `X-Internal-Key`.
- `/actuator/health` public; các endpoint actuator khác yêu cầu ADMIN.

### 10.4 Transaction & bất đồng bộ

- `@Transactional` chỉ đặt trên method `public` của service; đọc dùng `readOnly = true`.
- Khi cần nhiều transaction ngắn trong một luồng (STP, phê duyệt), dùng `TransactionTemplate` thay vì gọi nội bộ method `@Transactional` (gọi nội bộ không đi qua proxy).
- `stpExecutor`: `ThreadPoolTaskExecutor` (core 4, max 8, queue 500, `CallerRunsPolicy`), có `TaskDecorator` sao chép MDC.

### 10.5 Tiền & thời gian

- `BigDecimal` với `scale = 4` khi lưu; so sánh bằng `compareTo`, không dùng `equals`.
- JSON tiền tệ serialize dạng **chuỗi** (`"15000000.0000"`) để frontend không mất độ chính xác.
- `Clock` được inject làm bean → test điều khiển được thời gian (backoff, stuck detection).

### 10.6 Hiển thị trạng thái trên giao diện

| Trạng thái | Nhãn | Màu `nz-tag` |
|---|---|---|
| `RECEIVED` | Đã tiếp nhận | `default` |
| `PROCESSING` | Đang xử lý | `processing` |
| `POSTED_SUCCESS` | Hạch toán thành công | `success` |
| `REPAIR` | Điện về – chờ sửa | `warning` |
| `HOLDING` | Đang treo | `orange` |
| `SUSPENDED` | Ở TK trung gian | `gold` |
| `POSTED_ERROR` | Hạch toán lỗi (kèm chặng, ví dụ "Lỗi – Báo có") | `error` |
| `POSTING_UNKNOWN` | Chưa rõ kết quả | `magenta` |
| `RETURNED` | Đã trả lại | `default` |

Tình trạng hồ sơ (`case-status-tag`): `ORIGINAL` *Chờ xử lý* · `PENDING` *Chờ duyệt* · `PROCESSING` *Đang hạch toán* · `AUTHORISED` + `SUCCESS` *Hoàn tất* · `AUTHORISED` + `ERROR` *Lỗi – chờ chuyển xử lý lại* · đã đóng do chuyển *Đã chuyển xử lý lại*. Tên chặng hiển thị: `DIRECT` *Ghi Có tự động*, `HOLD` *Treo*, `CUT_CREDIT` *Báo có*, `CUT_RETURN` *Trả lại*.

Trạng thái tra soát ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8)): `PENDING` *Chờ duyệt* (`processing`) · `RETURNED` *Bị trả về* (`warning`) · `APPROVED` *Đã duyệt* (`success`) · `DELETED` *Đã xóa* (`default`). Event trên dòng thời gian: `INVESTIGATION_SUBMITTED` *Gửi duyệt tra soát* (kèm *gửi lại* khi `detail.resubmit`), `INVESTIGATION_RETURNED` *Trả về tra soát*, `INVESTIGATION_APPROVED` *Duyệt tra soát*, `INVESTIGATION_DELETED` *Xóa tra soát*.

---

## 11. Chiến lược kiểm thử

### 11.1 Các tầng test

| Tầng | Công cụ | Đối tượng |
|---|---|---|
| Unit | JUnit 5, Mockito, AssertJ | Parser, rule, `NameNormalizer`, `PaymentStatus`, tính backoff, `PostingCommandFactory` (cặp TK + ref theo chặng và hồ sơ), `LegResultMapper` |
| Web slice | `@WebMvcTest` + `spring-security-test` | Controller, mã lỗi, 401/403 |
| Persistence slice | `@DataJpaTest` + Testcontainers PostgreSQL | Specification, query hàng chờ và dashboard, constraint (`uq_one_open_case_per_payment`, CHECK của `work_cases`) |
| Integration | `@SpringBootTest(webEnvironment = RANDOM_PORT)` + Testcontainers | Luồng đầy đủ, Mock T24 chạy thật trong cùng context |
| Concurrency | `ExecutorService` + `CountDownLatch` + Awaitility | Locking, idempotency |
| Architecture | ArchUnit | Ranh giới P1, quy ước package |

Dùng **một container PostgreSQL dùng chung** cho toàn bộ integration test (`@ServiceConnection` + singleton container) để chạy nhanh.

### 11.2 Kịch bản bắt buộc

| Mã | Kịch bản | Kỳ vọng | Sprint |
|---|---|---|---|
| T1 | Điện hợp lệ | `POSTED_SUCCESS`, số dư tăng đúng bằng số tiền, có `t24_ref` | 2 |
| T2 | Gửi 2 lần cùng `(channel, source_ref)` | Chỉ 1 bản ghi điện, 1 bút toán | 2 |
| T3 | 10 luồng gửi đồng thời cùng một mã | Chỉ 1 bản ghi điện, 1 bút toán | 2 |
| T4 | Sai tên / TK khóa / TK đóng / TK không tồn tại; số TK sai định dạng | Lỗi người hưởng → `HOLDING`, lỗi định dạng → `REPAIR`; đúng `reason_code`; **không có bút toán nào**. Từ Sprint 3: kèm đúng 1 hồ sơ `ORIGINAL` cùng loại (`TREO` / `DIEN_VE`) | 2 |
| T5 | 50 điện đồng thời vào cùng 1 tài khoản | Số dư cuối = số dư đầu + tổng tiền | 2 |
| T6 | Chuyển trạng thái không hợp lệ; đích không khớp chặng | `INVALID_STATE_TRANSITION` | 2 |
| T7 | Tắt `idempotencyEnabled` + bỏ qua inquiry, chế độ `POSTED_THEN_TIMEOUT`, rồi retry | **Số dư tăng 2 lần** — test "âm tính" để thấy hậu quả | 4 |
| T8 | Hai Checker duyệt cùng một hồ sơ Treo cùng lúc | 1 thành công, 1 nhận `409 CONCURRENT_MODIFICATION`, chỉ **1 bút toán** | 3 |
| T9 | `lead01` tự duyệt hồ sơ do chính mình gửi duyệt | `403 SELF_APPROVAL_NOT_ALLOWED` | 3 |
| T10 | Hai Maker cùng nhận một hồ sơ; Maker không giữ hồ sơ mà sửa / gửi duyệt | 1 nhận được, 1 nhận `409 CASE_ALREADY_ASSIGNED`; sửa khi không giữ → `403 CASE_NOT_ASSIGNED_TO_YOU` | 3 |
| T11 | Cắt treo – Báo có được duyệt | `SUSPENDED → PROCESSING → POSTED_SUCCESS`; bút toán Nợ TK TTTN / Có TK KH, ref `-C{id}`; TK TTTN giảm, TK KH tăng đúng số tiền; `suspense_t24_ref ≠ t24_ref`; hồ sơ `AUTHORISED` + `SUCCESS`, đã đóng | 3 |
| T12 | Chế độ `COB_RUNNING` rồi về `ONLINE`, chạy `RetryJob` | `POSTED_ERROR → POSTED_SUCCESS` | 4 |
| T13 | Chế độ `POSTED_THEN_TIMEOUT` | `POSTING_UNKNOWN` → inquiry → `POSTED_SUCCESS`, số dư tăng **đúng 1 lần** | 4 |
| T14 | `RANDOM_FAIL 100%` | Circuit breaker `OPEN`, lời gọi sau đó fail nhanh, `RetryJob` bỏ qua | 4 |
| T15 | Điện kẹt `PROCESSING` (set `processing_started_at` lùi 10 phút) | `RecoveryJob` chuyển sang `POSTING_UNKNOWN` | 4 |
| T16 | Bản tin Kafka không parse được | Vào DLT, consumer tiếp tục chạy | 5 |
| T17 | Gửi trùng qua Kafka (cùng key) | Chỉ 1 bản ghi điện | 5 |
| T18 | Xuất 100.000 dòng với `-Xmx256m` | Không `OutOfMemoryError`, file mở được | 6 |
| T19 | Treo được duyệt: (a) ghi Có TK KH đúng; (b) chuyển vào TK TTTN | (a) `HOLDING → PROCESSING → POSTED_SUCCESS`, bút toán Nợ Nostro / Có TK KH, ref `-H{id}`; (b) `HOLDING → PROCESSING → SUSPENDED`, TK TTTN kênh tăng đúng số tiền, TK KH không đổi, có `suspense_t24_ref`; hồ sơ `TREO` đóng `SUCCESS` và có **đúng 1** hồ sơ `CAT_TREO` `ORIGINAL` | 3 |
| T20 | Cắt treo – Trả lại được duyệt | `SUSPENDED → PROCESSING → RETURNED`; TK TTTN giảm, TK chờ hoàn trả tăng; `cleared_at` có giá trị | 3 |
| T21 | Treo ghi Có sang TK bị khóa **sau khi** Maker gửi duyệt | Điện về `HOLDING`, không có bút toán, số dư TK KH không đổi; hồ sơ `AUTHORISED` + `ERROR` (`ACC_LOCKED`), chưa đóng; hàng chờ Treo không hiện hồ sơ này | 3 |
| T22 | Gửi duyệt với TK đích là TK nội bộ (TK TTTN / Nostro) ở Treo, Báo có, Điện về | `400 INVALID_CREDIT_ACCOUNT` | 3 |
| T23 | `RetryJob` hết lượt và nhóm "Cần kiểm tra" | (a) Chặng `DIRECT` gặp `COB_RUNNING` quá 5 lần → `REPAIR` + hồ sơ `DIEN_VE` (`RETRY_EXHAUSTED`); (b) chặng `HOLD` hết lượt → về `HOLDING`, hồ sơ báo lỗi; (c) `INSUFFICIENT_BALANCE` → vào hàng chờ ngay, `retry_count = 0` | 4 |
| T24 | `POSTED_THEN_TIMEOUT` ở chặng `HOLD` (vào TK TTTN) **và** ở chặng `CUT_CREDIT` | `POSTING_UNKNOWN` → inquiry đúng `current_posting_ref` → `SUSPENDED` / `POSTED_SUCCESS`; TK TTTN tăng / giảm **đúng 1 lần**; hồ sơ `SUCCESS`; trong lúc `POSTING_UNKNOWN`, chuyển xử lý lại → `409 NOT_TRANSFERABLE` | 4 |
| T25 | Bất biến: bắn lô 200 điện (mix có lỗi) + xử lý ngẫu nhiên ở Điện về, Treo, Cắt treo + chế độ `RANDOM_FAIL` rồi về `ONLINE` và chạy `RetryJob` tới khi hết điện đang lỗi | I1 đúng cho cả 4 kênh; I2, I4 đúng; không TK TTTN nào âm | 4 |
| T26 | 50 luồng đồng thời cùng kênh: một nửa duyệt Treo vào TK TTTN (Có TK TTTN), một nửa Báo có (Nợ TK TTTN) | Không deadlock (khóa theo thứ tự `id`), số dư TK TTTN cuối đúng | 3 |
| T27 | Ép cắt treo vượt số dư TK TTTN (gọi thẳng Mock T24) | `422 INSUFFICIENT_BALANCE`; DB chặn bằng `chk_balance_not_neg` nếu bỏ qua kiểm tra ở service | 2 |
| T41 | Duyệt lô 20 hồ sơ Cắt treo, Checker là `lead01`; trong đó 1 dòng gửi `version` cũ, 1 dòng là hồ sơ do chính `lead01` gửi duyệt, 1 dòng Báo có sang TK bị khóa sau khi gửi duyệt | API trả `202`; lô xong với 18 `APPROVED`, 2 `SKIPPED` đúng `result_code`; dòng TK bị khóa là `APPROVED` + hồ sơ `ERROR`, điện về `SUSPENDED`; 17 điện còn lại mỗi điện **đúng 1** bút toán cắt treo; I1 đúng. Lặp lại với lô hồ sơ Treo | 5 |
| T42 | (a) Phát 2 lần cùng một message duyệt; (b) bỏ qua bước publish sau commit rồi chạy `RecoveryJob`; (c) "sập" sau TX1 của `approve`, trước khi ghi dòng, rồi giao lại message | (a) 1 bút toán, dòng không đổi kết quả; (b) dòng được phát lại và xử lý, `publish_attempts = 2`; (c) dòng thành `APPROVED`, **không** bị ghi `SKIPPED` | 5 |
| T43 | Điện về: (a) số TK sai định dạng, Maker sửa TK đúng, Checker duyệt; (b) sửa TK nhưng tên vẫn sai; (c) Checker trả về rồi Maker gửi lại | (a) `REPAIR → PROCESSING → POSTED_SUCCESS`, ref `-D{id}`, hồ sơ `SUCCESS`; (b) điện sang `HOLDING` + hồ sơ `TREO` mới, hồ sơ `DIEN_VE` đóng `ERROR` (`NAME_MISMATCH`); (c) hồ sơ `PENDING → ORIGINAL` có `checker_note`, gửi lại được | 4 |
| T44 | Chuyển xử lý lại: (a) hồ sơ Treo báo lỗi ở T21 được chuyển, Maker sửa sang TK khác, Checker duyệt; (b) 2 Operator chuyển cùng một hồ sơ cùng lúc | (a) hồ sơ cũ đóng, `superseded_by` trỏ sang hồ sơ mới; `POSTED_SUCCESS` với ref `-H{id mới}`, đúng 1 bút toán; (b) 1 thành công, 1 nhận `409`; vẫn chỉ 1 hồ sơ mở (M2) | 4 |
| T45 | Checker gán hồ sơ đang trống cho một Maker cụ thể; Maker đó sửa/gửi duyệt được như khi tự nhận; gán hồ sơ đã có người giữ; gán cho tài khoản không phải Maker. Checker gỡ hồ sơ đang có người giữ; gỡ hồ sơ chưa ai giữ; gỡ hồ sơ đã `PENDING` | Gán: `assignee_id` = Maker được chỉ định; gán lần 2 → `409 CASE_ALREADY_ASSIGNED`; gán cho non-Maker → `404 MAKER_NOT_FOUND`. Gỡ: `assignee_id = NULL`, Maker khác `claim` được; gỡ hồ sơ trống → `409 CASE_NOT_ASSIGNED`; gỡ hồ sơ `PENDING` → `409 INVALID_CASE_STATE` | 5 (bổ sung) |

T28–T40 là kịch bản của giai đoạn 2 (xem `roadmap.md`), vì vậy kịch bản mới của giai đoạn 1 đánh số từ T41. T45 thêm sau khi buổi 25 đã xong (người học yêu cầu bổ sung chức năng Checker gán/gỡ hồ sơ), không gắn với một buổi cụ thể trong lộ trình ban đầu.

Quản trị tham số ([§6.9](#69-quản-trị-tham-số-migration-v7), migration V7):

| Mã | Kịch bản | Kỳ vọng |
|---|---|---|
| T46 | ADMIN đề xuất đổi số TK Nostro của một kênh; kiểm tham số thật **trước** khi duyệt; CHECKER duyệt | Trước duyệt: TK giữ nguyên, đề xuất `PENDING` với `old_value` chứa TK cũ. Sau duyệt: TK đổi, đề xuất `APPROVED` có `checker_id` (G1) |
| T47 | Một người có cả hai vai trò ADMIN + CHECKER tự duyệt đề xuất của mình | `403 SELF_APPROVAL_NOT_ALLOWED` (G2) |
| T48 | Điện tới một người hưởng chạy hết STP thành công; thêm tên người đó vào black list rồi duyệt; bắn lại điện tương tự **ngay** (không chờ hết TTL cache) | Điện sau rơi vào `HOLDING` với `reason_code = BLACKLISTED` + hồ sơ `TREO` (G8, rule 6) |
| — | Xóa TK hạch toán đang hiệu lực · xóa dòng `validation_parameters` của kênh `ALL` · gửi `REGEX` không biên dịch được | `400 INVALID_PARAMETER_VALUE` (G5, G6, G7) |
| — | Hai đề xuất đang chờ trên cùng một dòng tham số · duyệt với `version` cũ | `409 PARAMETER_CHANGE_PENDING` (G4) · `409 CONCURRENT_MODIFICATION` (G3) |
| — | MAKER / OPERATOR gọi API tham số · CHECKER đề xuất · ADMIN duyệt | `403` cả ba (ma trận phân quyền §8) |

Tra soát ([§6.10](#610-tra-soát-điện-đã-hạch-toán-migration-v8), migration V8):

| Mã | Kịch bản | Kỳ vọng |
|---|---|---|
| T49 | (a) Trên điện `POSTED_SUCCESS`, `maker01` lập tra soát, `checker01` duyệt; (b) `checker01` trả về có ghi chú, `maker01` sửa nội dung rồi gửi lại, `checker01` duyệt; (c) `maker01` xóa tra soát đang chờ rồi lập tra soát mới | (a) `PENDING → APPROVED`, có Inputer / Authoriser. Điện vẫn `POSTED_SUCCESS`, `t24.ledger_entries` **không** thêm dòng nào, có đúng 2 event `INVESTIGATION_*`. (b) **Cùng một `id`** đi `PENDING → RETURNED → PENDING → APPROVED`, `version` tăng mỗi bước, khi gửi lại thì `checker_note` bị xóa trắng. (c) dòng cũ `DELETED`, dòng mới `PENDING` (TS2 chỉ tính tra soát đang mở) |
| T50 | (a) Lập tra soát cho điện `HOLDING`; (b) lập tra soát thứ hai khi tra soát đầu còn `PENDING` hoặc `RETURNED`; (c) hai Maker lập tra soát cùng lúc cho một điện | (a) `409 INVESTIGATION_NOT_ALLOWED`; (b) `409 INVESTIGATION_OPEN_EXISTS`; (c) đúng 1 thành công, người kia nhận `409 INVESTIGATION_OPEN_EXISTS` (index chặn, không phải 500) |
| T51 | (a) `lead01` (MAKER + CHECKER) gửi rồi tự duyệt hoặc tự trả về; (b) Checker duyệt với `version` cũ sau khi Maker đã gửi lại; (c) duyệt tra soát `RETURNED`, xóa tra soát `APPROVED` | (a) `403 SELF_APPROVAL_NOT_ALLOWED`; (b) `409 CONCURRENT_MODIFICATION`, tra soát vẫn `PENDING`; (c) `409 INVALID_INVESTIGATION_STATE` |
| — | Trả về không ghi chú · mã KBNN `123` / `12A4` · mã đơn vị chữ thường hoặc dài 21 ký tự · nội dung rỗng hoặc 501 ký tự | `400 VALIDATION_ERROR` (TS6) |
| — | CHECKER / OPERATOR lập tra soát · MAKER duyệt · mọi vai trò đọc danh sách | `403` cho hai thao tác đầu; đọc `200` |

**Hậu kiểm Treo / Cắt treo** (V9, [§6.3](#63-cắt-treo)) — `SuspensePostAuditIntegrationTest`, `HoldingControllerIntegrationTest`:

| Mã | Kịch bản | Kết quả mong đợi |
|---|---|---|
| T52 | (a) `checker01` hậu kiểm một hồ sơ Cắt treo (Báo có) đã duyệt xong; (b) lọc `lifecycle` / `auditStatus` quanh thao tác đó; (c) hậu kiểm hồ sơ **Treo** (hướng `CREDIT_CUSTOMER`) qua `/api/holding/post-audit` | (a) `audited_by` / `audited_at` được ghi, hồ sơ vẫn `AUTHORISED`, trạng thái điện **không đổi**, đúng 1 event `CASE_POST_AUDITED` (HK6); (b) hồ sơ không có trong hàng chờ mặc định; có ở `lifecycle=CLOSED`; chuyển từ `NOT_AUDITED` sang `AUDITED` sau khi hậu kiểm; (c) như (a) |
| T53 | (a) Hậu kiểm hồ sơ chưa duyệt xong; (b) hậu kiểm lại hồ sơ đã hậu kiểm; (c) lô gồm một hồ sơ hợp lệ + một hồ sơ chưa duyệt xong; (d) MAKER bấm Xác nhận HK; (e) hậu kiểm hồ sơ **Treo** qua menu **Cắt treo** | (a), (b) `409 INVALID_CASE_STATE` (HK2, HK4); (c) `409`, hồ sơ hợp lệ **vẫn chưa** hậu kiểm (HK5); (d) `403`; (e) `404 CASE_NOT_FOUND`, hồ sơ không bị đánh dấu |

---

## 12. Lộ trình triển khai

Ước lượng theo nhịp làm ngoài giờ. Mỗi sprint kết thúc khi đạt **Definition of Done (DoD)**: tính năng chạy được trên UI, các kịch bản test của sprint xanh, README cập nhật cách chạy.

### Sprint 0 — Học nền (3–4 tuần, trước khi code dự án)

- **Java core:** `record`, `enum`, `Optional`, Stream API, `BigDecimal`, `java.time`, concurrency cơ bản (`ExecutorService`, `CountDownLatch`, `CompletableFuture`).
- **Spring core:** IoC/DI, bean scope, proxy & AOP, `@Transactional` (propagation, isolation, rollback rule).
- **JPA/Hibernate:** vòng đời entity, persistence context, dirty checking, fetch type, N+1, `@Version`, `@Lock`.
- **PostgreSQL:** index, mức cô lập transaction, `SELECT … FOR UPDATE`, `SKIP LOCKED`.
- **Test:** JUnit 5, Mockito, Testcontainers.
- *Kết quả:* một repo nháp nhỏ để thử từng chủ đề.

### Sprint 1 — Nền móng & xác thực (~1.5 tuần)

- Dựng repo, Docker Compose profile `core`, Flyway `V1`, `V2`, `DevDataSeeder`.
- `common`: `GlobalExceptionHandler`, `CorrelationIdFilter`, `@ConfigurationProperties`.
- Auth: `JwtTokenProvider`, `JwtAuthenticationFilter`, `CustomUserDetailsService`, `/api/auth/login`, `/api/auth/me`.
- springdoc-openapi, cấu hình test Testcontainers dùng chung.
- Angular: layout (`nz-layout` + **menu 6 mục** theo role, [§6.0](#60-menu-và-vai-trò)), trang đăng nhập, `jwt.interceptor`, `error.interceptor`, `role.guard`.
- **DoD:** đăng nhập được bằng 7 user mẫu, menu hiển thị đúng theo role; test `@WebMvcTest` cho 401/403.

### Sprint 2 — Mock T24 & lõi STP (~2 tuần)

- Flyway `V3`, `V4`; seed tài khoản KH + 12 TK nội bộ.
- Mock T24: entity (có `account_type`), 4 API nghiệp vụ, bút toán Nợ/Có hai TK, pessimistic lock **theo thứ tự `id`**, idempotency, `INSUFFICIENT_BALANCE`, API admin + `SimulationConfig` (đủ 5 chế độ).
- `CoreBankingClient` + `HttpCoreBankingClient` (timeout, ánh xạ lỗi).
- Parser 4 kênh, `ParserRegistry`, `IngestService`, `PaymentStateMachine` (9 trạng thái + kiểm tra chặng), `payment_events`.
- Validation chain, `StpService`, `StpEventListener` (`AFTER_COMMIT` + `@Async`); STP đưa điện lỗi sang `HOLDING` / `REPAIR` (hồ sơ xử lý có từ Sprint 3).
- Simulator API + formatter.
- Angular: menu Điện về – tab *Tra cứu điện* (danh sách, drawer chi tiết: bản tin gốc + timeline), modal Simulator.
- **DoD:** T1–T6, T27 xanh; bắn lô 20 điện từ UI và thấy đủ trạng thái (gồm `HOLDING`, `REPAIR`).

### Sprint 3 — Treo & Cắt treo (Maker–Checker) (~2.5 tuần)

- Flyway `V5` (`work_cases`); cấu hình TK TTTN / TK chờ hoàn trả + validator khởi động.
- `WorkCase`, `WorkCaseLedger`: state machine mở hồ sơ trong cùng transaction khi điện vào `REPAIR` / `HOLDING` / `SUSPENDED`.
- `PostingLeg`, `PostingCommandFactory`, `PostingExecutor`, `LegResultMapper` cho 4 chặng.
- Khung `casework`: nhận / trả lại hàng chờ / sửa / gửi duyệt / trả về / duyệt (2 transaction); tra cứu TK (M5).
- Treo (chặng `HOLD`; vào TK TTTN thì sinh hồ sơ `CAT_TREO`) và Cắt treo (`CUT_CREDIT` / `CUT_RETURN`).
- Angular: menu Treo và Cắt treo (hàng chờ, form Maker có xem trước bút toán, màn hình so sánh của Checker); khối "Hồ sơ xử lý" và "Bút toán" trong drawer.
- **DoD:** T4 (bản Sprint 3), T8–T11, T19–T22, T26 xanh; demo trên UI: điện sai tên → Treo → Maker chuyển vào TK TTTN → Checker duyệt → Cắt treo → Maker Báo có → Checker duyệt → số dư TK TTTN về 0.

### Sprint 4 — Điện về & Monitoring (~2 tuần)

- Resilience4j: circuit breaker `t24`, retry `t24-read`.
- `RetryJob` (`SKIP LOCKED`, backoff, **hết lượt → hàng chờ**), `RecoveryJob`, `InquiryService`; cập nhật hồ sơ khi chặng kết thúc từ Monitoring.
- Điện về: `RepairCaseService` (sửa, gửi duyệt, duyệt → chạy lại STP với ref `-D`).
- Monitoring: danh sách lỗi 4 nhóm, Inquiry, **chuyển xử lý lại** (`CaseTransferService`); chuyển tiếp API chế độ giả lập; endpoint health tổng hợp.
- Angular: menu Điện về – tab *Điện lỗi cần sửa*; menu Monitoring (điều khiển Mock T24, danh sách lỗi, thẻ sức khỏe).
- **DoD:** T7, T12–T15, T23–T25, T43, T44 xanh; demo được trọn kịch bản `POSTED_THEN_TIMEOUT` trên UI ở chặng Treo và Cắt treo; demo một điện lỗi → Điện về → sửa → thành công, và một hồ sơ Treo lỗi → chuyển xử lý lại → thành công.

### Sprint 5 — Kafka & Redis (~2 tuần)

- Docker Compose profile `full`; `KafkaMessageIngestGateway`, consumer manual ack, DLT.
- Phân loại lỗi consumer: `RetryableException` / `NonRetryableException` ([§6.7](#67-kafka--redis-sprint-5)).
- Redis: chặn trùng sớm (ghi key sau commit), **khóa mềm hồ sơ** cho cả 3 hàng chờ, cấu hình `RedisCacheManager`; ShedLock cho `RetryJob`, `RecoveryJob`.
- Duyệt theo lô cho Treo và Cắt treo ([§6.8](#68-duyệt-theo-lô-sprint-5)): Flyway `V6`, API nhận lô, `ApprovalBatchConsumer`, `RecoveryJob` phát lại dòng `QUEUED`, màn hình Checker chọn nhiều.
- Monitoring bổ sung Kafka consumer lag.
- **DoD:** T16–T17, T41–T42 xanh; T2–T3 xanh khi `clearing.ingest.mode=kafka`.

### Sprint 6 — Dashboard, Báo cáo & hoàn thiện (~1.5 tuần)

- Query tổng hợp + `@Cacheable` 30 giây; API summary/hourly.
- 4 báo cáo Excel streaming (gồm `suspense-outstanding`, `suspense-movements`).
- Thẻ đối soát TK TTTN (bất biến I1) + API `suspense-reconciliation`.
- Angular: Dashboard (`nz-statistic` + biểu đồ + thẻ đối soát), màn hình Báo cáo.
- Viết README (kiến trúc, cách chạy, kịch bản demo) và 3–5 ADR trong `docs/adr`.
- **DoD:** T18 xanh; chạy được kịch bản demo từ đầu đến cuối trong 10 phút.

| Sprint | Thời lượng | Cộng dồn |
|---|---|---|
| 0 | 3–4 tuần | (trước khi code) |
| 1 | 1.5 tuần | 1.5 |
| 2 | 2 tuần | 3.5 |
| 3 | 2.5 tuần | 6 |
| 4 | 2 tuần | 8 |
| 5 | 2 tuần | 10 |
| 6 | 1.5 tuần | **11.5** |

Thứ tự thực hiện thật (theo `roadmap.md`): Sprint 1–4, chốt bản lõi, rồi Sprint 6 trước Sprint 5 (sau Tết).

---

## 13. Mở rộng sau

| Hướng | Học thêm được gì |
|---|---|
| **Giai đoạn 2 — chuyển sang microservice** (lộ trình buổi 63–108; kiến trúc đích ở `architecture.md` §12) | Strangler Fig, API Gateway, Transactional Outbox, CQRS, contract test, tracing phân tán |
| Tách `mockt24` thành Maven module / app riêng | Multi-module, gọi service-to-service thật (bước đầu của giai đoạn 2) |
| Transactional Outbox thay cho `@TransactionalEventListener` | Đảm bảo không mất sự kiện khi app sập |
| Clearing Out: sinh điện trả lại thật (Nợ TK chờ hoàn trả / Có Nostro) | Luồng điện đi, đối xứng với Clearing In |
| Duyệt Treo kèm **trả lại ngay** (một lần duyệt, hai bút toán: Nợ Nostro / Có TK TTTN rồi Nợ TK TTTN / chuyển trả) | Hệ thống thật làm hai bút toán liên tiếp trong một lần duyệt; phải lưu kết quả bút toán thứ nhất ngay để lần chạy lại bỏ qua nó |
| **Chia điện** (phân hồ sơ đều cho các Maker đang hoạt động), chuyển hồ sơ cho người khác, SLA xử lý và cảnh báo hồ sơ quá N ngày | Phân việc, scheduler, truy vấn theo người xử lý |
| **Điều chỉnh** (revert) giao dịch đã duyệt — mô hình hai pha trên cùng hồ sơ (`action1/status1` ↔ `action2/status2`, khóa bằng mã FT điều chỉnh) | Quy trình hai giai đoạn trên cùng hồ sơ; bút toán đảo. Hậu kiểm đã làm ở [§6.3](#63-cắt-treo) (V9) — chỉ đánh dấu đã kiểm lại, **không** dựng pha thứ hai: clearing-in nối các lần xử lý bằng chuỗi hồ sơ `superseded_by`, không phải hai cặp cột trên một dòng |
| Recheck rule qua cổng trước khi duyệt; gửi email thông báo | Tích hợp hệ thống ngoài |
| Đẩy thay đổi trạng thái điện / hồ sơ xuống giao diện bằng SSE (nguồn: `payment_events` sau commit) thay cho tự làm mới định kỳ | `SseEmitter`, phát lại sự kiện bị lỡ theo `Last-Event-ID`; nhiều instance thì cần Redis Stream làm kênh chung |
| Cắt treo một phần, gộp nhiều điện vào một lần cắt treo | Bút toán nhiều dòng |
| Bảng `payment_postings` (mỗi chặng một dòng) thay cho các cột chặng trên điện | Chuẩn hóa dữ liệu, so sánh trade-off với thiết kế hiện tại |
| Đối soát cuối ngày (Mock T24 ↔ Clearing In), gồm phía Nostro và các điện đang `REPAIR` / `HOLDING` | Batch processing, Spring Batch |
| Chạy 2 instance (ShedLock đã có từ Sprint 5) | Kiểm chứng scheduler phân tán và `SKIP LOCKED` khi có 2 instance thật |
| Refresh token, Keycloak | OAuth2 / OIDC chuẩn |
| Prometheus + Grafana | Metrics nghiệp vụ tùy biến với Micrometer |
| Virtual threads (Java 21) | So sánh với thread pool truyền thống |
