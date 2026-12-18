# Tasks

## 1. Điều kiện và dữ liệu

- [x] 1.1 Xác nhận `add-recipes` đã archive: `openspec list --json` không còn `add-recipes`, và `openspec/specs/recipes/spec.md` đã có. Chưa có thì dừng, không làm tiếp
- [x] 1.2 Thêm `StockEntry`, `StockUsage` và `shelfLifeDays` (`Product`, `Ingredient`) vào `apps/api/prisma/schema.prisma` theo design §1. Viết migration, thêm tay `CHECK (("productId" IS NULL) <> ("ingredientId" IS NULL))`. Kiểm tra: `prisma migrate dev` chạy được; insert thử một phiếu có cả hai id thì DB báo lỗi CHECK

## 2. Mô phỏng kho (shared)

- [x] 2.1 Tạo `packages/shared/src/stock.ts` (export qua `index.ts`) gồm `simulateStock`, hàm trạng thái lô (`expired`/`expiring`/`ok`/`empty`) và hàm tồn dùng được cho ngày D, theo design §2. Kiểm tra: `packages/shared/src/stock.test.ts` (vitest) phủ các scenario trong spec `inventory`: bán lô cũ trước, sửa đơn, lô hết hạn không nhận lượng ra, phần thiếu được lô sau bù, thứ tự nhập → ra → huỷ/kiểm kê trong ngày, huỷ cả lô = count 0, kiểm kê rồi bán tiếp, HSD trống xếp cuối; và các scenario Tồn của spec `prep` (ngô hôm qua còn hạn, nấu đủ trong ngày). `pnpm --filter @qlbh/shared test` xanh

## 3. API kho

- [x] 3.1 Tạo `apps/api/src/inventory/` (module, service, controller), đăng ký trong `app.module.ts`. Viết `InventoryService.load(until)` (4 query, `$queryRaw` cho tổng dòng đơn theo món và ngày, chỉ mặt hàng đang theo dõi) và `GET /stock`, `GET /stock/items/:key`, `GET /stock/alerts`. Kiểm tra: `apps/api/src/inventory/inventory.spec.ts` tạo lô + đơn trên DB dev, khẳng định tồn, trạng thái lô; đơn `cancelled` và đơn đã xoá không bị trừ; mặt hàng chưa có phiếu không xuất hiện
- [x] 3.2 `POST /stock/entries` cho `in`/`produce`/`discard`/`count` (kể cả `all: true`) và `GET /stock/usage-preview`, trong transaction kèm audit `stockEntry`/`create`, phát `inventory`. Thực hiện mọi kiểm tra ở design §4 và HSD mặc định từ `shelfLifeDays`. Kiểm tra: thêm vào `inventory.spec.ts` các scenario lỗi (SL 0, nấu nguyên liệu thô, HSD trước NSX, `lotId` khác mặt hàng); nấu không gửi `usages` thì trừ đúng theo công thức (chân gà sốt Thái 20 hộp → 3 kg + 1 lít); sửa công thức sau đó không đổi `StockUsage`; `count` trả `diff` đúng
- [x] 3.3 `PATCH /stock/entries/:id` (không đổi `kind`, mặt hàng, `lotId`; thay toàn bộ `usages` nếu có gửi) và `DELETE /stock/entries/:id` (chỉ admin, xoá mềm lô kèm `discard`/`count` của nó), audit `update`/`delete`. Kiểm tra: thêm test xoá lô có phiếu kiểm kê, `entry` gọi DELETE bị 403, và bản ghi audit `update` có `before.qty`/`after.qty`
- [x] 3.4 Ẩn giá nhập và phân quyền. Kiểm tra: test chạy `HideProfitInterceptor` với user `entry` trên `GET /stock/items/:key`, khẳng định không còn khoá `unitCost`; user `shipper` gọi `GET /stock` bị 403

## 4. Món, nguyên liệu và ghép món

- [x] 4.1 Thêm `shelfLifeDays` (`@IsOptional() @IsInt() @Min(0)`, cho `null`) vào DTO `PATCH /products/:id` và `PATCH /ingredients/:id`, và trả trong chi tiết. Kiểm tra: test API đặt 8 thì đọc lại được 8; gửi −1 thì bị 400
- [x] 4.2 `CatalogService.merge`: trong transaction, `stockEntry.updateMany({ productId: mergeId } → keepId)` (kể cả phiếu đã xoá mềm), phát thêm `inventory`. Kiểm tra: thêm vào `apps/api/src/catalog/soft-delete.spec.ts` scenario "Ghép món có tồn kho" (B 10 + A 5 → A 15)

## 5. Soạn hàng

- [x] 5.1 `GET /prep/:date` trả `stock`/`toMake` mỗi món qua `InventoryService.availableFor`. Cập nhật type `PrepView` trong `packages/shared/src/api.ts`. Kiểm tra: test API cho các scenario của spec `prep` (chân gà 25 − 8 = 17, món chưa theo dõi có `stock = null`, `toMake` = cần soạn)
- [x] 5.2 `Prep.tsx`: thêm cột "Tồn" ("—" khi `null`, đỏ khi âm) và "Cần nấu thêm" (mờ khi 0) sau cột tổng. Kiểm tra trên app: ngày có đơn chân gà và một lô còn hạn hiện đúng hai cột; "In A4" in được cả hai cột

## 6. Web Kho và realtime

- [x] 6.1 `apps/web/src/api.ts`: `TOPIC_KEYS` thêm `inventory → stock, prep`; `orders` và `catalog` thêm `stock`. Kiểm tra trên app: tab B mở Soạn hàng, tab A ghi phiếu nấu, tab B tự cập nhật cột Tồn
- [x] 6.2 Tạo `apps/web/src/pages/Stock.tsx` và mục `NAV` "Kho" (`roles: ['entry']`): khối cảnh báo hạn có nút "Huỷ lô", bảng tồn có lọc loại (tồn âm màu đỏ), ngăn chi tiết lô và lịch sử phiếu (`count` có `reason` hiện là "Huỷ cả lô"). Kiểm tra trên app: lô HSD hôm qua còn hàng hiện ở khối cảnh báo; bấm "Huỷ lô" thì lô biến mất khỏi cảnh báo và tồn giảm
- [x] 6.3 Hộp thoại Nhập / Nấu / Kiểm kê / Huỷ (một form theo `kind`): chọn mặt hàng, HSD tự điền từ hạn dùng mặc định; Nấu gọi `usage-preview` và cho sửa dòng trừ; Kiểm kê hiện phần lệch sau khi lưu; giá nhập chỉ admin thấy; sửa và xoá phiếu từ lịch sử (xoá chỉ admin). Kiểm tra trên app: nấu 20 hộp chân gà sốt Thái hiện sẵn 3 kg + 1 lít, sửa thành 3,2 kg rồi lưu thì lịch sử nguyên liệu "Chân gà" có dòng trừ 3,2 kg
- [x] 6.4 Ô "Hạn dùng (ngày)" trong hộp thoại món (`Products.tsx`) và hộp thoại nguyên liệu (`Recipes.tsx`). Kiểm tra trên app: đặt 8 ngày cho "Chân gà sả tắc", mở form Nấu thì HSD = hôm nay + 8

## 7. Tích hợp

- [x] 7.1 Chạy `pnpm test` và `openspec validate add-inventory --strict` đều xanh. Trên app đi trọn một luồng: nhập chân gà sống có giá → nấu nước sốt Thái → nấu chân gà sốt Thái (trừ cả nước sốt) → tạo đơn 2 ngày → xem Soạn hàng (Tồn, Cần nấu thêm) → sửa một đơn thì tồn đổi theo → kiểm kê lệch → sang ngày HSD + 1 thì lô hiện ở cảnh báo → huỷ lô. Đăng nhập `entry` thì không thấy giá nhập
