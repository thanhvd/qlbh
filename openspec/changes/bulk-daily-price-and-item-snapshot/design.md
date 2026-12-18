# Design

## Context

- `Price` lưu `price` và `profit` theo `(productId, tier, effectiveFrom)`; giá vốn không lưu (`cost = price − profit`). `CatalogService.normalizePrice` đã nhận `cost` và tính `profit`; `addPrice` + `affectedItems` + `repriceItems` đã làm phần "cập nhật lại đơn" cho một mức giá.
- `OrderItem` đã chốt `unitPrice/unitProfit/amount/profit`, nhưng `name/unit` đọc qua `include: { product: true }` ở `orders.service.ts` (view), `bill.controller.ts`, `reports.controller.ts` (xuất sổ đơn), `prep.controller.ts`, báo cáo theo món.
- Ghép món đổi `OrderItem.productId` sang món giữ lại.

## Goals / Non-Goals

**Goals:**
- Lưu giá nhiều món trong một request/transaction, dùng lại logic kiểm tra và reprice hiện có.
- Dòng đơn tự mang tên/đơn vị để không phụ thuộc thay đổi của món.

**Non-Goals:**
- Lưu cột giá vốn riêng.
- Sửa đơn giá trực tiếp trên dòng đơn.
- Chốt tên/SĐT khách, tài khoản ngân hàng/QR.
- Đổi soạn hàng và báo cáo theo món (vẫn gom theo `productId`, hiện tên hiện tại của món).

## Decisions

### 1. Snapshot chỉ `productName` + `unit` trên `OrderItem`, giữ `productId`
`productId` vẫn cần cho soạn hàng, báo cáo theo món, reprice và ghép món. Thêm hai cột `String` NOT NULL.
- Thay vì: bảng `ProductVersion` có phiên bản → nặng, không ai cần tra "món trông thế nào ngày X" ngoài tên/đơn vị.
- Thay vì: JSON snapshot cả món → không truy vấn được, thừa trường.

### 2. Sửa đơn: giữ snapshot theo `productId` đã có trong đơn, độc lập với việc giữ giá
`buildItems` nhận thêm map `productId → { productName, unit }` lấy từ `before.items`, luôn dùng (kể cả khi đổi ngày/khách khiến giá bị lấy lại). Lý do: đơn vị đổi kg → lạng mà dòng cũ lấy đơn vị mới thì số lượng sai nghĩa; tên là mô tả lịch sử, không gắn với mức giá.

### 3. Đọc: dùng cột snapshot ở view đơn, bill, xuất sổ đơn; soạn hàng và báo cáo theo món giữ đọc từ `Product`
Soạn hàng/báo cáo gom nhiều dòng theo `productId` nên cần một tên duy nhất → tên hiện tại của món. Đổi đơn vị món giữa chừng có thể làm cộng lẫn đơn vị trong soạn hàng; chấp nhận (xem Risks).

### 4. API lô giá
- `POST /products/prices/bulk` body `{ tier, effectiveFrom, repriceOrders?, items: [{ productId, price, cost? , profit? }] }` (admin).
- `POST /products/prices/bulk/impact` cùng body (bỏ `repriceOrders`) → `{ lines }`.
- Trong một `$transaction`: với từng dòng → `normalizePrice` (lỗi bọc thêm tên món) → kiểm tra món sống → nếu có mức giá sống cùng `(productId, tier, effectiveFrom)` thì xoá mềm + audit `price/delete` → tạo mức mới + audit `price/create` → nếu `repriceOrders` thì `affectedItems` + `repriceItems`.
- Tách thân `addPrice` thành hàm nhận `tx` để dùng chung; `affectedItems` đổi sang nhận `tx` (đọc trong transaction sau khi xoá mềm mức cũ, để "mức kế tiếp" tính đúng).
- Impact = tổng `affectedItems` của từng dòng. Mức cùng ngày sắp bị thay không làm lệch số đếm vì "mức kế tiếp" chỉ xét `effectiveFrom > from`.
- Thay vì: gọi `POST /products/:id/prices` N lần từ web → không atomic, hỏi xác nhận N lần.
- Thay vì: thêm `upsert` vào endpoint đơn lẻ → đổi hành vi spec hiện có ("báo trùng").

### 5. UI: hộp thoại toàn màn hình trong trang Món, không thêm mục menu
Nút "Nhập giá theo ngày" (admin) trên `Products.tsx`. Bảng lấy từ `GET /products?date=` (đã có `price`, `profit`, `wholesalePrice`, `wholesaleProfit`). Ô số dùng cùng input tiền của form giá hiện có; `% lãi` dùng cùng hàm cảnh báo với form giá đơn lẻ. Lưu: gọi impact nếu ngày < hôm nay → nếu `lines > 0` mở `askReprice` hiện có → gọi bulk.

## Risks / Trade-offs

- [Đổi đơn vị món làm soạn hàng cộng lẫn kg với lạng] → Soạn hàng thường là hôm nay/tương lai; đổi đơn vị là hiếm. Ghi `ponytail:` comment ở `prep.controller.ts`; tách theo `(productId, unit)` khi gặp thật.
- [Bill in lại của dòng đã ghép hiện tên cũ "món kèm ngày"] → Đúng ý (bill là chứng từ lịch sử). Báo cáo theo món vẫn gom đúng.
- [Backfill điền tên hiện tại cho dòng đã ghép trước đây] → Không khôi phục được tên gốc (đã mất khi ghép); chấp nhận.
- [Lô lớn chạy reprice từng dòng] → Vài chục món × vài chục dòng, trong giới hạn timeout transaction mặc định; tăng `timeout` của `$transaction` nếu cần.

## Migration Plan

1. Migration: `ADD COLUMN "productName" TEXT, "unit" TEXT` → `UPDATE ... FROM "Product"` → `SET NOT NULL`.
2. Deploy API + web cùng lúc (web chỉ đọc field mới qua view đã có `productName`/`unit`, tên field giữ nguyên).
3. Rollback: revert code; cột thừa không ảnh hưởng code cũ, có thể giữ.
