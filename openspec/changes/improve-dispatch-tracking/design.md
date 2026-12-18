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
4. **Dữ liệu kiểm thử nhiều ngày** là file JSON mỗi ngày trong `packages/shared/src/fixtures/xep-ship/<YYYY-MM-DD>.json` gồm: tòa (phút, xa/gần), người ship có mặt và giờ nhận ca của ngày đó, tham số B7:B13, danh sách điểm giao (ca, tòa, phòng, khách) và kết quả công thức (nhãn, phút, lũy kế). Một test `dispatch-real-days.test.ts` đọc mọi file và so. Thay thế: viết tay từng ngày như `dispatch-20-11.test.ts` — ~40 ngày quá dài và dễ gõ sai.
5. **Cách lấy kết quả công thức**: sheet XẾP SHIP tính cho một ngày được chọn, nên cần chủ shop (hoặc script Google Sheets API chạy bằng tài khoản của chủ shop) lần lượt chọn từng ngày và xuất vùng kết quả ra CSV; một script nhỏ `packages/shared/scripts/xep-ship-csv-to-json.ts` chuyển CSV sang JSON mẫu. Bước này cần quyền truy cập sheet thật, không tự động hoá được trong repo.

## Risks / Trade-offs

- [Không có dữ liệu công thức cho một số ngày (sheet cũ đã đổi tham số/người ship)] → JSON mỗi ngày mang tham số và người ship của chính ngày đó; ngày không tái tạo được thì ghi lý do trong `fixtures/xep-ship/README.md` và bỏ qua.
- [Dữ liệu ngày 20/11 trong doc (16/16, My My) khác bộ đã chuẩn hoá (23/23)] → giữ quyết định đã chốt trong README; file JSON ngày 20/11 sinh từ cùng dữ liệu `dispatch-20-11.test.ts`.
- [Bảng `DispatchSnapshot` lớn dần] → ~3–5 bản/ngày × vài KB; không cần dọn ở quy mô < 2.000 đơn/tháng.
- [Dữ liệu mẫu chứa tên khách thật trong repo] → thay tên khách bằng mã (K1, K2…) khi chuyển CSV sang JSON; thuật toán không dùng tên khách.

## Migration Plan

Migration thêm cột nullable và bảng mới, không backfill (phương án cũ có `autoLabel = null`, chưa có bản chụp; thống kê chỉ tính từ ngày deploy). Rollback: bỏ cột và bảng, không ảnh hưởng dữ liệu khác.
