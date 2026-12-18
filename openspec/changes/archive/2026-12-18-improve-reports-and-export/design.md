# Design

## Context

- `GET /reports` đã trả `kpi` và `prevKpi` đủ 7 trường (`revenue`, `profit`, `profitPct`, `orders`, `avgOrder`, `days`, `unpaid`) — kiểu ở `packages/shared/src/api.ts`. Phần thiếu chỉ nằm ở `apps/web/src/pages/Reports.tsx`: hàm `delta()` cục bộ chỉ được gọi cho 4 thẻ, % lãi nằm trong dòng phụ của thẻ Lãi.
- Xuất Excel dùng ExcelJS và helper `sendXlsx` trong `apps/api/src/reports/reports.controller.ts`.
- Web chưa có bộ test; `packages/shared` có vitest.

## Goals / Non-Goals

**Goals:**
- Đủ so sánh kỳ trước cho 7 thẻ của doc, không đổi API báo cáo.
- Một file Excel danh mục, dùng lại `sendXlsx`, cột Bảng giá trùng sheet BẢNG GIÁ để nhập ngược lại được.

**Non-Goals:**
- Không gộp sổ đơn vào file danh mục (sổ đơn đã có file riêng, chọn khoảng ngày bất kỳ).
- Không xuất người ship, ca, tòa, tham số, lịch sử nhắc nợ, nhật ký — doc §11 không liệt kê; sao lưu đầy đủ là `pg_dump` hằng đêm.
- Không đổi màu ▲/▼ theo tốt/xấu (doc không đòi).

## Decisions

1. **Chuyển `delta()` sang `packages/shared`** (hàm thuần `compareToPrev(cur, prev, mode: 'pct' | 'points')`) để có vitest; web chỉ gọi. Thay thế: giữ trong `Reports.tsx` — không test được vì web không có test runner.
2. **% lãi so bằng điểm phần trăm** (42,9% so với 40,0% → "▲ 2,9 điểm %"). So % thay đổi của một tỉ lệ (▲ 7%) dễ hiểu nhầm. Doc không nói cách so → chọn cách ít gây hiểu nhầm.
3. **Thẻ "% lãi" riêng** thay vì dòng phụ trong thẻ Lãi, vì doc liệt kê % lãi là một thẻ chỉ số; chỉ hiện cho admin như thẻ Lãi (`showProfit`). Thẻ "Đã thu" có sẵn giữ nguyên, không có so sánh (không thuộc danh sách của doc).
4. **Endpoint `GET /reports/export/data.xlsx`** trong `ReportsController` với `@Roles('admin')`, tên file theo `todayVN()`. Giá vốn = giá bán − lãi; % Lãi = lãi/giá bán làm tròn 2 chữ số thập phân như BẢNG GIÁ; "Ngừng bán" lấy từ `Product.active`.

## Risks / Trade-offs

- [Kỳ trước của "tiền chưa thu" tính theo trạng thái thu hôm nay, không phải trạng thái lúc cuối kỳ trước] → chấp nhận; giống cách `kpi()` đang tính cho kỳ hiện tại.
- [Change `harden-login-and-audit` thêm `deletedAt`] → nếu đã áp dụng, truy vấn xuất danh mục thêm `deletedAt: null`; nếu chưa, không có gì để lọc.
