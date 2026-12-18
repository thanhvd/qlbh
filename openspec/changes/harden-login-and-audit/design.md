# Design

## Context

- Đăng nhập: `apps/api/src/auth/auth.controller.ts` khoá theo `User.failedLogins`/`lockedUntil`. App chạy một process NestJS sau Caddy (`infra/Caddyfile`, `reverse_proxy api:3000`); `main.ts` chưa bật `trust proxy` nên `req.ip` hiện là IP của container Caddy.
- Xoá cứng hiện có: `CatalogService.deletePrice`, `CatalogService.merge` (`price.delete` khi trùng ngày, `product.delete`), `CustomersController.merge` (`customer.delete`). `Order` đã có mẫu xoá mềm `deletedAt`.
- `Price` có `@@unique([productId, tier, effectiveFrom])` và `addPrice` kiểm trùng bằng `findUnique` theo khoá này.
- `repriceItems` ghi audit `orderItem`/`reprice` với `before = null`.

## Goals / Non-Goals

**Goals:**
- Chặn dò PIN/SĐT từ một IP với chi phí thấp nhất (không thêm dịch vụ, không thêm thư viện).
- Không còn xoá cứng mức giá, món, khách; nhật ký đủ để biết trước/sau.

**Non-Goals:**
- Màn hình xem nhật ký (#27), mở khoá tài khoản (#5), thông báo khoá (#14) — issue riêng.
- Khôi phục (undo) bản ghi đã xoá mềm qua giao diện — doc không đòi; dữ liệu còn trong DB là đủ để khôi phục tay.
- Xoá mềm cho tòa, ca, người ship, người dùng — doc §11 chỉ nói đơn, giá, trạng thái thu, nhắc nợ; §4 nói món/khách.

## Decisions

1. **Bộ đếm IP trong bộ nhớ** (`Map<ip, {count, firstAt}>` trong `auth.controller.ts`), cửa sổ cố định 15 phút từ lần sai đầu, ngưỡng 20. Lý do: một VPS, một process; mất bộ đếm khi khởi động lại là chấp nhận được. Thay thế đã xét: `@nestjs/throttler` (thêm thư viện, đếm cả lần đúng), lưu DB (thêm bảng, ghi mỗi lần sai), fail2ban đọc log Caddy (cấu hình ngoài app, khó kiểm thử). Đăng nhập đúng KHÔNG reset bộ đếm IP để kẻ dò có tài khoản thật không tự mở khoá được. Dọn mục hết hạn khi đọc (không cần timer). `// ponytail: bộ đếm trong RAM, mất khi restart; chuyển sang DB nếu chạy nhiều instance.`
2. **IP thật**: `app.set('trust proxy', 1)` trong `createApp()` (Caddy gửi `X-Forwarded-For`), dùng `req.ip`. Chỉ tin 1 hop để client không giả được header.
3. **Mã lỗi 429** cho chặn theo IP (khác 401 của khoá tài khoản) — thông báo không phụ thuộc SĐT nên không lộ SĐT tồn tại (khác bản chất #14).
4. **Xoá mềm bằng `deletedAt DateTime?`** trên `Price`, `Product`, `Customer`, giống `Order`. Thay thế đã xét: dùng lại `Product.active=false` / `Customer.archived=true` — bị loại vì món/khách đã ghép vẫn hiện ở `all=1`, vẫn chặn tên trùng và ghép lại được, lẫn với trạng thái nghiệp vụ "ngừng bán / lưu trữ".
5. **Ràng buộc duy nhất của `Price`**: bỏ `@@unique` trong Prisma, tạo chỉ mục duy nhất một phần bằng SQL trong migration: `CREATE UNIQUE INDEX ... ON "Price"("productId","tier","effectiveFrom") WHERE "deletedAt" IS NULL`. `addPrice` và `merge` đổi `findUnique(productId_tier_effectiveFrom)` sang `findFirst({..., deletedAt: null})`; `import.controller.ts` đổi `price.upsert` theo khoá cũ sang tìm-rồi-tạo/sửa trên mức giá chưa xoá.
6. **Lọc `deletedAt: null` tại chỗ** ở mọi truy vấn đọc món/giá/khách (không dùng Prisma extension toàn cục để giữ truy vấn dễ đọc và vẫn đọc được bản ghi đã xoá khi cần, ví dụ hiện tên món trong đơn cũ). Dòng đơn cũ vẫn `include: { product: true }` nên tên món/khách đã xoá mềm vẫn hiện đúng trong đơn và báo cáo.
7. **Audit reprice**: đọc các dòng trước khi update (đã có `findMany`), ghi `before = items.map({id, orderId, unitPrice, unitProfit})`. Ghép món/khách: lấy danh sách id trước `updateMany` rồi ghi vào `after`.

## Risks / Trade-offs

- [Bỏ sót một truy vấn chưa lọc `deletedAt`] → task rà bằng `grep` mọi `prisma.(product|price|customer)` và `tx.(product|price|customer)`; thêm kiểm thử tay theo scenario.
- [Bộ đếm IP mất khi restart] → chấp nhận; khoá theo tài khoản vẫn còn trong DB.
- [Nhiều người trong shop dùng chung một IP (Wi-Fi nhà) gõ sai] → ngưỡng 20 lần/15 phút đủ rộng cho 2–5 người.
- [Chỉ mục một phần viết tay có thể bị `prisma migrate dev` đòi tạo lại] → ghi chú trong migration; Prisma không quản lý chỉ mục này nên không xoá nó.

## Migration Plan

1. Migration thêm 3 cột `deletedAt` (nullable, không cần backfill), bỏ unique cũ của `Price`, tạo unique một phần.
2. Deploy bằng `./infra/deploy.sh` (chạy `prisma migrate deploy`).
3. Rollback: bản ghi đã xoá mềm sau khi deploy vẫn còn; nếu quay lại code cũ phải xoá cứng các bản ghi `deletedAt IS NOT NULL` trước khi khôi phục unique cũ.
