# Design

## Context

- Bảng giá món đã có mẫu "áp dụng từ ngày" + xoá mềm: `Price` (Prisma), tra giá bằng `resolvePrice` trong `packages/shared/src/money.ts`, ghi qua `CatalogService` (`apps/api/src/catalog/`).
- `HideProfitInterceptor` (`apps/api/src/common/hide-profit.interceptor.ts`) xoá mọi khoá khớp `/profit|cost/i` khỏi response gửi người không phải admin.
- `GET /prep/:date` (`apps/api/src/prep/prep.controller.ts`) đã gom số lượng theo món cho các đơn chưa xoá và không `cancelled`.
- Web: `TOPIC_KEYS` trong `apps/web/src/api.ts` quyết định truy vấn nào bị invalidate. Màn Soạn hàng dùng key `['prep', day]`. Menu nằm ở mảng `NAV` trong `apps/web/src/App.tsx`.
- Test: API dùng jest chạm DB dev (mẫu `catalog/sub-unit.spec.ts`), shared dùng vitest.

## Goals / Non-Goals

**Goals:**
- Một nơi duy nhất tính giá vốn và bung nhu cầu (hàm thuần trong `shared`), dùng cho công thức, gợi ý giá món và danh sách đi chợ.
- Không đổi dữ liệu đơn, báo cáo hay cách tính lãi hiện có.

**Non-Goals:**
- Cache hoặc lưu sẵn giá vốn (snapshot). Lúc nào cần thì tính lại.
- Giới hạn độ sâu lồng hay tối ưu cho hàng nghìn nguyên liệu. Quy mô hiện tại là vài chục món.

## Decisions

### 1. Mô hình dữ liệu: 4 bảng, công thức có hai chủ sở hữu loại trừ nhau

```
Ingredient      id, name, unit, kind('raw'|'semi'), note?, deletedAt?
IngredientPrice id, ingredientId, effectiveFrom(Date), unitCost(Int), createdById, createdAt, deletedAt?
Recipe          id, productId? @unique, ingredientId? @unique, yieldQty Decimal(10,3),
                prepNote?, processNote?, cookNote?, updatedAt
RecipeLine      id, recipeId (onDelete Cascade), ingredientId, qty Decimal(10,3), sortOrder
```

- `Recipe` có `productId` hoặc `ingredientId`, đúng một trong hai. Ràng buộc bằng `CHECK (("productId" IS NULL) <> ("ingredientId" IS NULL))` viết tay trong migration SQL. Cách này gọn hơn hai bảng công thức riêng (`ProductRecipe`/`SemiRecipe`) vốn có cấu trúc giống hệt nhau.
- Công thức không có xoá mềm. Lưu là xoá các dòng rồi tạo lại trong một transaction. Lịch sử thay đổi nằm ở audit (`before`/`after`), đủ cho nhu cầu "xem đã sửa gì".
- Giá nguyên liệu tên khoá là `unitCost` (không phải `price`) để `HideProfitInterceptor` tự ẩn với nhân viên. Mọi khoá tiền mới đều chứa `cost`: `unitCost`, `lineCost`, `totalCost`, `missingCost`. Nhờ vậy không cần sửa bộ lọc.
- Số lượng và sản lượng dùng `Decimal(10,3)`, giống `OrderItem.qty` và `subUnitFactor`.
- Tính toán dùng số thực (JS number). Làm tròn đồng chỉ ở kết quả trả ra, lượng nguyên liệu làm tròn 3 chữ số.
- Giá vốn tính từ giá nguyên liệu tại ngày D. Không dùng `effectiveFrom` cho công thức. Công thức chỉ có bản hiện tại, nên giá vốn tại ngày quá khứ = công thức hiện tại × giá nguyên liệu tại ngày đó. Đây là điều chấp nhận được vì giá vốn chỉ để gợi ý.

### 2. Logic tính toán là hàm thuần trong `packages/shared/src/recipe.ts`

```
resolveIngredientCost(prices, ingredientId, date) -> number | null   // cùng logic resolvePrice
recipeUnitCost(graph, owner, date) -> { cost: number|null, missing: string[], lines: [...] }
expandDemand(graph, demands: {owner, qty}[]) -> { raw: Map, semi: Map, noRecipe: [...] }
findCycle(graph, ingredientId, newLines) -> string[] | null           // trả chuỗi tên để báo lỗi
```

- `graph` là dữ liệu đã nạp sẵn: mọi công thức, dòng, nguyên liệu chưa xoá, giá chưa xoá. Quy mô nhỏ nên mỗi request nạp một lần (3–4 query) rồi tính trong bộ nhớ, tránh N+1 khi đệ quy.
- Đệ quy có memo theo bán thành phẩm trong một lần tính. `findCycle` là DFS trên đồ thị semi → semi sau khi thay các dòng mới. Hàm tính cũng giữ một tập "đang thăm" để phòng dữ liệu vòng tròn lọt qua (ví dụ ghi DB tay): gặp vòng thì coi như thiếu dữ liệu, không lặp vô hạn.
- Đặt ở `shared` để test bằng vitest không cần DB, và để web có thể dùng lại nếu cần tính thử trên form. Hiện web chỉ đọc kết quả từ API.
- Cân nhắc phương án tính bằng recursive CTE trong Postgres. Không chọn vì khó test, khó trả "danh sách thiếu", và logic giá hiệu lực đã nằm ở TS.

### 3. API: module mới `apps/api/src/recipes/`

| Endpoint | Quyền |
|---|---|
| `GET /ingredients?date=` (kèm `unitCost` hiệu lực), `GET /ingredients/:id` (kèm lịch sử giá) | admin, entry |
| `POST /ingredients`, `PATCH /ingredients/:id`, `DELETE /ingredients/:id` | admin |
| `POST /ingredients/:id/prices`, `DELETE /ingredients/prices/:priceId` | admin |
| `GET /products/:id/recipe?date=`, `GET /ingredients/:id/recipe?date=` | admin, entry |
| `PUT`/`DELETE` hai đường dẫn trên | admin |
| `GET /products/:id/recipe-cost?date=` | admin (khai trong `catalog`, gọi `RecipesService`) |
| `GET /prep/:date/shopping` | admin, entry (khai trong `PrepController`, gọi `RecipesService`) |

- `RecipesService` được export từ `RecipesModule` cho `CatalogModule` và `PrepModule` dùng.
- `GET /products/:id/recipe` với món chưa có công thức trả `null` (200), không trả 404. Web hiển thị "Chưa có công thức".
- Ghép món: trong transaction `CatalogService.merge`, nếu món giữ lại chưa có `Recipe` thì `update productId → keepId`, ngược lại `delete` công thức của món bị ghép. Chỉ thêm khoảng hai dòng code.

### 4. Web

- Trang mới `apps/web/src/pages/Recipes.tsx`, mục menu "Công thức" (`roles: ['entry']`, giống "Món & bảng giá"). Trang có hai tab. Hộp thoại công thức dùng Autocomplete chọn nguyên liệu và tạo nhanh nguyên liệu mới ngay trong hộp thoại. Quyền admin hay chỉ xem dựa vào `me.roles` như các trang khác.
- Query keys: `['ingredients', date]`, `['ingredient', id]`, `['recipe', owner, id]`, `['prep', day, 'shopping']`. Key cuối nằm dưới tiền tố `prep` nên chủ đề `orders` (đã invalidate `prep`) tự làm mới danh sách đi chợ. Chủ đề `catalog` thêm `ingredients`, `ingredient`, `recipe`, `prep`.
- Hộp thoại món (`Products.tsx`): một `useQuery` lấy `recipe-cost` cho hôm nay (dòng cảnh báo) và cho `effectiveFrom` của form thêm giá (điền sẵn). Màn nhập giá hàng loạt cần giá vốn của mọi món cùng lúc, nên thêm `GET /products/recipe-costs?date=` trả map `productId → cost` (một lần nạp graph, không gọi N lần `recipe-cost`). Endpoint này khai trong `catalog`, chỉ admin.
- Phần "Đi chợ" trên `Prep.tsx` là một khối bảng bên dưới bảng món, không có class `no-print`, nên "In A4" in luôn phần này.

## Risks / Trade-offs

- [Giá vốn tại ngày quá khứ dùng công thức hiện tại, không phải công thức lúc đó] → Chấp nhận, vì giá vốn chỉ để gợi ý. Ghi rõ trong tooltip "theo công thức hiện tại". Nếu sau này cần thì thêm `effectiveFrom` cho `Recipe`.
- [Một nguyên liệu một đơn vị: người nhập phải tự quy về một đơn vị, ví dụ tỏi tính bằng kg chứ không tính bằng tép] → Ô số lượng nhận số thập phân 3 chữ số. Quy đổi đơn vị để change sau.
- [Đổi đơn vị của nguyên liệu khi đã có giá và công thức sẽ làm số cũ sai nghĩa] → Hộp thoại sửa nguyên liệu cảnh báo khi đổi đơn vị mà nguyên liệu đã có giá hoặc nằm trong công thức. Không chặn, giống cách đổi đơn vị món hiện nay.
- [Bộ lọc tiền dựa vào tên khoá: đặt nhầm tên kiểu `price` thì nhân viên thấy giá] → Test API cho vai trò `entry` khẳng định không có khoá tiền trong `GET /ingredients`, `GET .../recipe`, `GET /prep/:date/shopping`.
- [Tính lại toàn bộ đồ thị mỗi request] → Vài chục món, vài trăm dòng thì không đáng kể. `ponytail:` comment ở chỗ nạp graph, nếu chậm thì cache theo phiên bản `catalog`.

## Migration Plan

1. Migration Prisma tạo 4 bảng + CHECK constraint. Chỉ thêm bảng, không đụng dữ liệu cũ.
2. Deploy như thường lệ (`infra/deploy.sh`). Rollback: deploy lại bản trước. Các bảng mới thừa lại không ảnh hưởng gì. Muốn sạch thì drop 4 bảng.
3. Không cần backfill. Công thức được nhập dần qua màn hình.
