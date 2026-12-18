# Tasks

## 1. So sánh kỳ trước cho mọi thẻ chỉ số

- [ ] 1.1 Thêm hàm thuần `compareToPrev(cur, prev, mode)` vào `packages/shared/src/money.ts` (export qua `index.ts`): trả "" khi `prev` = 0; mode `pct` → "▲/▼ X% so với kỳ trước" (X số nguyên); mode `points` → "▲/▼ X điểm % so với kỳ trước" (X một chữ số thập phân, dấu phẩy thập phân); thêm test vào `packages/shared/src/core.test.ts` theo các scenario "So sánh số ngày bán và tiền chưa thu", "So sánh % lãi bằng điểm phần trăm", "Kỳ trước không có đơn"; `pnpm --filter @qlbh/shared test` qua.
- [ ] 1.2 Trong `apps/web/src/pages/Reports.tsx`: bỏ `delta()` cục bộ, dùng `compareToPrev`; tách thẻ "% lãi" (cùng điều kiện `showProfit` với thẻ Lãi), thêm so sánh cho "Số ngày bán" và "Chưa thu (trong kỳ)"; kiểm chứng tay: mở Báo cáo với "Tháng này" thấy 7 thẻ đều có dòng ▲/▼ khi tháng trước có đơn, và không còn "%" trong dòng phụ của thẻ Lãi.
- [ ] 1.3 `pnpm --filter @qlbh/web build` qua (kiểm kiểu).

## 2. Xuất Excel danh mục

- [ ] 2.1 Thêm `dataWorkbook()` vào `ReportsService` và route `@Roles('admin') @Get('export/data.xlsx')` trong `apps/api/src/reports/reports.controller.ts` (dùng `sendXlsx`, tên `du-lieu_${todayVN()}.xlsx`), 3 sheet đúng cột trong spec, tiêu đề đậm và cố định; kiểm chứng: `curl` với cookie admin tải được file, mở bằng Excel/LibreOffice thấy đủ 3 sheet và dòng "Cánh gà nướng" đúng scenario; `curl` với cookie `entry` trả 403.
- [ ] 2.2 Thêm nút "Danh mục Excel" (icon Download, `href="/api/reports/export/data.xlsx"`) cạnh "Sổ đơn Excel" ở `Reports.tsx`; kiểm chứng bấm nút tải đúng tên file.

## 3. Kiểm tra tích hợp

- [ ] 3.1 `pnpm -r test` và `pnpm -r build` qua; `openspec validate improve-reports-and-export --strict` qua.
