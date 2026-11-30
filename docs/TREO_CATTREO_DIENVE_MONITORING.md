# Nghiệp vụ Treo, Cắt treo, Điện về, Monitoring: bối cảnh dự án

> Tài liệu này dùng làm ngữ cảnh cho AI. Phạm vi: service `com.seabank.fe` (FE Clearing-In Transfer, SeaBank).
> Đường dẫn file tính từ thư mục gốc `java/com/seabank/fe/`.
> Ý nghĩa nghiệp vụ được suy ra từ code, chưa đối chiếu tài liệu BA. Gặp chỗ nào mâu thuẫn thì đọc lại code để xác minh.

---

## 0. Kiến trúc chung

- **Không có REST controller cho nghiệp vụ.** API được đăng ký bằng annotation `@SeabService` (trên class) và `@SeabMethod(name = "<apiName>")` (trên method).
  - Mỗi API gồm 2 method. Method có `type = Register.VALIDATE` để validate request. Method còn lại xử lý chính.
  - Tên API: `utils/Constants.java`, interface `FeApiAuthenType`.
  - Controller REST duy nhất: `controller/StreamEventController.java` (`/sse`), dùng để đẩy event realtime cho FE.
- **Command chain (Apache Commons Chain):** `commandchain/**`. Mỗi chain là `ChainBase` gồm nhiều `BaseCustomCommand`.
  - Các command dùng chung một context (`*Ctx`, kế thừa `BaseCmdCtx`), trong đó có các cờ `isSuccess`, `isValidatedSuccess`, `isRecheckSuccess`...
  - Mỗi command tự kiểm tra cờ để quyết định có chạy tiếp hay bỏ qua.
- **Batch, sync và async:** các API gửi duyệt/duyệt chạy qua `BatchJobExecutor.execute(...)`.
  - Nếu số giao dịch ≥ ngưỡng `feApiConfig.asyncConfig.*` (`pendingTrx`, `authHolding`, `authCattreo`) thì đẩy Kafka để xử lý async. Ngược lại xử lý sync bằng virtual thread (`CompletableFuture`).
  - Kết quả từng giao dịch được log vào batch job: `Constants.BatchJobEvent`, `BatchJobStatus`.
- **Lock giao dịch:** trước khi gửi duyệt hoặc duyệt, hệ thống gọi `LockCleanupJob.validateLockTransaction(userId, lockIds)`.
  - lockId = `eventId + "HOLDING"`, hoặc `revertId + "REVERT"`.
- **Kiểm soát đồng thời:** dùng trường `version` (optimistic) và `findByEventIdForUpdate` (pessimistic). Trạng thái `PROCESSING` được dùng để chặn race condition.
- **Tích hợp ngoài:**
  - `ClearingInApiService`:
    - CIA02, CIA04: gửi lại điện về.
    - CIA31: cập nhật event store của Clearing-In.
    - CIA32: lấy event theo eventId.
    - CIA42: lấy kết quả recheck.
  - `FundTransferService`:
    - `getTransFI3*`: tạo FT inside, tức hạch toán nội bộ trên T24.
    - `getTransFO3`: tạo FT outside, tức chuyển ra ngân hàng khác (dùng cho trả lại).
  - `OfsService`: sinh chuỗi OFS cho T24.
- **Cổng thanh toán (gate):** `CITAD` (`CITAD_HO`, `CITAD_HCM`), `VCB`, `BIDV`.
- **Event realtime:** `TransactionEventListener.publishEvent(..., UPDATE_HOLDING | UPDATE_CATTREO, ...)` và `eventPublisher.publishEvent(TransactionEventDto)`. Các event này được đẩy tới FE qua SSE/Redis stream.

### Hằng số trạng thái (`Constants.Status`)
`ORIGINAL`, `PENDING_EDIT`, `PENDING`, `PROCESSING`, `AUTHORISED`, `PENDING_DC`, `AUTHORISED_DC`, `CANCEL`, `DELETE`, `DONE`, `ERROR`.

`Constants.T24Status`: `SUCCESS`, `ERROR`, `DONE`, `RETURN`, `SUSPEND`. Trường `statusT24` là kết quả hạch toán T24, tách riêng khỏi trường `status` là trạng thái nghiệp vụ.

`Constants.AuthTransactionType`: `HOLDING`, `HOLDING_TTTN`, `CAT_TREO`, `DIEN_VE`.

### Bảng thuật ngữ
| Thuật ngữ | Ý nghĩa | Bảng / Entity |
|---|---|---|
| Treo / GD trung gian / holding | Điện chuyển tiền đến không ghi có tự động được, phải xử lý tay | `transaction_holding` / `TransactionHoldingEntity` |
| Cắt treo / suspense | GD treo đã hạch toán vào TK trung gian (TTTN), chờ Báo có hoặc Trả lại | `suspense_transaction` / `SuspenseTransactionEntity` |
| TK cắt treo / TTTN | Danh sách TK trung gian. Nếu TK gợi ý thuộc danh sách này thì GD là cắt treo | `AccountCatTreoRepository`, `AccountCatTreoService` |
| Điện về | Điện lỗi tại Clearing-In hoặc khi hạch toán T24, cần sửa và gửi lại | `transaction_error`, `transaction_t24error` |
| Revert / Điều chỉnh (DC) | Bản ghi điều chỉnh của một GD đã duyệt. Các trường có hậu tố `DC` | `transaction_revert` / `TransactionRevertEntity` |
| Báo có (BAOCO) | Ghi có cho khách hàng từ TK TTTN, dùng FT inside | — |
| Trả lại (TRALAI) | Trả tiền về ngân hàng gửi, dùng FT outside | — |
| sendBack | Duyệt GD treo kèm trả lại ngay | cờ trên request duyệt |
| Recheck | Kiểm tra lại rule (cảnh báo/chặn) qua cổng trước khi duyệt | `service/recheck/*`, CIA42 |
| Hậu kiểm (HK) | Kiểm tra sau khi duyệt | `haukiem*` |
| Chia điện | Phân GD treo cho các user đang active | `commandchain/chiadien` |

---

## 1. Luồng Treo (`transaction_holding`)

### Vòng đời trạng thái
```
ORIGINAL --gửi duyệt--> PENDING --duyệt--> PROCESSING --recheck OK--> AUTHORISED
   ^                       ^                    |                       |- statusT24 = SUCCESS
   |                       +---recheck lỗi------+                       +- statusT24 = ERROR --> Monitoring
   +------------------- Monitoring "chuyển xử lý lại" (status = ORIGINAL) ---------------------+
```

### API (service `service/TransactionHoldingService.java` và `service/MainTransactionService.java`)
| apiName | Chức năng |
|---|---|
| `chiadienTransaction` | Chia điện: phân đều GD cho các user đang active |
| `chooseTransaction` | User tự lấy GD về xử lý |
| `getListTransactionHolding`, `detailTransactionHolding` | Xem danh sách, xem chi tiết |
| `editTransaction` | Sửa TK gợi ý, nội dung... |
| `backTransaction` / `forwardTransaction` | Trả lại / chuyển GD cho user khác |
| `lockTransaction` / `unlockTransaction` | Khóa / mở khóa GD |
| `deleteTransaction`, `updateSLAReason`, `getGroupEmailSuggest` | Xóa GD, cập nhật lý do SLA, gợi ý nhóm email |
| `pendingTransaction` (transactionType=`HOLDING`) | Gửi duyệt |
| `authTransaction` (transactionType=`HOLDING`) | Duyệt |
| `haukiemTransaction` | Hậu kiểm |

### Các bước
1. **Chia điện / lấy GD:** chain `ChiaDienTransactionCmdChain` hoặc `ChooseTransactionCmdChain`.
   - Tìm GD holding/revert.
   - `ChiaDienCalcAssigneeTrxCmd`: gán eventId cho user theo base/remainder.
   - Upsert `transaction_holding` với `status=ORIGINAL` và `userXuly`.
   - Gửi Kafka.
2. **Gửi duyệt:** `MainTransactionService.pendingTransaction`.
   - Kiểm tra lock.
   - `PendingTransactionFactory` chọn `PendingTrxHoldingProcessor`.
   - Recheck (`RecheckTrxHoldingCmd`).
   - Chuyển GD sang `status=PENDING`.
   - Nếu TK gợi ý thuộc danh sách TK cắt treo thì ghi vào `tttnAccnt`/`tttnAccntName` (và để trống `rvAccnt`). Ngược lại ghi vào `rvAccnt`/`rvName`.
3. **Duyệt:** `MainTransactionService.authTransaction`, sau đó `AuthTransactionFactory.getAuthTrx("HOLDING")` trả về `AuthTrxHoldingProcessor`.
   - Validate tổng thể:
     - Người duyệt phải khác người nhập.
     - GD có `sendBack` thì bắt buộc có `tttnAccnt`.
     - Đúng version và đang `PENDING`.
     - Nếu có `revertId` thì kiểm tra trên bản ghi revert (`versionDC`, `statusDC`).
   - Chạy async (Kafka topic `kafkaConfig.topics.authTransactionHolding`, consumer `consumer/AuthTransactionHoldingConsumer`) hoặc sync.
   - Mỗi GD đi qua `AuthTrxHoldingCmdChain`, rồi tới `AuthTrxHoldingPostChain` nếu bước trước thành công.

   **`AuthTrxHoldingCmdChain`**
   - `AuthTrxHoldingValidateCmd`:
     - `findByEventIdForUpdate`.
     - Xác định `isRevertTransaction` và `isTransactionCatTreo` (tttnAccnt thuộc danh sách TK cắt treo).
     - Kiểm tra version và trạng thái `PENDING`.
     - Chặn nếu GD đang `PROCESSING`.
     - Set `status=PROCESSING`. Set luôn trên bản ghi revert nếu có.
   - `AuthTrxHoldingRecheckCmd`:
     - Nếu `skipRecheck` thì cập nhật AUTHORISED ngay.
     - Ngược lại, gọi recheck theo gate và poll kết quả CIA42.
     - Lỗi: reset GD về `PENDING` (`resetPendingStatus`), đánh dấu `isRecheckSuccess=false`, trả về thông tin alert.
     - OK: `status=AUTHORISED`, lưu `timeAuth`, `authoriser`, `fileAttach`, `sendBack`, `slaResult` (`SlaUtils.calSla`). Publish `UPDATE_HOLDING`.

   **`AuthTrxHoldingPostChain`**
   - `AuthTrxHoldingFTInsideCmd`:
     - Tạo FT nội bộ (FI3) vào `rvAccnt`, hoặc vào `tttnAccnt` nếu là cắt treo.
     - Idempotent: nếu đã có `ftCattreo`/`ftTttn` thì bỏ qua.
     - Lưu mã FT ngay sau khi tạo được.
     - Tạo FT lỗi thì báo `T24_POSTING_FAILED`.
   - `AuthTrxHoldingFTOutSideCmd`: chỉ chạy khi GD là cắt treo **và** `sendBack=true`, **và** FT inside đã thành công. Tạo FO3 trả lại ngân hàng gửi.
   - `AuthTrxHoldingSaveEventStoreCmd`: gọi CIA31 cập nhật Clearing-In.
     - Bỏ qua nếu GD là cắt treo mà không có sendBack.
     - Status gửi đi: `DONE` (GD thường thành công), `RETURN` (cắt treo thành công), `ERROR` (thất bại).
     - Với GD revert, dùng các trường `reClearing*`.
   - `AuthTrxHoldingSubCmdChain` (chạy trong 1 DB transaction qua `TransactionTemplate`):
     - `AuthTrxHoldingSaveTreoCmd`: có FT inside thì `statusT24=SUCCESS` (`authTransactionWithRecheck` hoặc `authTransactionCatTreoWithRecheck`). Không có thì `statusT24=ERROR` và lưu error message (`authTransactionUpdateFailed`).
     - `AuthTrxHoldingSaveCatTreoCmd`: nếu là cắt treo và FT inside thành công thì **INSERT vào `suspense_transaction`**, tức sinh GD cắt treo.
       - Có sendBack: `action1=TRALAI`, `status1=AUTHORISED`, `statusT24` tính theo kết quả FT outside.
       - Không có sendBack: `status1=ORIGINAL`.
   - `AuthTrxHoldingSendMailCmd`: gửi email.
   - `AuthTrxHoldingPushAccCCharCmd`: gọi API `pushAccCChar`.
4. **Recovery:** `service/AuthTrxHoldingRecoveryScheduler.java` chạy theo `@Scheduled` + ShedLock, mặc định 60s một lần. GD bị kẹt ở `PROCESSING` quá ngưỡng thời gian sẽ được reset về `PENDING`, áp dụng cho cả holding và revert con.

---

## 2. Luồng Cắt treo (`suspense_transaction`)

Nguồn sinh: bước `AuthTrxHoldingSaveCatTreoCmd` ở luồng Treo.

Mỗi bản ghi có 2 giai đoạn:
- Giai đoạn 1: `action1`, `status1`, `inputter1`, `authoriser1`.
- Giai đoạn 2: `action2`, `status2`, `inputter2`, `authoriser2`. Chỉ dùng khi có điều chỉnh, tức `ftDieuChinh` có giá trị.

Mã FT: `ftTttn` (FT vào TK TTTN), `ftCattreo2`, `ftCattreo3` (FT báo có/trả lại, số 3 dùng khi có ftDieuChinh revert).

### API (`service/SuspenseTransactionService.java`; logic chính ở `service/svcprocessor/SuspenseTransactionProcessor.java`)
| apiName | Chức năng |
|---|---|
| `getListTransactionCatTreo` | Xem danh sách |
| `processCatTreo` | Chọn action BAOCO/TRALAI (`updateTransactionCatTreoByAction`, có thể đặt action1 và action2) |
| `editTransactionCatTreo` | Sửa thông tin. Chỉ cho phép khi status thuộc ORIGINAL/PENDING/PENDING_EDIT/AUTHORISED_DC |
| `pendingTransactionCatTreo` | Gửi duyệt. Không có ftDieuChinh thì `status1=PENDING`, có thì `status2=PENDING` |
| `returnTransactionCatTreo` | Trả lại về `ORIGINAL`. Có xử lý cả bản ghi revert |
| `authTransactionCatTreo` | Duyệt |
| `dcTransactionCattreo` | Gửi điều chỉnh: `AUTHORISED` → `PENDING_DC`, đồng thời cập nhật `transaction_revert` |
| `cancelDCTransactionCattreo` | Hủy điều chỉnh: `PENDING_DC` → `AUTHORISED`, revert → `CANCEL` |
| `haukiemTransactionCattreo` | Hậu kiểm. Chỉ áp dụng cho GD `AUTHORISED`/`AUTHORISED_DC` có action BAOCO/TRALAI |

### Duyệt cắt treo
`AuthTrxCatTreoProcessor.validate`:
- `action` phải là `BAOCO` hoặc `TRALAI`.
- Version phải khớp.
- Status phải đúng, xét theo ftDieuChinh.

Sau đó xử lý sync, hoặc async qua Kafka topic `kafkaConfig.topics.authTransactionCatTreo` (consumer `AuthTransactionCatTreoConsumer`). Mỗi GD đi qua `AuthTrxCatTreoCmdChain`:
1. `AuthTrxCatTreoValidateCmd`
2. `AuthTrxCatTreoCreateFTInsideCmd`: chỉ khi **BAOCO**. Tạo FI3 từ TK TTTN sang TK khách hàng. Idempotent. Lưu `ftCattreo2` (hoặc `ftCattreo3` nếu có điều chỉnh revert).
3. `AuthTrxCatTreoCreateFTOutSideCmd`: chỉ khi **TRALAI**. Tạo FO3 trả về ngân hàng gửi. Idempotent.
4. `AuthTrxCatTreoSaveEventStoreCmd`: gọi CIA31 với status `DONE`.
5. `AuthTrxCatTreoSaveCmd`: `AUTHORISED`, `statusT24` = SUCCESS hoặc ERROR, lưu FT và error message. Có nhánh riêng cho trường hợp có và không có ftDieuChinh.
6. `AuthTrxCatTreoSendMailCmd`

### Điều chỉnh / Revert
`service/factory/revertTransaction/RevertTrxFactory` chọn processor theo transactionType:
- `DIEN_VE`: `RevertTrxDienVeProcessor`
- `HOLDING`: `RevertTrxHoldingProcessor`
- `HOLDING_TTTN`: `RevertTrxHoldingTTTNProcessor`
- `CAT_TREO`: `RevertTrxCatTreoProcessor`

Duyệt revert dùng `commandchain/authrevert/*` và `service/factory/authTrxRevert/*`. Riêng revert loại HOLDING/HOLDING_TTTN được duyệt qua chính luồng Treo bằng tham số `revertId` (xem mục 1).

---

## 3. Luồng Điện về (`transaction_error`, `transaction_t24error`)

Đây là điện lỗi trước khi trở thành GD treo. Có 2 nguồn, phân biệt bằng `source`:

| source | Kafka topic | Consumer | Bảng |
|---|---|---|---|
| `ERROR` (lỗi tại Clearing-In) | `kafkaConfig.topics.clearing-in-error` | `consumer/ClearingInErrorConsumer` | `transaction_error` |
| `T24ERROR` (lỗi hạch toán T24) | `kafkaConfig.topics.clearing-in-T24-error` | `consumer/ClearingInT24ErrConsumer` | `transaction_t24error` |

Cả 2 consumer làm cùng một việc:
- Nhận eventId.
- Gọi CIA32 lấy event store (VCB, BIDV hoặc CITAD).
- Map dữ liệu qua `TransactionMapper.mapEventStores`.
- Lưu entity với `version=0`.

### Gửi duyệt
`pendingTransaction` với transactionType=`DIEN_VE` → `PendingTrxDienVeProcessor` → `SendApproveTrxInCmdChain` gồm 3 command:
- `PreCheckTrxInCmd`
- `RecheckTrxDienVeCmd`
- `PendingTrxInCmd`: chạy câu UPDATE trên bảng tương ứng với source. Set `status=PENDING` và cập nhật TK nợ, TK có, tên, nội dung...

### Duyệt
`authTransaction` với transactionType=`DIEN_VE` và `source`. `AuthTransactionFactory` chọn processor:
- source `ERROR`: `AuthTrxDienVeErrorProcessor`
- source `T24ERROR`: `AuthTrxDienVeT24ErrorProcessor`

Validate:
- Người duyệt phải hợp lệ.
- Status đúng (`checkStatusAuthTransactionWithoutRefNo`).
- Version khớp.

Mỗi GD đi qua `AuthTrxDienVeCmdChain`:
1. `AuthTrxDienVeRecheckCmd`
2. `AuthTrxDienVeSaveEventStoreCmd`:
   - source `ERROR`: gọi **CIA04**.
   - source `T24ERROR`: gọi **CIA02**.

   Request gồm eventId, eventStore (map theo gate), TK nợ/có, số tiền, ccy, nội dung mới. Clearing-In sẽ xử lý lại điện.

Cập nhật kết quả:
- Thành công: `status=AUTHORISED`, `statusT24=SUCCESS`.
- Thất bại: `status=AUTHORISED`, `statusT24=ERROR`, lưu `error_message`.

**Khác với luồng Treo:** luồng Điện về không tạo FT. Service chỉ đẩy dữ liệu đã sửa về Clearing-In.

Xem danh sách: các API `getListTransactionErrorWithRevert` và `getDetailTransactionError` (`Constants.FeApiAuthenType.TransactionErrorService`).

---

## 4. Monitoring

Monitoring là màn theo dõi các GD **hạch toán T24 lỗi** (`statusT24 = ERROR`), cho phép chuyển chúng về xử lý lại.

File: `service/MonitoringService.java`, `service/factory/monitoring/*`.

Thiết kế theo strategy:
- Interface `MonitoringHandler`, gồm `supports(type)`, `fetch(...)`, `update(...)`.
- `MonitoringHandlerRegistry` chọn handler theo `type`. Không có handler phù hợp thì báo lỗi `ERROR_TYPE_INVALID`.

### `getListTransactionMonitoring(MonitoringFilterReq)`
Request gồm `type[]`, `gate` (tùy chọn), `startTimeFrom`, `startTimeTo` (epoch).

| type | Handler | Nguồn dữ liệu | sourceError |
|---|---|---|---|
| `trunggian` | `TrungGianMonitoringHandler` | `transaction_holding` có `statusT24=ERROR` + `transaction_revert` có `transactionType ∈ {HOLDING, HOLDING_TTTN}` và `statusT24DC=ERROR` | "GD trung gian" |
| `baoco` | `SuspenseMonitoringHandler` | `suspense_transaction` có `statusT24=ERROR` và action=BAOCO (action1 khi action2 null, hoặc action2) | "GD báo có" |
| `tralai` | `SuspenseMonitoringHandler` | như trên, với action=TRALAI | "GD trả lại" |

Kết quả của các type được gộp lại và sắp xếp theo `refNo`. Với bản ghi suspense:
- Có `ftDieuChinh`: lấy `status2`/`authoriser2`.
- Không có: lấy `status1`/`authoriser1`.

### `transferTransactionMonitoring(UpdateTransactionMonitoring)`: "chuyển xử lý lại"
Các events được nhóm theo `type`, rồi `handler.update(...)` xử lý:
- **trunggian:**
  - Event không có `revertId`: `transaction_holding.status = ORIGINAL`, ghi `transferMoniUser`, `transferMoniTime`, publish `UPDATE_HOLDING`.
  - Event có `revertId`: cập nhật `transaction_revert` tương tự.
- **baoco/tralai:** `suspense_transaction` được set về `ORIGINAL`, ghi `transferMoniUser`, `transferMoniTime` (`updateSuspenseInfoByEventIds`).

API trả về tổng số dòng đã cập nhật. Sau bước này GD quay lại hàng chờ và đi lại luồng 1 hoặc 2.

### Lưu ý / điểm nghi vấn
- `Constants.Type.DIEN_VE = "dienve"` và `TransType.GD_VE = "GD Điện về"` đã được khai báo, nhưng **không có handler nào nhận type `dienve`**. Gọi Monitoring với type này sẽ lỗi `ERROR_TYPE_INVALID`. Chưa rõ đây là chủ ý (Điện về đã có màn riêng) hay còn thiếu.
- `UpdateListTransactionHolding` có dòng log thừa `log.info("123ADS")`.
- Nhánh revert trong trunggian không publish event `UPDATE_HOLDING`, khác với nhánh holding.

---

## 5. Bảng tra nhanh file

| Chủ đề | File |
|---|---|
| Hằng số, tên API, trạng thái | `utils/Constants.java` |
| Gửi duyệt / duyệt (Treo, Điện về) | `service/MainTransactionService.java`, `service/factory/authtransaction/*`, `service/factory/pendingtransaction/*` |
| Chain duyệt Treo | `commandchain/authtrxholding/**` |
| Chain gửi duyệt Treo / Điện về | `commandchain/sendapprovetrxholding/**`, `commandchain/sendapprovetrxin/**` |
| Chia điện / lấy GD | `commandchain/chiadien/**`, `commandchain/choosetrxholding/**` |
| Cắt treo | `service/SuspenseTransactionService.java`, `service/svcprocessor/SuspenseTransactionProcessor.java`, `service/svcprocessor/AuthTrxCatTreoProcessor.java`, `commandchain/authtrxcattreo/**` |
| Điện về | `consumer/ClearingInErrorConsumer.java`, `consumer/ClearingInT24ErrConsumer.java`, `commandchain/authdienve/**` |
| Revert / điều chỉnh | `service/factory/revertTransaction/*`, `service/factory/authTrxRevert/*`, `commandchain/authrevert/**` |
| Monitoring | `service/MonitoringService.java`, `service/factory/monitoring/*` |
| Recovery GD kẹt | `service/AuthTrxHoldingRecoveryScheduler.java` |
| Recheck | `service/recheck/*`, `utils/RecheckUtils.java` |
| Kafka consumer | `consumer/*` |
