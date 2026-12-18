# Design

## Context

- `Customer.defaultSlot` hiện được ghi một lần trong `OrdersService.create` khi khách chưa có ca, và sửa tay được ở màn Khách hàng. Sau đó không bao giờ đổi theo thói quen thật của khách.
- `GET /debts?filter=all` trả đơn chưa thu, hoặc `paidVia = debt`, hoặc đã nhắc — nên đơn thu khi giao chưa từng nhắc không bao giờ hiện.
- `OrderCard` (Orders.tsx) dùng chung cho Sổ đơn và MyRoute; hành động đổi trạng thái đi qua `usePayActions()` (có Hoàn tác).
- Products.tsx dùng `confirm()`; nút mặc định của trình duyệt là OK.

## Goals / Non-Goals

**Goals:** đúng bốn hành vi trong specs, không thêm thư viện.

**Non-Goals:** sửa #12 (bỏ sót khách Sỉ); vuốt trên màn Thu nợ; chọn hình thức thu bằng cử chỉ vuốt.

## Decisions

1. **Ca hay dùng tính lúc đọc, không lưu.** `GET /api/customers` chạy một `groupBy(customerId, slotMinutes)` trên đơn chưa xoá, chưa huỷ, có ca (`_count`, `_max.date`) rồi chọn ca nhiều đơn nhất, hoà thì `_max.date` lớn hơn. Xoá cột `defaultSlot` và mọi chỗ ghi nó.
   - Thay thế đã cân nhắc: tính lại và lưu mỗi khi tạo/sửa/huỷ/xoá/nhân bản đơn — phải chạm 5 đường ghi, dễ sót. Một truy vấn đọc trên < 2.000 đơn/tháng là đủ nhanh.
   - Hệ quả: ô "Ca hay dùng" ở màn Khách hàng chỉ còn hiển thị.
2. **Vuốt bằng pointer events tự viết trong `OrderCard`.** `onPointerDown/Move/Up` + `translateX`; ngưỡng 80px; chỉ bắt khi |dx| > |dy| để không chặn cuộn dọc. Gọi đúng `setStatus` như nút. Không thêm thư viện gesture (MUI không có sẵn).
3. **`include` thay `filter`.** Server: `where = OR[owingWhere, include.paid && {paid: true}, include.notDelivered && notDeliveredWhere]`, luôn `deliveryStatus != cancelled`, `deletedAt = null`. Web: hai `Chip` bật/tắt thay cho `ToggleButtonGroup` "Còn nợ / Cả đã thu / chưa giao". Chế độ "Theo khách" vẫn chỉ gom đơn Còn nợ như hiện tại.
4. **Hộp thoại MUI `Dialog`** thay `confirm()`; nút "Giữ giá cũ" có `autoFocus`; `onClose` (Esc, bấm ngoài) = giữ giá cũ. Hộp thoại trả Promise<boolean> để giữ nguyên luồng `savePrice` hiện tại.

## Risks / Trade-offs

- [Bật "Đã thu" trả mọi đơn đã thu từ trước tới nay, danh sách dài dần] → chấp nhận cho quy mô hiện tại (~430 đơn từ 10/2026); thêm giới hạn khoảng ngày khi thấy chậm.
- [Bỏ cột `defaultSlot` mất giá trị đã sửa tay] → giá trị tính từ đơn thay thế; migration không cần chép dữ liệu.
- [Vuốt nhầm khi cuộn] → chỉ nhận vuốt ngang rõ ràng và luôn có Hoàn tác.

## Migration Plan

Migration Prisma `drop column defaultSlot` chạy cùng bản triển khai; rollback = migration thêm lại cột (giá trị để null, API cũ vẫn chạy).
