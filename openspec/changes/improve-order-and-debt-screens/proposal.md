# Proposal

## Why

Doc yêu cầu (§5, §6) mô tả bốn chi tiết ở màn nhập đơn, Sổ đơn, Thu nợ và Đổi giá mà code hiện làm khác hoặc chưa làm (docs/requirements-vs-code.md, dòng 5 "Sửa giá về quá khứ", 6.1 "ca hay dùng", 6.2 "Vuốt", 6.4 "Mặc định chỉ đơn Còn nợ"). Các điểm này nhỏ, cùng nằm ở giao diện thao tác hằng ngày, nên gom vào một change.

## What Changes

- **Ca hay dùng theo tần suất**: khi chọn khách trên form đơn, ca được tự điền là ca khách đặt nhiều nhất (doc §6 "Chọn khách tự điền tòa, phòng, ca hay dùng"), thay cho ca của đơn đầu tiên có ca. `defaultSlot` trở thành giá trị tính từ đơn, không sửa tay. **BREAKING** (API): `POST/PATCH /api/customers` không còn nhận `defaultSlot`.
- **Vuốt thẻ đơn** trên Sổ đơn để đánh dấu Đã giao / Đã thu (doc §6 "Thao tác nhanh: vuốt để đánh dấu đã giao/đã thu"). Nút bấm hiện có giữ nguyên.
- **Bộ lọc màn Thu nợ**: mặc định chỉ đơn Còn nợ; hai bộ lọc riêng "Đã thu" và "Chưa giao" để xem thêm (doc §6 "Mặc định chỉ hiện đơn Còn nợ; có bộ lọc để xem thêm đơn Đã thu / Chưa giao"). Bộ lọc Đã thu gồm mọi đơn đã thu, kể cả thu khi giao mà chưa từng nhắc. **BREAKING** (API): `GET /api/debts?filter=all` thay bằng `?include=paid,notDelivered`.
- **Hỏi cập nhật lại đơn khi đổi giá về quá khứ**: hộp thoại "Cập nhật lại N dòng đơn từ ngày … theo giá mới?" có lựa chọn mặc định là không cập nhật (doc §5 "(mặc định: không)"), thay cho `window.confirm` có nút mặc định OK.

Ngoài phạm vi: lỗi bỏ sót khách Sỉ khi cập nhật lại giá Lẻ (liên quan #12) — giữ nguyên, sửa theo issue riêng.

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `customers`: "Đơn gần nhất và ca hay dùng" — ca hay dùng tính theo tần suất.
- `orders`: "Tạo đơn" bỏ việc ghi ca mặc định cho khách; thêm thao tác vuốt trên thẻ đơn.
- `debts`: "Danh sách nợ" — bộ lọc Đã thu / Chưa giao riêng.
- `catalog`: "Cập nhật lại giá các đơn đã tạo" — hộp thoại xác nhận mặc định không cập nhật.

## Impact

- API: `apps/api/src/customers/customers.controller.ts` (tính `defaultSlot`, bỏ khỏi DTO), `apps/api/src/orders/orders.service.ts` (bỏ ghi `defaultSlot` khi tạo đơn; bộ lọc `debts`), `apps/api/src/orders/orders.controller.ts` (tham số `include`).
- Prisma: bỏ cột `Customer.defaultSlot` (migration mới).
- Web: `apps/web/src/pages/OrderForm.tsx`, `Orders.tsx` (`OrderCard`), `Customers.tsx`, `Debts.tsx`, `Products.tsx`.
- Liên quan #12 (catalog, cập nhật lại giá) — không gộp.
