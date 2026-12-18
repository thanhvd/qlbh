# Tasks

## 1. Lưu nhãn tự động

- [ ] 1.1 Thêm `autoLabel String?` vào `DispatchStop` và model `DispatchSnapshot` (`id`, `date @db.Date`, `version`, `kind`, `at @default(now())`, `userId Int?`, `stops Json`, `@@index([date])`) trong `apps/api/prisma/schema.prisma`; tạo migration; kiểm chứng `prisma migrate dev` chạy sạch.
- [ ] 1.2 Trong `run()` (`apps/api/src/dispatch/dispatch.controller.ts`) gán `autoLabel` cùng quy tắc với `autoShipperId` (đơn sửa tay hoặc đã có khi kéo-thả giữ `old.autoLabel`, còn lại lấy `s.label`); trả `autoLabel` trong `get()` và thêm trường vào `DispatchStopView` ở `packages/shared/src/api.ts`; kiểm chứng scenario "Nhãn tự động được giữ sau kéo-thả" bằng gọi `POST /dispatch/:date/move` với `seq: 1` trên DB dev.

## 2. Lịch sử phiên bản

- [ ] 2.1 Trong transaction của `run()`, sau `createMany` ghi `DispatchSnapshot` (`kind` = `manual` nếu có `opts.pins`, ngược lại `auto`; `version` = phiên bản mới; `stops` = `{orderId, shipperId, label, autoShipperId, autoLabel, manual}`); trong `finalize()` ghi bản chụp `final` từ stops hiện tại (chỉ khi có phương án); kiểm chứng scenario "Xếp, sửa tay rồi chốt" và "Xếp lại không xoá lịch sử" trên DB dev.
- [ ] 2.2 Thêm `@Roles('admin') @Get(':date/history')` trả bản chụp mới nhất trước (kiểu `DispatchSnapshotView` trong `packages/shared/src/api.ts`); kiểm chứng `curl` với cookie admin trả danh sách, với cookie `entry` trả 403.

## 3. Thống kê tỉ lệ trùng

- [ ] 3.1 Viết hàm thuần `matchStats(snapshots)` trong `packages/shared/src/dispatch.ts` (lấy bản `final` mới nhất mỗi ngày, đếm điểm giao có `autoShipperId`, trùng người ship, trùng nhãn, kèm tổng) và test trong `packages/shared/src/dispatch.test.ts` theo scenario "Đổi thứ tự hai đơn rồi chốt" và "Ngày chưa chốt"; `pnpm --filter @qlbh/shared test` qua.
- [ ] 3.2 Thêm `@Roles('admin') @Get('match-stats')` (khai báo TRƯỚC route `:date`) đọc `DispatchSnapshot` kind `final` trong `from`–`to` và gọi `matchStats`; kiểm chứng `curl /api/dispatch/match-stats?from=...&to=...` trả số liệu, và `GET /api/dispatch/2026-11-20` vẫn trả phương án (không bị route mới bắt).

## 4. Kiểm thử chấp nhận trên mọi ngày có dữ liệu

- [ ] 4.1 Định nghĩa định dạng JSON mẫu (tòa, người ship có mặt + giờ nhận ca, tham số, điểm giao với khách đã đổi thành mã, kết quả công thức nhãn/phút/lũy kế) và viết `packages/shared/src/dispatch-real-days.test.ts` đọc mọi file `packages/shared/src/fixtures/xep-ship/*.json`; tạo file `2026-11-20.json` từ dữ liệu của `dispatch-20-11.test.ts`; kiểm chứng test qua với đúng 1 ngày.
- [ ] 4.2 Viết script `packages/shared/scripts/xep-ship-csv-to-json.ts` chuyển CSV xuất từ sheet (SỔ ĐƠN của ngày + vùng kết quả XẾP SHIP) sang JSON mẫu, đổi tên khách thành mã; kiểm chứng chạy với CSV ngày 20/11 ra file giống hệt `2026-11-20.json`.
- [ ] 4.3 **Cần chủ shop**: trên Google Sheet, chọn lần lượt từng ngày từ 21/10/2026 trong XẾP SHIP và xuất vùng kết quả cùng SỔ ĐƠN của ngày ra CSV (hoặc cấp quyền đọc sheet để chạy qua Google Sheets API); chuyển bằng script 4.2 vào `fixtures/xep-ship/`; ngày không tái tạo được ghi lý do trong `fixtures/xep-ship/README.md`.
- [ ] 4.4 Chạy `pnpm --filter @qlbh/shared test`; với mỗi ngày lệch, mở issue GitHub riêng (ngày, điểm giao, nhãn mong đợi/thực tế) thay vì sửa thuật toán trong change này; kiểm chứng: test xanh cho mọi ngày khớp, các ngày lệch được `it.skip` kèm số issue.

## 5. Kiểm tra tích hợp

- [ ] 5.1 `pnpm -r test` và `pnpm -r build` qua; `openspec validate improve-dispatch-tracking --strict` qua.
