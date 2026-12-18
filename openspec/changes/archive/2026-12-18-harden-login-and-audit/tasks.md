# Tasks

## 1. Giới hạn đăng nhập sai theo IP

- [ ] 1.1 Bật `app.set('trust proxy', 1)` trong `createApp()` ở `apps/api/src/main.ts`; kiểm chứng: gọi `POST /api/auth/login` qua Caddy (compose dev) và log tạm `req.ip` ra IP máy client, không phải IP container Caddy. _(Đã bật trust proxy; đã kiểm bằng `curl` gửi thẳng `X-Forwarded-For` như Caddy: 21 lần sai cùng IP → lần 21 nhận 429, IP giả ở đầu chuỗi `X-Forwarded-For` không có tác dụng. Còn chạy qua Caddy thật trên compose — cần người làm.)_
- [x] 1.2 Viết bộ đếm IP thuần (hàm/biến module trong `apps/api/src/auth/auth.controller.ts`, ngưỡng 20, cửa sổ 15 phút, nhận `now` để test) và `apps/api/src/auth/ip-limit.spec.ts` (jest) cho các scenario: lần 21 bị chặn với N phút đúng, IP khác không bị ảnh hưởng, hết cửa sổ thì đếm lại; `pnpm --filter @qlbh/api test` qua.
- [x] 1.3 Gắn bộ đếm vào `login()`: kiểm IP trước khi tra người dùng (429 "Đăng nhập sai nhiều lần, thử lại sau N phút"), tăng đếm ở mọi nhánh thất bại (SĐT không có, tài khoản tắt, PIN sai), không reset khi đăng nhập đúng; kiểm chứng tay bằng 21 lần `curl` sai liên tiếp.

## 2. Xoá mềm: schema và migration

- [x] 2.1 Thêm `deletedAt DateTime?` cho `Price`, `Product`, `Customer`, bỏ `@@unique([productId, tier, effectiveFrom])` của `Price` trong `apps/api/prisma/schema.prisma`; tạo migration mới có thêm SQL `CREATE UNIQUE INDEX "Price_active_unique" ON "Price"("productId","tier","effectiveFrom") WHERE "deletedAt" IS NULL`; kiểm chứng `prisma migrate dev` chạy sạch trên DB dev và `\d "Price"` có chỉ mục một phần.

## 3. Catalog: xoá mềm mức giá và món

- [x] 3.1 `deletePrice` trong `apps/api/src/catalog/catalog.service.ts`: tìm mức giá chưa xoá (không có → 404), đặt `deletedAt` thay vì `delete`; kiểm chứng scenario "Mức giá đã xoá vẫn còn trong DB" bằng truy vấn DB.
- [x] 3.2 Lọc `deletedAt: null` cho món và giá ở `list`, `detail` (món đã xoá → 404), `affectedItems` (mức giá kế tiếp, đếm giá Sỉ), `addPrice` (kiểm trùng bằng `findFirst`), kiểm tên trùng khi tạo món, và `buildItems` trong `apps/api/src/orders/orders.service.ts` (giá dùng để tính đơn; món đã xoá không chọn được) — `resolvePrice` ở `packages/shared` giữ nguyên, API lọc mức giá đã xoá trước khi truyền vào; kiểm chứng scenario "Tra giá bỏ qua mức giá đã xoá", "Thêm lại mức giá cùng ngày sau khi xoá", "Tạo món trùng tên món đã ghép".
- [x] 3.3 `merge` món: lấy `orderItemIds` trước `updateMany`; mức giá trùng ngày → đặt `deletedAt` (giữ `productId` cũ); món bị ghép → đặt `deletedAt`; từ chối ghép món đã xoá (404); audit `after = {keepId, orderItemIds}`; kiểm chứng scenario "Ghép hai món trùng ngày giá" và "Ghép món ghi các dòng đơn đã chuyển".

## 4. Customers: xoá mềm khách bị gộp

- [x] 4.1 `merge` trong `apps/api/src/customers/customers.controller.ts`: đọc hai khách với `deletedAt: null` (không có → 404), lấy `orderIds` trước khi chuyển, đặt `deletedAt` cho khách bị gộp thay vì `delete`, audit `after = {keepId, orderIds}`; kiểm chứng scenario "Ghép hai khách", "Khách bị gộp vẫn còn trong DB", "Ghép lại khách đã bị gộp".
- [x] 4.2 Lọc `deletedAt: null` ở `GET /customers` (kể cả `all=1`), `PATCH /customers/:id` (404), `last-order`, và khi tạo/sửa đơn theo `customerId` trong `orders.service.ts` (khách đã xoá → 404); kiểm chứng bằng gọi API với id khách đã gộp.

## 5. Nhập Google Sheet và báo cáo bỏ bản ghi đã xoá mềm

- [x] 5.1 Trong `apps/api/src/import/import.controller.ts`: tra món theo tên, khách theo tên/alias và mức giá chỉ trên bản ghi chưa xoá; đổi `price.upsert` theo khoá unique cũ sang `findFirst({deletedAt: null})` rồi `update`/`create`; kiểm chứng `parse.spec.ts`, `parse-real-sheet.spec.ts` vẫn qua và nhập thử file mẫu không lỗi trên DB có món/khách đã ghép.
- [x] 5.2 Rà bằng `grep -rn "\(prisma\|tx\)\.\(product\|price\|customer\)\." apps/api/src` mọi truy vấn còn lại (ví dụ `reports.controller.ts` danh sách khách/món cho báo cáo) và thêm `deletedAt: null` nơi là danh sách chọn/tra cứu; ghi kết quả rà vào mô tả PR.

## 6. Audit "cập nhật lại giá" có giá cũ

- [x] 6.1 `repriceItems` trong `catalog.service.ts` ghi `before = items.map(({id, orderId, unitPrice, unitProfit}) => ...)`; kiểm chứng scenario "Nhật ký cập nhật lại giá giữ giá cũ" qua `GET /api/config/audit?entity=orderItem`.

## 7. Kiểm tra tích hợp

- [x] 7.1 `pnpm -r test` và `pnpm -r build` qua; `openspec validate harden-login-and-audit --strict` qua.

## 8. Lỗi sửa kèm (#5, #14, #16, #22, #23, #24)

- [x] 8.1 #14: `login()` trả cùng 401 "Sai số điện thoại hoặc PIN" khi tài khoản đang khoá; #5: `POST /config/users` có PIN mới khi sửa → `failedLogins = 0`, `lockedUntil = null`, xoá mọi phiên; #24: phát `config` sau khi lưu người dùng, web thêm khoá `users` vào chủ đề `config`; kiểm chứng `apps/api/src/config/harden.spec.ts`.
- [x] 8.2 #22: `DELETE /config/locations/:code` chuẩn hoá mã bằng `normalizeLocation`, ghi nhật ký `location`/`delete`; #23: "Xếp lại" ghi `dispatch`/`run` trong transaction; kiểm chứng `apps/api/src/config/harden.spec.ts`.
- [x] 8.3 #16: `EventsGateway.recheck()` (`@Interval(60_000)`) ngắt socket có phiên không hợp lệ; kiểm chứng `apps/api/src/common/events.gateway.spec.ts`.
- [x] 8.4 Cập nhật spec delta `auth`, `config`, `realtime`, `audit`, `dispatch`; đánh dấu đã sửa trong `docs/known-issues.md`.
