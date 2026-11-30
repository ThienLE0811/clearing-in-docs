# ADR 0007 — Báo cáo Excel streaming bằng JDBC + `fetchSize`

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2027-02-18 (buổi 52; code ở buổi 50–52)
- **Bối cảnh liên quan:** master plan §6.6 (Báo cáo, kỹ thuật streaming), §8 (`GET /api/reports/{type}/export`), §10.4 (transaction), §10.5 (tiền); architecture.md §8.5 (bảo mật); kịch bản T18.

## Bối cảnh

Menu Báo cáo xuất 4 file `.xlsx` (`payments`, `suspense-outstanding`, `suspense-movements`, `posting-journal`). Số dòng không giới hạn: một kỳ dài có thể là hàng trăm nghìn điện. Mục tiêu kiểm chứng ở §6.6 / T18: **xuất 100.000 dòng với `-Xmx256m` không `OutOfMemoryError`**.

Cách "tự nhiên" với Spring Data JPA — `repository.findAll(spec)` ra `List<IncomingPayment>`, dựng cả workbook trong bộ nhớ (Apache POI `XSSFWorkbook`), ghi ra `byte[]` rồi trả về — giữ **ba bản** dữ liệu trong heap cùng lúc: danh sách entity (kèm persistence context theo dõi từng entity), mô hình workbook, và mảng byte kết quả. Bộ nhớ tăng tuyến tính theo số dòng nên sớm muộn cũng OOM, và trong lúc chờ, người dùng không nhận được byte nào.

Có thêm một điểm dễ sai: muốn gửi dần dữ liệu thì dùng `StreamingResponseBody`, nhưng lambda đó chạy trên **luồng khác, sau khi controller đã return** — lúc ấy không còn transaction hay persistence context của request, nên không thể dựa vào `@Transactional` của controller / service để giữ con trỏ DB mở.

## Quyết định

1. **Controller trả `StreamingResponseBody`** (`ReportController`), đặt sẵn `Content-Type` xlsx và `Content-Disposition: attachment; filename="{type}_{yyyyMMddHHmmss}.xlsx"` (giờ VN, lấy từ `Clock` — P7).
2. **Bên trong lambda, tự mở transaction read-only** bằng `TransactionTemplate.setReadOnly(true)`. Driver PostgreSQL chỉ trả kết quả theo từng lô (cursor phía server) khi `autoCommit = false` **và** có `fetchSize`; transaction chính là thứ tắt `autoCommit`.
3. **Đọc bằng `JdbcTemplate` + `setFetchSize(1000)` + `RowCallbackHandler`**, không qua JPA: mỗi dòng `ResultSet` được ghi ngay rồi bỏ, không tạo entity, không có persistence context.
4. **Ghi bằng FastExcel** (`org.dhatim.fastexcel`), một writer kiểu streaming: `Worksheet.value(row, col, …)` rồi **`flush()` mỗi 5.000 dòng** để đẩy phần đã ghi xuống `OutputStream` của response.
5. **Tiền ghi dạng `BigDecimal`** (`rs.getBigDecimal`) — ô số trong Excel, không đi qua `double` ở code (P6).
6. **Phân quyền:** mọi role đã đăng nhập (§8). Vì đây là endpoint async đầu tiên, `JwtAuthenticationFilter` phải xác thực lại ở lượt *async dispatch* của Tomcat (commit backend `09d4a28`) — nếu không, luồng ghi file mất `SecurityContext` và bị từ chối.
7. **Frontend** (`ReportApi`, buổi 52): `HttpClient.get(url, { responseType: 'blob', observe: 'response' })`, tên file lấy từ `Content-Disposition` (backend expose header này trong CORS — `SecurityConfig`), lưu qua thẻ `<a download>` với URL `blob:`. Khi request lỗi, body lỗi là `Blob` nên `error.interceptor` đọc Blob → JSON để vẫn hiện đúng `ProblemDetail`.

## Phương án đã cân nhắc

| Phương án | Vì sao không chọn |
|---|---|
| JPA `findAll` → `List` → POI `XSSFWorkbook` → `byte[]` | Bộ nhớ tăng theo số dòng (entity + workbook + byte), OOM ở T18; người dùng chờ tới khi xong hết mới nhận byte đầu tiên. |
| JPA `Stream<T>` (`@QueryHints(fetchSize)`) | Vẫn tạo entity và persistence context giữ tham chiếu tới từng entity (phải `detach`/`clear` thủ công); vẫn cần transaction mở trong lambda — không đơn giản hơn JDBC mà tốn hơn. |
| Apache POI `SXSSFWorkbook` | Cũng streaming được (cửa sổ dòng trong bộ nhớ, phần còn lại ra file tạm), nhưng nặng hơn và cần dọn file tạm; FastExcel đủ cho báo cáo dạng bảng phẳng. |
| Phân trang `OFFSET/LIMIT` nhiều lần | Chậm dần ở trang sau, và dữ liệu có thể đổi giữa các trang (không nhất quán trong một file). Một câu SQL trong một transaction read-only cho ảnh chụp nhất quán. |
| Xuất bất đồng bộ (tạo job, lưu file, thông báo khi xong) | Đúng cho file rất lớn, nhưng thêm bảng job, nơi lưu file, dọn file cũ — quá mức cần thiết ở giai đoạn 1. Để dành cho `reporting-service` giai đoạn 2 nếu cần. |

## Hệ quả

- **Tích cực:**
  - Bộ nhớ heap gần như **không phụ thuộc số dòng**: tại mỗi thời điểm chỉ có ~1.000 dòng `ResultSet` và phần worksheet chưa flush.
  - Byte đầu tiên tới trình duyệt sớm; không giữ kết nối HTTP "im lặng" lâu.
  - Không đụng persistence context, không có rủi ro `LazyInitializationException` trong luồng ghi file.
- **Tiêu cực / ràng buộc:**
  - **Lỗi giữa chừng không trả được `ProblemDetail`:** khi đã gửi header `200` và một phần file, lỗi DB / mạng chỉ làm luồng bị cắt — người dùng nhận file hỏng. Lỗi kiểm tra đầu vào (mã báo cáo sai, tham số sai kiểu) vẫn ra 400 bình thường vì xảy ra trước khi bắt đầu ghi.
  - **Một kết nối DB bị giữ suốt thời gian xuất.** Nhiều người xuất kỳ dài cùng lúc có thể chiếm hết pool HikariCP; chưa giới hạn số lượt xuất đồng thời.
  - Câu SQL viết tay (`NamedParameterJdbcTemplate`), không dùng lại `Specification` của màn tra cứu — đổi cột / điều kiện thì phải sửa hai nơi.
  - Phía trình duyệt nhận **đủ** file (Blob trong bộ nhớ tab) rồi mới lưu. Với 100.000 dòng là vài MB — chấp nhận được; nếu cần file rất lớn thì đổi sang tải trực tiếp bằng đường dẫn có token ngắn hạn.

## Cách kiểm chứng

- **T18** — `PaymentsReportMemoryIntegrationTest`: sinh 100.000 điện bằng `generate_series`, xuất ra file tạm, mở lại kiểm số dòng. Chạy với heap giới hạn:
  `./mvnw test -Dtest=PaymentsReportMemoryIntegrationTest -DargLine="-Xmx256m"`.
- `ReportControllerIntegrationTest`, `SuspenseAndJournalReportIntegrationTest`: header `Content-Disposition`, nội dung từng báo cáo, dòng tổng `suspense-outstanding` khớp thẻ đối soát TK TTTN (I1).
- Frontend: `report-api.spec.ts` (tham số, blob, tên file), `download.spec.ts`, `error.interceptor.spec.ts` (body lỗi dạng Blob), `reports-page.spec.ts`.
- Thử nghịch (roadmap buổi 51, nếu dư giờ): đổi sang đọc toàn bộ vào `List` rồi chạy T18 với `-Xmx256m` để thấy `OutOfMemoryError`, sau đó khôi phục.
