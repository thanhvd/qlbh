# Proposal

## Why

Doc yêu cầu §9 đòi "mỗi thẻ [chỉ số] so sánh với kỳ trước cùng độ dài", nhưng màn Báo cáo chỉ hiện ▲/▼ cho doanh thu, lãi, số đơn, giá trị đơn trung bình — thiếu % lãi, số ngày bán, tiền chưa thu (API đã tính đủ `prevKpi`). Doc §11 (Sao lưu) đòi "xuất toàn bộ dữ liệu ra Excel bất cứ lúc nào", nhưng hiện chỉ xuất được sổ đơn, báo cáo và công nợ; khách hàng, món và bảng giá không xuất được (xem `docs/requirements-vs-code.md` §9, §11).

## What Changes

- Màn Báo cáo hiện "% lãi" thành thẻ riêng và hiện so sánh ▲/▼ với kỳ trước cho cả 7 thẻ chỉ số của doc: doanh thu, lãi, % lãi, số đơn, giá trị đơn TB, số ngày bán, tiền chưa thu.
- Thêm file Excel danh mục `du-lieu_<ngày>.xlsx` gồm 3 sheet "Khách hàng", "Món", "Bảng giá" (admin), kèm nút tải trên màn Báo cáo. Cùng với "Sổ đơn Excel" (đã có, chọn được khoảng ngày bất kỳ) là xuất được toàn bộ dữ liệu.

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `reports`: so sánh kỳ trước cho mọi thẻ chỉ số; thêm xuất Excel danh mục (khách, món, bảng giá).

## Impact

- Web: `apps/web/src/pages/Reports.tsx` (thẻ chỉ số, nút tải mới).
- API: `apps/api/src/reports/reports.controller.ts` (endpoint `GET /reports/export/data.xlsx`).
- Shared: `packages/shared/src` thêm hàm định dạng so sánh kỳ trước (dùng chung, có test).
- Không thêm thư viện (dùng ExcelJS sẵn có), không đổi DB.
- Liên quan: #29 (số liệu báo cáo); nếu change `harden-login-and-audit` được áp dụng trước, file danh mục bỏ món/khách/mức giá đã xoá mềm.
