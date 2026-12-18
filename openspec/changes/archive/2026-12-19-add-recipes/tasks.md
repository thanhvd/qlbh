# Tasks

## 1. Dữ liệu

- [x] 1.1 Thêm `Ingredient`, `IngredientPrice`, `Recipe`, `RecipeLine` vào `apps/api/prisma/schema.prisma` theo design §1 (`Recipe.productId`/`ingredientId` `@unique`, `RecipeLine` `onDelete: Cascade`, quan hệ `Product.recipe`). Viết migration và thêm tay `CHECK (("productId" IS NULL) <> ("ingredientId" IS NULL))`. Kiểm tra: `prisma migrate dev` chạy được trên DB dev; insert thử một `Recipe` có cả hai id thì DB báo lỗi CHECK

## 2. Logic tính toán (shared)

- [x] 2.1 Tạo `packages/shared/src/recipe.ts` (export qua `index.ts`) gồm `resolveIngredientCost`, `recipeUnitCost` (đệ quy có memo, gom `missing`, giữ tập "đang thăm" chống lặp), `expandDemand` (raw, semi, noRecipe; lượng làm tròn 3 chữ số), `findCycle`. Kiểm tra: `packages/shared/src/recipe.test.ts` (vitest) phủ các scenario trong `specs/recipes`: "Món dùng nước sốt" ra 13.000đ và 20.650đ; "Thiếu giá sả"; "Thiếu sâu trong bán thành phẩm"; "Hai món dùng chung nước sốt" ra 1,1 lít và 0,275 kg; "Món chưa có công thức"; "Hai nước sốt dùng nhau" trả chuỗi `Sốt B → Sốt A → Sốt B`; dữ liệu vòng tròn có sẵn không làm treo. Chạy `pnpm --filter @qlbh/shared test` xanh

## 3. API nguyên liệu và giá nguyên liệu

- [x] 3.1 Tạo `apps/api/src/recipes/` (`recipes.module.ts`, `recipes.service.ts`, `ingredients.controller.ts`), đăng ký trong `app.module.ts`. Thêm `GET /ingredients?date=` (kèm `unitCost` hiệu lực, sắp tên `vi`), `GET /ingredients/:id` (kèm lịch sử giá mới nhất trước), `POST`/`PATCH`/`DELETE /ingredients` (trùng tên, không đổi `kind`, xoá mềm, chặn xoá khi đang dùng và liệt kê tên). Mọi thao tác ghi audit `ingredient/*` và phát `catalog`. Kiểm tra: test DB `apps/api/src/recipes/recipes.spec.ts` phủ các scenario "Tạo nguyên liệu trùng tên", "Xoá nguyên liệu đang dùng", "Thêm lại tên đã xoá"
- [x] 3.2 Thêm `POST /ingredients/:id/prices` (mặc định hôm nay, `unitCost` > 0, chặn bán thành phẩm, chặn trùng ngày) và `DELETE /ingredients/prices/:priceId` (xoá mềm, đã xoá thì 404). Audit `ingredientPrice/*`, phát `catalog`. Kiểm tra: thêm vào `recipes.spec.ts` các scenario "Thêm giá trùng ngày", "Thêm giá cho bán thành phẩm", "Giá vốn không hợp lệ", "Tra giá bỏ qua mức đã xoá"

## 4. API công thức

- [x] 4.1 Trong `RecipesService`: hàm nạp graph (công thức, dòng, nguyên liệu, giá chưa xoá) và `GET`/`PUT`/`DELETE` `/products/:id/recipe` và `/ingredients/:id/recipe` (controller `recipes.controller.ts`). PUT kiểm tra theo "Kiểm tra công thức", gọi `findCycle` với bán thành phẩm, rồi xoá dòng cũ và tạo lại trong một transaction có audit `recipe/save` (`entityId` `product:<id>`/`ingredient:<id>`). GET trả công thức kèm `lineCost`, `unitCost`, `missingCost` tại `date`, hoặc `null` khi chưa có. Kiểm tra: test DB `apps/api/src/recipes/recipes.spec.ts` phủ "Lưu công thức chân gà", "Lưu lại thay toàn bộ dòng", "Nguyên liệu lặp", "Sản lượng bằng 0", "Hai nước sốt dùng nhau" (công thức Sốt B giữ nguyên), "Sửa công thức" (audit)
- [x] 4.2 Ẩn tiền với nhân viên. Kiểm tra: thêm vào `recipes.spec.ts` một test chạy `HideProfitInterceptor` với user `entry` trên kết quả `GET /ingredients`, `GET /products/:id/recipe`, và khẳng định không còn khoá nào khớp `/cost/i` nhưng vẫn có `qty`, `yieldQty`, các phần text

## 5. Catalog: gợi ý giá vốn và ghép món

- [x] 5.1 Import `RecipesModule` vào catalog. Thêm `GET /products/:id/recipe-cost?date=` và `GET /products/recipe-costs?date=` (đặt trước route `:id`), cả hai chỉ admin. Kiểm tra: test DB trong `recipes.spec.ts` gọi hai hàm service với dữ liệu scenario "Món dùng nước sốt" ra 20.650 và map có đúng `productId`
- [x] 5.2 `CatalogService.merge`: trong transaction, chuyển công thức của món bị ghép sang món giữ lại nếu món giữ lại chưa có, ngược lại xoá. Kiểm tra: thêm vào `apps/api/src/catalog/soft-delete.spec.ts` hai scenario "Ghép món có công thức vào món chưa có" và "Cả hai món đều có công thức"
- [x] 5.3 `Products.tsx`: trong hộp thoại món, admin thấy dòng "Giá vốn theo công thức: X đ · lãi thực Y đ (Z%)", hiện dạng cảnh báo khi lãi thực < lãi giá Lẻ hiện tại. Form thêm giá ở chế độ "Giá vốn" tự điền giá vốn theo công thức tại `effectiveFrom` khi ô còn trống. Màn nhập giá theo ngày hiện placeholder giá vốn theo công thức. Kiểm tra trên app (`pnpm dev:db`, `pnpm dev:api`, `pnpm dev:web`): scenario "Điền sẵn giá vốn" lưu ra lãi 14.350đ; scenario "Gợi ý không tự lưu" không tạo mức giá

## 6. Danh sách đi chợ

- [x] 6.1 `PrepController`: thêm `GET /prep/:date/shopping` (cùng điều kiện đơn với `GET /prep/:date`, gom qty theo món, gọi `expandDemand`, admin có `lineCost`/`totalCost`/`missingCost` theo giá tại ngày). Import `RecipesModule` vào `PrepModule`. Kiểm tra: test DB `apps/api/src/prep/shopping.spec.ts` phủ "Ngày có hai món dùng chung nước sốt", "Đơn huỷ không tính", "Thiếu giá một nguyên liệu"
- [x] 6.2 `Prep.tsx`: thêm khối "Đi chợ" (query `['prep', day, 'shopping']`) với ba nhóm "Nguyên liệu cần mua", "Bán thành phẩm cần làm", "Chưa có công thức", ẩn nhóm rỗng, cột tiền và tổng chỉ cho admin, in cùng "In A4". Kiểm tra trên app: mở Soạn hàng một ngày có đơn và công thức thì thấy đủ ba nhóm; bấm "In A4" thấy khối Đi chợ trong bản xem trước; đăng nhập `entry` không thấy tiền

## 7. Web: trang Công thức và realtime

- [x] 7.1 `apps/web/src/api.ts`: `TOPIC_KEYS.catalog` thêm `ingredients`, `ingredient`, `recipe`, `prep`. Kiểm tra trên app: mở Soạn hàng ở máy (tab) B, thêm giá "Chân gà" ở tab A, thì khối Đi chợ ở tab B tự cập nhật tiền
- [x] 7.2 Tạo `apps/web/src/pages/Recipes.tsx` và mục `NAV` "Công thức" (`roles: ['entry']`): tab "Món" (đánh dấu món chưa có công thức) và tab "Nguyên liệu" (thêm, sửa, xoá, lịch sử giá, thêm giá; chỉ admin). Thêm cảnh báo khi đổi đơn vị nguyên liệu đã có giá hoặc đã nằm trong công thức. Kiểm tra trên app: tạo "Chân gà" (kg, 80.000đ), "Sả", và "Nước sốt tắc" (bán thành phẩm); xoá "Sả" khi đang dùng thì thấy lỗi liệt kê món
- [x] 7.3 Hộp thoại công thức (dùng cho món và bán thành phẩm): sản lượng mẻ, dòng nguyên liệu (Autocomplete và tạo nhanh nguyên liệu), ba ô text sơ chế/chế biến/nấu, thành tiền từng dòng và giá vốn một đơn vị cho admin, "Chưa tính được giá vốn, thiếu giá: …" khi thiếu, chế độ chỉ xem cho `entry`. Kiểm tra trên app: scenario "Admin sửa công thức" (2 kg → 2,2 kg thì giá vốn đổi) và "Thiếu giá trên hộp thoại"

## 8. Kiểm tra tích hợp

- [x] 8.1 Chạy `pnpm test` và `openspec validate add-recipes --strict` đều xanh. Trên app, đi trọn một luồng: nhập công thức nước sốt + 2 món → tạo đơn ngày mai → Soạn hàng ngày mai thấy danh sách đi chợ đúng → thêm giá món mới theo gợi ý giá vốn → báo cáo và tổng đơn cũ không đổi
