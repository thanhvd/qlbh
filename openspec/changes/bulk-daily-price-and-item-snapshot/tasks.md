# Tasks

## 1. Snapshot tên món và đơn vị trên dòng đơn

- [x] 1.1 Thêm `productName String` và `unit String` vào `OrderItem` trong `schema.prisma`, viết migration `ADD COLUMN` → `UPDATE ... FROM "Product"` → `SET NOT NULL`; kiểm tra bằng `prisma migrate dev` trên DB dev và `SELECT count(*) FROM "OrderItem" WHERE "productName" IS NULL` = 0
- [x] 1.2 `orders.service.ts` `buildItems`: ghi `productName`/`unit` từ món; nhận map snapshot từ `before.items` khi sửa đơn và luôn dùng cho món đã có (kể cả khi đổi ngày/khách); kiểm tra bằng test DB mới ở `apps/api/src/orders/item-snapshot.spec.ts`: tạo đơn → đổi tên + đơn vị món → `one()` vẫn trả tên/đơn vị cũ; sửa đơn đổi ngày giữ tên cũ; thêm món mới lấy tên hiện tại
- [x] 1.3 Đổi các chỗ đọc sang cột snapshot: view đơn (`orders.service.ts` `productName`/`unit`), bill (`bill.controller.ts`), xuất sổ đơn (`reports.controller.ts` cột Món/ĐVT); bỏ `include: { product: true }` nơi không còn cần; kiểm tra `pnpm test` xanh và `bill.spec.ts`/`data-export.spec.ts` không đổi kết quả
- [x] 1.4 Thêm `ponytail:` comment ở `prep.controller.ts` về việc soạn hàng gom theo món dùng đơn vị hiện tại; thêm case vào test DB 1.2: ghép món → dòng chuyển `productId` nhưng giữ `productName` cũ

## 2. API lưu giá hàng loạt

- [x] 2.1 `catalog.service.ts`: tách thân `addPrice` thành hàm nhận `tx`; `affectedItems` nhận `tx`; kiểm tra `reprice.spec.ts` vẫn xanh
- [x] 2.2 Thêm `bulkPrices(input, userId)`: một `$transaction`, mỗi dòng `normalizePrice` (lỗi kèm tên món), xoá mềm mức cùng ngày nếu có (audit `price/delete`), tạo mức mới (audit `price/create`), reprice nếu `repriceOrders`; phát `catalog` (+ `orders` nếu reprice). Kiểm tra bằng test DB `apps/api/src/catalog/bulk-price.spec.ts`: lô 2 món theo giá vốn → lãi đúng; một dòng giá 0 → không lưu gì và lỗi nêu tên món; trùng ngày → mức cũ `deletedAt` khác null và chỉ một mức sống
- [x] 2.3 Thêm `bulkImpact(input)` trả `{ lines }` và hai route admin `POST /products/prices/bulk`, `POST /products/prices/bulk/impact` (đặt trước route `:id` nếu cần); thêm case vào `bulk-price.spec.ts`: lô về quá khứ với `repriceOrders` → impact đúng số dòng, dòng được đổi giá và tổng đơn tính lại; hai route dùng `@Roles('admin')` như các route giá hiện có

## 3. Màn hình "Nhập giá theo ngày"

- [x] 3.1 Thêm kiểu request lô giá vào `packages/shared/src/api.ts`; kiểm tra `pnpm build` xanh
- [x] 3.2 `Products.tsx`: nút "Nhập giá theo ngày" (chỉ admin) mở hộp thoại toàn màn hình: chọn ngày (mặc định hôm nay) + Lẻ/Sỉ, bảng món đang bán với giá bán/vốn cũ, ô vốn mới, ô giá bán điền sẵn, % lãi + cảnh báo <10%/>80%, báo thiếu giá bán với món chưa có giá; chỉ gửi dòng có thay đổi; ngày < hôm nay thì gọi impact và dùng `askReprice` hiện có. Kiểm tra bằng chạy app (`pnpm dev:db`, `pnpm dev:api`, `pnpm dev:web`): nhập 2 món, lưu, mở chi tiết món thấy mức giá mới với lãi đúng; đăng nhập `entry` không thấy nút

## 4. Kiểm tra tích hợp

- [x] 4.1 Chạy `pnpm test` và `openspec validate bulk-daily-price-and-item-snapshot --strict` đều xanh; trên app: nhập giá theo ngày về hôm qua có đơn → chọn "Cập nhật N dòng" → sổ đơn hôm qua hiện tổng mới, bill in lại hiện tên/đơn vị đã lưu
