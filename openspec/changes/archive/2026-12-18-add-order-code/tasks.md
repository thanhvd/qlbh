# Tasks

## 1. Hàm mã đơn dùng chung

- [x] 1.1 Tạo `packages/shared/src/order-code.ts` với `formatOrderCode(date, n)` và `parseOrderCode(code)`, export ở `packages/shared/src/index.ts`; kiểm chứng: test vitest `order-code.test.ts` ("2026-12-11", 3 → `PTN-261211-0003`; parse trả null cho `PTN-2612-2`) qua `pnpm --filter @qlbh/shared test`
- [x] 1.2 Thêm `code: string` vào `OrderView` trong `packages/shared/src/api.ts`; kiểm chứng: `pnpm build` qua sau khi xong task 2.2 (mọi chỗ dựng `OrderView` đều có `code`)

## 2. DB và cấp mã khi tạo đơn

- [x] 2.1 Thêm `Order.code String @unique` và model `OrderCodeCounter` vào `apps/api/prisma/schema.prisma`; viết migration có bước backfill theo ngày giao, thứ tự `id` (design §Migration Plan); kiểm chứng: chạy migration trên bản sao DB, mọi đơn có mã, không trùng, `OrderCodeCounter.last` = số đơn mỗi ngày
- [x] 2.2 Trong `orders.service.ts` `create` và `duplicate`: lấy số tiếp theo bằng upsert tăng bộ đếm trong cùng transaction, ghi `code`; bỏ qua `code` client gửi; `toView` trả `code`; kiểm chứng: test jest mới `apps/api/src/orders/order-code.spec.ts` (tạo 3 đơn cùng ngày → 0001..0003; xoá mềm 0002 rồi tạo → 0004; huỷ giữ mã; sửa ca/ngày giữ mã; nhân bản cấp mã theo ngày mới)
- [x] 2.3 Kiểm chứng đồng thời: test tạo 2 đơn song song (`Promise.all`) cùng ngày → 2 mã khác nhau, không lỗi

## 3. Hiện mã và tìm theo mã trên web

- [x] 3.1 `apps/web/src/pages/Orders.tsx`: hiện `code` trên `OrderCard`; thêm `o.code` vào chuỗi tìm; đổi placeholder thành "Tìm tên/phòng/mã"; kiểm chứng: gõ `0003` chỉ còn đơn có mã đuôi 0003
- [x] 3.2 `apps/web/src/pages/OrderForm.tsx`: tiêu đề form sửa hiện mã đơn thay `#id`; kiểm chứng bằng mắt khi mở sửa một đơn
- [x] 3.3 `apps/web/src/pages/Prep.tsx` (danh sách giao) và `apps/web/src/pages/Dispatch.tsx` (thẻ điểm giao): hiện mã đơn; kiểm chứng bằng mắt trên ngày có đơn
- [x] 3.4 `apps/web/src/pages/Debts.tsx`: hiện mã đơn ở mỗi dòng, thêm `o.code` vào chuỗi tìm; kiểm chứng: gõ đủ mã một đơn nợ chỉ còn đơn đó

## 4. Nhập dữ liệu giữ mã cột R

- [x] 4.1 `apps/api/src/import/parse.ts`: thêm cột `code` (`'Mã đơn'`, vị trí 17) vào `ORDER_COLS`/`ORDER_POS`; khi gom đơn lấy mã dòng đầu, cảnh báo dòng ghi mã khác và mã sai dạng; kiểm chứng: test trong `parse.spec.ts` (mã hợp lệ được giữ; `PTN-2612-2` sinh cảnh báo; 2 dòng khác mã sinh cảnh báo)
- [x] 4.2 `apps/api/src/import/import.controller.ts`: ghi `code` khi upsert (cấp mới nếu trống/sai dạng/trùng đơn khác, kèm cảnh báo trùng), cuối transaction nâng `OrderCodeCounter.last` theo NNNN lớn nhất mỗi ngày; kiểm chứng: test nhập rồi tạo đơn mới cùng ngày nhận số kế tiếp; nhập lại lần hai không đổi mã
- [x] 4.3 `parse-real-sheet.spec.ts`: nếu file mẫu có cột R, thêm kiểm tra vài mã đọc đúng; kiểm chứng `pnpm --filter @qlbh/api test`

## 5. Kiểm tra tích hợp

- [x] 5.1 Chạy `openspec validate add-order-code --strict`, `pnpm test` và mở thử Sổ đơn, Soạn hàng, Xếp ship, Thu nợ trên dữ liệu seed; mọi nơi hiện mã, tìm theo mã chạy ở Sổ đơn và Thu nợ
