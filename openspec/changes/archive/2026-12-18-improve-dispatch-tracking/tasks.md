# Tasks

## 1. Lưu nhãn tự động

- [x] 1.1 Thêm `autoLabel String?` vào `DispatchStop` và model `DispatchSnapshot` (`id`, `date @db.Date`, `version`, `kind`, `at @default(now())`, `userId Int?`, `stops Json`, `@@index([date])`) trong `apps/api/prisma/schema.prisma`; tạo migration; kiểm chứng `prisma migrate deploy` + `migrate diff` không lệch.
- [x] 1.2 Trong `run()` (`apps/api/src/dispatch/dispatch.controller.ts`) gán `autoLabel` cùng quy tắc với `autoShipperId` (đơn sửa tay hoặc đã có khi kéo-thả giữ `old.autoLabel`, còn lại lấy `s.label`); trả `autoLabel` trong `get()` và thêm trường vào `DispatchStopView` ở `packages/shared/src/api.ts`; kiểm chứng scenario "Nhãn tự động được giữ sau kéo-thả" bằng gọi `POST /dispatch/:date/move` với `seq: 1` trên DB dev.

## 2. Lịch sử phiên bản

- [x] 2.1 Trong transaction của `run()`, sau `createMany` ghi `DispatchSnapshot` (`kind` = `manual` nếu có `opts.pins`, ngược lại `auto`; `version` = phiên bản mới; `stops` = `{orderId, shipperId, label, autoShipperId, autoLabel, manual}`); trong `finalize()` ghi bản chụp `final` từ stops hiện tại (chỉ khi có phương án); kiểm chứng scenario "Xếp, sửa tay rồi chốt" và "Xếp lại không xoá lịch sử" trên DB dev.
- [x] 2.2 Thêm `@Roles('admin') @Get(':date/history')` trả bản chụp mới nhất trước (kiểu `DispatchSnapshotView` trong `packages/shared/src/api.ts`); kiểm chứng `curl` với cookie admin trả danh sách (200, API chạy thật); quyền chỉ admin kiểm bằng metadata `@Roles` trong `dispatch.spec.ts` (guard chung đã trả 403 cho vai trò khác).

## 3. Thống kê tỉ lệ trùng

- [x] 3.1 Viết hàm thuần `matchStats(snapshots)` trong `packages/shared/src/dispatch.ts` (lấy bản `final` mới nhất mỗi ngày, đếm điểm giao có `autoShipperId`, trùng người ship, trùng nhãn, kèm tổng) và test trong `packages/shared/src/dispatch.test.ts` theo scenario "Đổi thứ tự hai đơn rồi chốt" và "Ngày chưa chốt"; `pnpm --filter @qlbh/shared test` qua.
- [x] 3.2 Thêm `@Roles('admin') @Get('match-stats')` (khai báo TRƯỚC route `:date`) đọc `DispatchSnapshot` kind `final` trong `from`–`to` và gọi `matchStats`; kiểm chứng `curl /api/dispatch/match-stats?from=...&to=...` trả số liệu, và `GET /api/dispatch/2026-11-20` vẫn trả phương án (không bị route mới bắt).

## 4. Kiểm thử chấp nhận trên mọi ngày có dữ liệu

- [x] 4.1 Định nghĩa định dạng JSON mẫu (người ship + khung giờ, tham số, tòa, điểm giao theo thứ tự SỔ ĐƠN với khách đã đổi thành mã, kết quả công thức nhãn/phút/lũy kế) và viết `packages/shared/src/dispatch-real-days.test.ts` đọc mọi file `packages/shared/src/fixtures/xep-ship/*.json`; file `2026-11-20.json` sinh từ dữ liệu thật của sheet (cấu hình 2 người ship hiện tại), `dispatch-20-11.test.ts` giữ nguyên ca 3 người.
- [x] 4.2 Viết script `packages/shared/scripts/xep-ship-raw-to-json.ts` chuyển JSON đọc qua Google Sheets API (tham số XẾP SHIP A3:C13, bảng tòa F3:H8, vùng kết quả từ dòng 15, SỔ ĐƠN của ngày) sang JSON mẫu: tên khách đổi thành mã K1, K2… theo ngày, bỏ món/tiền/mã đơn; tự bỏ ngày công thức không ra nhãn. Kiểm chứng: grep tên khách thật trong `fixtures/` không ra kết quả.
- [x] 4.3 Lấy dữ liệu: trên **bản sao** của sheet (sheet gốc không đổi), lần lượt đặt ngày 21/10 → 11/12/2026 và đọc XẾP SHIP + SỔ ĐƠN qua Google Sheets API (42 ngày); chuyển bằng script 4.2 vào `fixtures/xep-ship/` (41 ngày); 04/12 ghi lý do trong `fixtures/xep-ship/README.md`.
- [x] 4.4 Chạy `pnpm --filter @qlbh/shared test`: 38/41 ngày khớp ngay; 25/10, 18/11, 10/12 lệch thứ tự trong lượt do sheet so phòng theo số nguyên đầu tiên trong chuỗi ("28A06" → 28, "KidsViet" → 0), bằng nhau giữ thứ tự SỔ ĐƠN. Theo doc ("giống hệt công thức"), đổi so sánh phòng trong `dispatch.ts` theo quy tắc sheet và API đưa đơn vào theo thứ tự tạo (id) → 41/41 ngày khớp, không cần `it.skip`.

## 5. Lỗi xếp ship gộp vào change

- [x] 5.1 #17: `finalize`/`unpin`/`move` khi chưa có phương án trả 400 "Chưa xếp ship ngày này".
- [x] 5.2 #18: thêm `DispatchPlan.overrides`; mọi lần xếp dùng cấu hình chung hiện tại + ghi đè của ngày; hộp thoại "Xếp lại" chỉ gửi giá trị khác cấu hình chung.
- [x] 5.3 #19: `/mine` trả `status: null` cho người không phải admin khi phương án còn nháp.
- [x] 5.4 #20: "Xếp lại"/kéo-thả bỏ ghim đơn ghim cho người nghỉ hoặc không nhận ca của đơn; `move` sang người đó trả 400.
- [x] 5.5 #21: `move` cùng người, cùng vị trí (sau khi kẹp vào cuối) không làm gì, không tăng phiên bản; web vô hiệu "Giao muộn hơn ↓" ở vị trí cuối.
- [x] 5.6 Test DB `apps/api/src/dispatch/dispatch.spec.ts` (bỏ qua khi không có `DATABASE_URL`) cho 1.2, 2.1, 2.2 (quyền qua metadata `@Roles`), 3.2 và #17–#21; sửa spec `reports` "Báo cáo theo người ship" cho khớp code (tính từ điểm giao hiện tại, không từ tóm tắt).

## 6. Kiểm tra tích hợp

- [x] 6.1 `pnpm build` và `pnpm test` qua; `openspec validate improve-dispatch-tracking --strict` qua.
