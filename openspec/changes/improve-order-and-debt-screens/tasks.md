# Tasks

## 1. Ca hay dùng theo tần suất (customers, orders)

- [ ] 1.1 Thêm hàm thuần `mostUsedSlot(rows: {slotMinutes, count, lastDate}[]): number | null` vào `packages/shared/src/` (xuất qua `index.ts`) và test vitest trong `packages/shared/src/core.test.ts` cho 4 scenario của spec customers (nhiều nhất, hoà lấy ngày gần nhất, không có ca → null); `pnpm --filter @qlbh/shared test` qua
- [ ] 1.2 `apps/api/src/customers/customers.controller.ts`: `list()` chạy `order.groupBy` (chưa xoá, chưa huỷ, có ca) và điền `defaultSlot` bằng `mostUsedSlot`; bỏ `defaultSlot` khỏi `CustomerDto`/`UpdateCustomerDto`; kiểm bằng `GET /api/customers` trên dữ liệu seed
- [ ] 1.3 `apps/api/src/orders/orders.service.ts`: xoá khối ghi `defaultSlot` trong `create`; migration Prisma bỏ cột `Customer.defaultSlot` (`apps/api/prisma/schema.prisma` + `prisma migrate dev --name drop-customer-default-slot`); `pnpm --filter @qlbh/api build` qua
- [ ] 1.4 `apps/web/src/pages/Customers.tsx`: ô "Ca hay dùng" chỉ hiển thị (bỏ khỏi body lưu); `OrderForm.tsx` giữ `pickCustomer` điền `defaultSlot` khi chưa có ca; kiểm tay: khách có 5 đơn 6h30 + 2 đơn 6h → form đơn mới điền 6h30

## 2. Vuốt thẻ đơn (orders)

- [ ] 2.1 `apps/web/src/pages/Orders.tsx` `OrderCard`: thêm xử lý pointer (ngưỡng 80px, chỉ vuốt ngang, khoá khi đơn huỷ); phải → `setStatus(o, {deliveryStatus:'delivered'}, {deliveryStatus:'pending'}, 'Đã giao …')` nếu chưa giao; trái → `setStatus(o, {paid:true, paymentMethod:'cash'}, {paid:false}, 'Đã thu …')` nếu chưa thu; không đủ ngưỡng thì thẻ về chỗ cũ
- [ ] 2.2 Kiểm tay trên điện thoại (hoặc DevTools 360px) ở Sổ đơn và MyRoute: 4 scenario của spec orders; cuộn dọc danh sách không kích hoạt vuốt; `pnpm --filter @qlbh/web build` qua

## 3. Bộ lọc Thu nợ (debts)

- [ ] 3.1 `apps/api/src/orders/orders.controller.ts` + `orders.service.ts` `debts()`: thay `filter: 'owing'|'all'` bằng `include` (CSV `paid`, `notDelivered`), luôn loại đơn huỷ/xoá; kiểm bằng `curl /api/debts`, `?include=paid`, `?include=notDelivered`, `?include=paid,notDelivered` đúng 4 scenario của spec debts
- [ ] 3.2 `apps/web/src/pages/Debts.tsx`: thay `ToggleButtonGroup` "Còn nợ / Cả đã thu / chưa giao" bằng hai chip bật/tắt "Đã thu", "Chưa giao" (mặc định tắt), queryKey theo `include`; đổi chữ trống "Không còn ai nợ 🎉" chỉ khi không bật bộ lọc nào; kiểm tay: đơn thu khi giao chưa nhắc hiện khi bật "Đã thu"

## 4. Hộp thoại cập nhật lại giá (catalog)

- [ ] 4.1 `apps/web/src/pages/Products.tsx`: thay `confirm(...)` ở `savePrice` bằng `Dialog` MUI "Cập nhật lại N dòng đơn từ ngày dd/mm/yyyy theo giá mới?" với nút "Giữ giá cũ" (`autoFocus`) và "Cập nhật N dòng"; Esc/bấm ngoài = giữ giá cũ; kiểm tay: nhấn Enter → request gửi `repriceOrders: false`, đơn cũ giữ giá; `pnpm --filter @qlbh/web build` qua

## 5. Đồng bộ tài liệu

- [ ] 5.1 Cập nhật `README.md` (mục "Chưa làm" bỏ "vuốt") và các dòng 5, 6.1, 6.2, 6.4 tương ứng trong `docs/requirements-vs-code.md` thành "Đúng"; `pnpm test` toàn repo qua
