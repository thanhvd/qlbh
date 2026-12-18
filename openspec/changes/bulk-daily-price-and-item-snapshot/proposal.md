# Proposal

## Why

Giá bán và giá vốn của món đổi gần như hằng ngày theo giá nguyên liệu. Bảng giá theo ngày áp dụng (`Price.effectiveFrom`) đã thay được cách đặt tên "món kèm ngày" của Google Sheet, nhưng phải thêm giá từng món một nên đổi giá 10 món mỗi sáng vừa chậm vừa dễ sai. Ngoài ra dòng đơn đã chốt giá/lãi nhưng tên món và đơn vị vẫn đọc trực tiếp từ món: đổi tên làm đổi bill/sổ đơn cũ, đổi đơn vị (kg → lạng) làm sai nghĩa số lượng đã lưu.

## What Changes

- Thêm màn hình "Nhập giá theo ngày" (chỉ admin): chọn ngày áp dụng và mức giá (Lẻ/Sỉ), thấy toàn bộ món kèm giá vốn/giá bán đang hiệu lực, nhập giá vốn mới (và giá bán nếu đổi), app tự tính lãi và % lãi, lưu nhiều món một lần trong một transaction.
- Thêm API lưu giá hàng loạt và API đếm số dòng đơn bị ảnh hưởng cho cả lô; hỏi "Cập nhật lại N dòng đơn?" một lần cho cả lô khi ngày áp dụng trước hôm nay.
- Lưu giá theo ngày cho món đã có mức giá cùng loại, cùng ngày thì thay mức giá đó (xoá mềm mức cũ, tạo mức mới) thay vì báo trùng.
- Mỗi dòng đơn lưu thêm tên món và đơn vị tại thời điểm lưu dòng; sổ đơn, chi tiết đơn, bill và file xuất sổ đơn hiển thị theo bản lưu này. Dữ liệu cũ được điền từ món hiện tại.
- Sửa đơn: món đã có trong đơn giữ tên/đơn vị đã lưu (kể cả khi đổi ngày giao hoặc đổi khách khác mức giá); món mới thêm lấy tên/đơn vị hiện tại.

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `catalog`: thêm yêu cầu nhập giá hàng loạt theo ngày (giá vốn → lãi), thay mức giá cùng ngày, và đếm/cập nhật lại dòng đơn cho cả lô; ghi rõ đổi tên/đơn vị món không đổi dòng đơn đã lưu.
- `orders`: dòng đơn chốt tên món và đơn vị khi lưu; sửa đơn giữ tên/đơn vị của món đã có trong đơn.

## Impact

- DB: migration thêm `OrderItem.productName`, `OrderItem.unit` (NOT NULL, điền từ `Product`).
- API: `apps/api/src/catalog/*` (endpoint lưu giá hàng loạt + đếm ảnh hưởng), `apps/api/src/orders/orders.service.ts` (ghi/đọc bản lưu tên/đơn vị), `apps/api/src/bill/bill.controller.ts`, `apps/api/src/reports/reports.controller.ts` (xuất sổ đơn).
- Shared: kiểu dữ liệu trong `packages/shared/src/api.ts` nếu cần.
- Web: `apps/web/src/pages/Products.tsx` (nút + hộp thoại toàn màn hình "Nhập giá theo ngày").
- Không đổi: soạn hàng và báo cáo theo món (vẫn gom theo món, dùng tên hiện tại), khách hàng, mã QR/tài khoản ngân hàng.
