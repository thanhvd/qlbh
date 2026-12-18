# Proposal: Mã đơn PTN-YYMMDD-NNNN

## Why

Doc yêu cầu (§3, §4, §6 "Mã đơn") đòi mỗi đơn có mã `PTN-YYMMDD-NNNN` tự cấp, cố định, để in lên bill, ghi vào nội dung chuyển khoản và tra sao kê. Hiện `Order` chỉ có `id` tự tăng, không hiển thị, không tìm được, và lần nhập dữ liệu cũ bỏ qua cột R "Mã đơn" của SỔ ĐƠN (docs/requirements-vs-code.md, khoảng trống #1). Bill giao hàng và QR thanh toán đều cần mã này trước.

## What Changes

- Thêm trường mã đơn duy nhất, tự cấp khi tạo đơn (form, nhân bản): `PTN-` + ngày giao dạng `YYMMDD` + số thứ tự 4 chữ số, đếm lại từ 0001 cho mỗi ngày giao theo thứ tự tạo đơn.
- Mã cố định: sửa món, đổi ca, đổi ngày giao, huỷ đơn, xoá đơn khác đều không đổi mã; đơn huỷ giữ mã; mã đã cấp không bao giờ cấp lại.
- API trả `code` cho mọi đơn; web hiện mã ở Sổ đơn (thẻ đơn và form sửa), Soạn hàng, Xếp ship, Thu nợ.
- Ô tìm ở Sổ đơn và Thu nợ nhận cả mã đơn (đủ mã hoặc một phần).
- Nhập dữ liệu cũ: đọc cột R "Mã đơn" của SỔ ĐƠN và giữ nguyên mã đó cho đơn; bộ đếm của ngày đi tiếp sau số lớn nhất đã nhập.
- Migration cấp mã cho các đơn đang có trong DB.

## Capabilities

### New Capabilities

_(không có)_

### Modified Capabilities

- `orders`: thêm yêu cầu cấp mã đơn, mã cố định/không dùng lại, hiện mã và tìm theo mã ở Sổ đơn.
- `debts`: thêm yêu cầu hiện và tìm mã đơn ở Thu nợ (ADDED, không sửa requirement "Danh sách nợ" để tránh đụng change `improve-order-and-debt-screens`).
- `import`: lấy mã đơn từ cột "Mã đơn" (cột R) của SỔ ĐƠN.

## Impact

- DB: `apps/api/prisma/schema.prisma` (trường `Order.code` unique, bảng bộ đếm theo ngày) + migration có backfill.
- API: `apps/api/src/orders/orders.service.ts` (tạo, nhân bản, `toView`), `apps/api/src/import/parse.ts`, `apps/api/src/import/import.controller.ts`, `apps/api/src/dispatch/dispatch.controller.ts` và `apps/api/src/prep/prep.controller.ts` nếu trả đơn riêng.
- Shared: `packages/shared/src/api.ts` (`OrderView.code`), hàm tạo/kiểm tra mã trong `packages/shared/src`.
- Web: `apps/web/src/pages/Orders.tsx`, `OrderForm.tsx`, `Prep.tsx`, `Dispatch.tsx`, `Debts.tsx`.
- Change phụ thuộc vào change này: `add-delivery-bill`, `add-vietqr-payment`.
- Liên quan #1 (nhập lại ghi đè dữ liệu app): change này chỉ thêm việc ghi mã từ sheet, không đổi cách upsert.
