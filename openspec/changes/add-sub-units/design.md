# Design

## Context

`OrderItem.qty` là `Decimal(10,3)` theo đơn vị chính của món; `Product` có `unit` và `allowDecimal`. Form đơn (OrderForm.tsx) giữ `qty` theo đơn vị chính, nút +/− bước 0,5 với món bán lẻ.

## Goals / Non-Goals

**Goals:** khai báo một đơn vị phụ cho món; nhập theo đơn vị phụ trên form đơn; lưu theo đơn vị chính.

**Non-Goals:** nhiều đơn vị phụ; lưu đơn vị đã nhập trên dòng đơn; hiển thị theo đơn vị phụ ở Sổ đơn/Soạn hàng/Báo cáo/bill; nhận "lạng" trong ô dán tin Zalo.

## Decisions

1. **Hai cột trên `Product`** (`subUnit String?`, `subUnitFactor Decimal? @db.Decimal(10,3)`) thay vì bảng `product_units`. Doc chỉ nêu một đơn vị phụ; bảng riêng là hạ tầng cho nhu cầu chưa có.
2. **Quy đổi chỉ ở form, API đơn không đổi.** Form gửi `qty` theo đơn vị chính như hiện nay; server không biết người nhập đã gõ lạng. Thay thế đã cân nhắc: API nhận `{qty, unit}` — thêm nhánh kiểm tra ở server mà không có client nào khác cần.
3. **Làm tròn 3 chữ số** (`Math.round(n × factor × 1000) / 1000`) khớp độ chính xác của cột `qty`; một hàm thuần `toMainQty(n, factor)` trong `packages/shared/src/money.ts` để test.
4. **Trên form:** món có đơn vị phụ hiện công tắc nhỏ "kg | lạng" trong ô món; ở chế độ đơn vị phụ, +/− bước 1 đơn vị phụ và dưới ô hiện "3 lạng = 0,3 kg". Mở lại đơn luôn hiện theo đơn vị chính (dòng đơn không lưu đơn vị đã nhập).

## Risks / Trade-offs

- [Hệ số không chia hết, vd 1/3, bị làm tròn 0,333] → chấp nhận; doc chỉ có 0,1.
- [Người nhập mở lại đơn thấy 0,3 kg thay vì 3 lạng] → hiển thị quy đổi khi chuyển sang chế độ lạng; đủ cho nhu cầu doc.

## Migration Plan

Migration thêm hai cột nullable; dữ liệu cũ không đổi. Rollback = bỏ hai cột.
