# Design: Mã đơn

## Context

`Order` chỉ có `id` tự tăng (`apps/api/prisma/schema.prisma`). Đơn được tạo ở `orders.service.ts` (`create`, `duplicate`) và ở lần nhập dữ liệu (`import.controller.ts`, upsert theo `importKey`). Xoá đơn là xoá mềm, không có xoá cứng. Tìm kiếm ở Sổ đơn và Thu nợ lọc phía web bằng `matches()`.

## Goals / Non-Goals

**Goals:** cấp mã không trùng, không dùng lại kể cả khi tạo đồng thời; giữ mã cũ của sheet; backfill đơn đang có.

**Non-Goals:** tìm đơn theo mã xuyên mọi ngày ở Sổ đơn (Sổ đơn vẫn xem theo ngày; Thu nợ đã xem nhiều ngày); bill và QR (thuộc `add-delivery-bill`, `add-vietqr-payment`).

## Decisions

1. **Bộ đếm theo ngày giao trong bảng riêng** `OrderCodeCounter { date @id @db.Date, last Int }`. Khi tạo đơn, trong cùng transaction: `INSERT … ON CONFLICT (date) DO UPDATE SET last = last + 1 RETURNING last`. Lệnh này khoá dòng nên hai lần tạo đồng thời nhận hai số khác nhau.
   - Phương án bỏ: lấy `max(code)` của ngày + 1. Hai lần tạo đồng thời sẽ cùng đọc một số và một lần lỗi unique.
2. **`Order.code String @unique`** lưu nguyên chuỗi `PTN-YYMMDD-NNNN`. NNNN là 4 chữ số; nếu một ngày vượt 9999 đơn thì in đủ số (không xảy ra với 10–40 đơn/ngày).
3. **Mã gắn với ngày giao lúc cấp.** Đổi ngày giao không đổi mã (doc: "cấp một lần rồi cố định"). Nhân bản là đơn mới nên lấy mã mới theo ngày mới.
4. **Hàm dùng chung** `formatOrderCode(date, n)` và `parseOrderCode(code)` (regex `^PTN-(\d{6})-(\d{4})$`) trong `packages/shared/src/order-code.ts`, dùng cho API, import và web.
5. **Nhập dữ liệu:** thêm `code: ['Mã đơn']` vào `ORDER_COLS` và `code: 17` (cột R) vào `ORDER_POS` ở `parse.ts`. Khi upsert: mã hợp lệ và chưa thuộc đơn khác → ghi vào đơn; ngược lại giữ mã hiện có của đơn hoặc cấp mới. Cuối lần nhập, với mỗi ngày đặt `last = max(last, NNNN lớn nhất của ngày đó)`.
6. **Tìm kiếm:** thêm `o.code` vào chuỗi đưa vào `matches()` ở `Orders.tsx` và `Debts.tsx`. `matches()` đã so không dấu, không phân biệt hoa thường.

## Risks / Trade-offs

- [Đơn tạo trong app trước khi nhập lại có thể chiếm số mà sheet dùng cho đơn khác] → import báo cảnh báo trùng mã, giữ mã hiện có; nên chạy nhập lại ngay sau khi triển khai, trước khi tạo đơn mới.
- [Backfill cấp mã theo `id` cho đơn cũ, khác mã ở cột R] → lần nhập lại sau triển khai ghi đè bằng mã cột R cho các đơn có `importKey`.

## Migration Plan

1. Migration Prisma: thêm cột `code` (nullable), bảng `OrderCodeCounter`.
2. Bước SQL trong cùng migration: với mỗi ngày giao, đánh số các đơn (kể cả đã huỷ/xoá mềm) theo `id` tăng dần, ghi `code`, rồi ghi `OrderCodeCounter.last` = số đơn của ngày.
3. Đặt `code` NOT NULL + unique.
4. Sau khi triển khai: admin chạy lại "Nhập từ Google Sheet" với SỔ ĐƠN có cột R để lấy mã gốc.
5. Quay lại: bỏ cột `code` và bảng bộ đếm (không mất dữ liệu nghiệp vụ khác).
