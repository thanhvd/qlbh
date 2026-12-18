# Design

## Context

- `DispatchService.run()` (`apps/api/src/dispatch/dispatch.controller.ts`) upsert một `DispatchPlan` mỗi ngày, tăng `version`, `deleteMany` + `createMany` toàn bộ `DispatchStop` trong một transaction. `move()` gọi `run()` với `pins`; `finalize()` chỉ đổi `status`; `unpin()` sửa stop tại chỗ, không tăng phiên bản.
- `autoShipperId` đã có quy tắc "giữ của lần trước" cho đơn sửa tay/đơn đã có khi kéo-thả; nhãn kết quả thuật toán nằm trong `s.label` của `dispatch()` (`packages/shared/src/dispatch.ts`).
- Kiểm thử dữ liệu thật hiện có: `packages/shared/src/dispatch-20-11.test.ts` (dữ liệu và kết quả mong đợi viết trong file).

## Goals / Non-Goals

**Goals:**
- Lưu đủ để đo tỉ lệ trùng (người ship và nhãn) giữa kết quả tự động và kết quả lúc chốt, theo từng ngày, không mất khi xếp lại.
- Kiểm thử thuật toán trên mọi ngày có dữ liệu thật bằng dữ liệu mẫu dạng file, thêm ngày không phải sửa code test.

**Non-Goals:**
- Không làm màn hình lịch sử/thống kê trên web (doc chỉ đòi ghi lại để đo; API đủ để admin/lập trình viên xem). Thêm màn hình khi chủ shop thực sự dùng số liệu này để chỉnh tham số.
- Không đổi thuật toán. Nếu bộ kiểm thử nhiều ngày lộ ra lệch, mỗi lệch là issue riêng.
- Không thay thế audit (#23).

## Decisions

1. **`DispatchStop.autoLabel String?`** cạnh `autoShipperId`, cùng quy tắc giữ của lần trước. Thay thế: lưu `autoTrip`/`autoSeq` riêng — nhãn đã gồm người + lượt.đơn và là thứ doc dùng để so ("Thành (1.2)"), một cột là đủ.
2. **Bảng `DispatchSnapshot`** (`id`, `date @db.Date`, `version`, `kind` = `auto|manual|final`, `at`, `userId`, `stops Json`), chỉ mục theo `date`. Ghi trong cùng transaction với `run()` (kind `manual` khi có `pins`, ngược lại `auto`) và trong `finalize()` (kind `final`, đọc stops hiện tại). Thay thế đã xét: (a) không xoá stop cũ mà đánh dấu theo phiên bản — đổi mọi truy vấn đọc tuyến, rủi ro cao; (b) chỉ lưu bản chụp lúc chốt — không đủ "lịch sử phiên bản" mà bảng so sánh ghi thiếu; (c) dựa vào `AuditLog` — `run` chưa audit (#23) và audit không chứa kết quả.
   `// ponytail: stops lưu JSON nguyên khối, mỗi phiên bản ~40 dòng; chuyển sang bảng chuẩn hoá nếu cần truy vấn SQL theo đơn.`
3. **Thống kê tính trong bộ nhớ** từ bản chụp `final` mới nhất mỗi ngày (giống cách báo cáo đang tính). Route `match-stats` khai báo trước `:date` trong controller để không bị `GET /dispatch/:date` bắt.
4. **Dữ liệu kiểm thử nhiều ngày** là file JSON mỗi ngày trong `packages/shared/src/fixtures/xep-ship/<YYYY-MM-DD>.json` gồm: người ship có mặt và giờ nhận ca, tham số B7:B13, tòa (phút, xa/gần), danh sách điểm giao theo thứ tự xuất hiện trong SỔ ĐƠN (ca, tòa, phòng, mã khách) và kết quả công thức (nhãn, phút, lũy kế). Một test `dispatch-real-days.test.ts` đọc mọi file và so. Thay thế: viết tay từng ngày như `dispatch-20-11.test.ts` — ~40 ngày quá dài và dễ gõ sai.
5. **Cách lấy kết quả công thức**: XẾP SHIP chỉ tính cho ngày đặt ở SOẠN HÀNG và không lưu kết quả cũ, nên dữ liệu được đọc từ **bản sao** của sheet (sheet gốc không đổi): đổi ngày lần lượt 21/10 → 11/12/2026, đọc qua Google Sheets API ra JSON thô (không đưa vào repo vì có tên khách). Script `packages/shared/scripts/xep-ship-raw-to-json.ts` chuyển JSON thô sang file mẫu, đổi tên khách thành mã, bỏ món/tiền/mã đơn. Thay thế bỏ: xuất CSV tay từng ngày (chậm, cần chủ shop).
6. **So phòng như sheet**: công thức sắp phòng theo số nguyên đầu tiên trong chuỗi ("28A06" và "28A09" cùng là 28, "KidsViet" là 0), bằng nhau giữ thứ tự SỔ ĐƠN; app trước đây so tự nhiên ("28A06" < "28A09") nên lệch 3/41 ngày. Doc đòi "giống hệt công thức" → `dispatch.ts` dùng quy tắc của sheet (sort ổn định giữ thứ tự đầu vào) và API đưa đơn theo `id` tăng dần (thứ tự tạo ≈ thứ tự SỔ ĐƠN). Các màn khác (Đơn, Soạn hàng, bill) vẫn so tự nhiên vì chỉ để hiển thị.
7. **Lỗi xếp ship gộp vào change** (cùng chạm `run()`/`move()`): #17 — `finalize`/`unpin` báo 400 khi chưa có phương án; #18 — cột `DispatchPlan.overrides Json?` lưu riêng ghi đè của ngày, `settings` = cấu hình chung hiện tại + overrides (phương án cũ có `overrides = null` → chỉ dùng cấu hình chung); web chỉ gửi giá trị khác cấu hình chung; #19 — `/mine` trả `status: null` cho người không phải admin khi còn nháp; #20 — đơn ghim cho người nghỉ/không nhận ca được **bỏ ghim** và chia lại (doc §8 "Nghỉ đột xuất … tắt người đó và xếp lại"), còn chuyển tay sang người đó bị từ chối 400 thay vì âm thầm bỏ ghim; #21 — `move` không đổi người và vị trí là no-op, web vô hiệu nút ở vị trí cuối.

## Risks / Trade-offs

- [Không có dữ liệu công thức cho một số ngày (sheet cũ đã đổi tham số/người ship)] → JSON mỗi ngày mang tham số và người ship của chính ngày đó; ngày không tái tạo được thì ghi lý do trong `fixtures/xep-ship/README.md` và bỏ qua.
- [Dữ liệu ngày 20/11 trong doc (16/16, My My) khác bộ đã chuẩn hoá (23/23)] → giữ quyết định đã chốt trong README; `dispatch-20-11.test.ts` giữ ca 3 người, file `2026-11-20.json` là dữ liệu sheet với cấu hình 2 người hiện tại.
- [Cấu hình sheet lúc đọc (Thành, Phượng, không giới hạn giờ) áp cho mọi ngày, có thể khác cấu hình thật của từng ngày trước đây] → test kiểm tra thuật toán khớp công thức với cùng đầu vào, đúng điều doc cần.
- [Bảng `DispatchSnapshot` lớn dần] → ~3–5 bản/ngày × vài KB; không cần dọn ở quy mô < 2.000 đơn/tháng.
- [Dữ liệu mẫu chứa tên khách thật trong repo] → thay tên khách bằng mã (K1, K2…) khi chuyển sang JSON mẫu; thuật toán không dùng tên khách.

## Migration Plan

Migration thêm cột nullable (`DispatchStop.autoLabel`, `DispatchPlan.overrides`) và bảng mới, không backfill (phương án cũ có `autoLabel = null`, chưa có bản chụp; thống kê chỉ tính từ ngày deploy). Rollback: bỏ cột và bảng, không ảnh hưởng dữ liệu khác.
