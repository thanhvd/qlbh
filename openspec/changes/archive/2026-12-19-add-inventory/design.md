# Design

## Context

- `add-recipes` (làm trước change này) đã có `Ingredient` (`raw`/`semi`, xoá mềm), `Recipe` (`yieldQty`, chủ sở hữu là `productId` hoặc `ingredientId`), `RecipeLine`. Khoá mặt hàng dùng chung: `productKey(id)` = `product:<id>`, `semiKey(id)` = `ingredient:<id>` trong `packages/shared/src/recipe.ts`.
- `GET /prep/:date` (`apps/api/src/prep/prep.controller.ts`) gom số lượng theo món từ đơn chưa xoá, không `cancelled`. Kho dùng đúng điều kiện này làm "đã bán".
- `HideProfitInterceptor` xoá mọi khoá khớp `/profit|cost/i` với người không phải admin.
- Mẫu xoá mềm + audit trong transaction đã có ở `CatalogService` và `RecipesService`. Test: API dùng jest chạm DB dev, shared dùng vitest.

## Goals / Non-Goals

**Goals:**
- Một hàm thuần duy nhất mô phỏng kho theo ngày (FEFO), dùng cho màn Kho, cảnh báo, kiểm kê (tính lệch) và cột Tồn ở Soạn hàng.
- Không lưu con số tồn nào. Sửa đơn, phiếu hay ghép món đều không cần đồng bộ.

**Non-Goals:**
- Snapshot hay checkpoint tồn để tăng tốc. Quy mô hiện tại là vài chục mặt hàng, vài phiếu mỗi ngày.
- Khoá phiếu kho theo `ClosedDay`.

## Decisions

### 1. Dữ liệu: 2 bảng, phiếu kho đồng thời là lô

```
StockEntry  id, kind('in'|'produce'|'discard'|'count'), date(Date),
            productId?, ingredientId?          -- đúng một, CHECK viết tay trong migration
            lotId? -> StockEntry               -- chỉ discard/count; lô = phiếu in/produce
            qty Decimal(10,3)                  -- in/produce: số ban đầu; discard: số huỷ; count: số đếm
            mfgDate?(Date), expDate?(Date)     -- chỉ in/produce
            unitCost Int?                      -- chỉ in; tên có "cost" để tự ẩn
            reason?('expired'|'damaged'|'other') -- discard, và count sinh ra từ "Huỷ cả lô"
            note?, createdById?, createdAt, deletedAt?
            @@index([productId]), @@index([ingredientId]), @@index([lotId])
StockUsage  id, entryId -> StockEntry (Cascade), ingredientId, qty Decimal(10,3)
Product.shelfLifeDays Int?, Ingredient.shelfLifeDays Int?
```

- Lô không có bảng riêng. Lô chính là phiếu `in`/`produce`. Phương án tách `Lot` + `Movement` không được chọn vì mọi lô đều sinh ra từ đúng một phiếu, nên thêm bảng chỉ thêm join.
- "Huỷ cả lô" lưu thành `count` với `qty = 0` kèm `reason`. Không lưu `discard` với số còn tính lúc bấm, vì số đó sẽ sai nếu đơn trước đó bị sửa (xem spec "Huỷ cả lô rồi đơn cũ bị xoá"). Lịch sử hiển thị `count` có `reason` là "Huỷ cả lô".
- `count` lưu số đếm tuyệt đối, không lưu phần lệch, cùng lý do. Phần lệch chỉ tính ra để trả trong response.
- `discard`/`count` mang `productId`/`ingredientId` giống lô của nó, để lọc theo mặt hàng không cần join.

### 2. Mô phỏng kho: hàm thuần `packages/shared/src/stock.ts`

```
simulateStock(input: {
  lots:    { id, key, date, mfgDate, expDate|null, qty }[]
  adjusts: { lotId, date, kind: 'discard'|'count', qty }[]
  outs:    { key, date, qty }[]        -- bán (theo món, ngày) + trừ khi nấu (theo nguyên liệu, ngày)
}, until: string, opts?: { inflowOnlyOn?: string })
  -> Map<key, { lots: { id, remaining }[], deficit }>
```

Mỗi mặt hàng, lần lượt từng ngày có sự kiện tới `until`:
1. Thêm các lô có `date` = ngày đó.
2. `need` = phần thiếu mang sang + tổng `outs` của ngày. Trừ lần lượt vào các lô có `mfgDate ≤ ngày`, `expDate` trống hoặc ≥ ngày, còn hàng, sắp theo (`expDate` trống cuối, `mfgDate`, `id`). Phần chưa trừ được thành `deficit`.
3. Áp `discard` (trừ, không xuống dưới 0) rồi `count` (gán số còn) của ngày đó.

- Phần thiếu được gộp vào lượng ra của ngày kế tiếp, nên các lô vào sau sẽ tự bù (spec "Ghi nấu muộn bù phần thiếu").
- Cột Tồn ở Soạn hàng ngày D: chạy tới D−1, cộng thêm bước 1 của ngày D (`inflowOnlyOn = D`). Sau đó lấy tổng số còn của các lô có `expDate` trống hoặc ≥ D, trừ `deficit`.
- Đặt ở `shared` để test bằng vitest không cần DB, giống `recipe.ts`.
- Không chọn phân bổ một lần (tổng ra trừ vào lô theo HSD, không đi theo ngày). Cách đó cho đơn ngày 10/12 lấy từ lô nấu ngày 14/12 và bỏ qua được quy tắc lô hết hạn.

### 3. Nạp dữ liệu: `InventoryService.load(until)`

- Bốn query: phiếu chưa xoá có `date ≤ until`, `StockUsage` của các phiếu nấu đó, `orderItem.groupBy(['productId', order.date])` lấy tổng `qty` (đơn chưa xoá, không `cancelled`, `date ≤ until`, chỉ món đang theo dõi), và tên, đơn vị, loại mặt hàng. Prisma `groupBy` không group được theo cột của quan hệ, nên dòng đơn dùng `$queryRaw` (JOIN `Order`, GROUP BY `productId`, `date`).
- Mặt hàng đang theo dõi = có ít nhất một phiếu chưa xoá. Lượng ra của mặt hàng chưa theo dõi bị bỏ trước khi mô phỏng.
- `// ponytail: tính lại toàn bộ lịch sử mỗi request; chậm thì thêm checkpoint theo lần kiểm kê gần nhất.`

### 4. API: module `apps/api/src/inventory/`

| Endpoint | Quyền |
|---|---|
| `GET /stock?date=`, `GET /stock/items/:key?date=`, `GET /stock/alerts?date=` | admin, entry |
| `GET /stock/usage-preview?key=&qty=` | admin, entry |
| `POST /stock/entries`, `PATCH /stock/entries/:id` | admin, entry |
| `DELETE /stock/entries/:id` | admin |

- `POST` nhận một DTO có `kind`. `discard` có cờ `all: true` để lưu thành `count` `qty = 0` (quyết định 1). Không có `usages` thì server tính từ công thức (`RecipeLine × qty ÷ yieldQty`, làm tròn 3 chữ số), cùng hàm với `usage-preview`.
- Kiểm tra lúc ghi: mặt hàng tồn tại, chưa xoá; `produce` không cho nguyên liệu thô; `lotId` trỏ tới lô chưa xoá cùng mặt hàng; `expDate ≥ mfgDate`. Response của `count` có `diff` (số đếm − số tính tới cuối ngày đó, phiếu count đang ghi chưa tính).
- Ghi, sửa, xoá chạy trong transaction kèm audit, rồi phát `inventory`.
- `InventoryService` được export cho `PrepModule` dùng: `availableFor(date, productIds) → Map<productId, number | null>`.
- `shelfLifeDays` thêm vào DTO `PATCH /products/:id` (catalog) và `PATCH /ingredients/:id` (recipes): `@IsOptional() @IsInt() @Min(0)`, chấp nhận `null` để xoá.

### 5. Web

- Trang mới `apps/web/src/pages/Stock.tsx`, mục `NAV` "Kho" (`roles: ['entry']`). Gồm khối cảnh báo, bảng tồn có bộ lọc loại, ngăn chi tiết mặt hàng (lô và phiếu), và hộp thoại Nhập / Nấu / Kiểm kê / Huỷ dùng chung một form theo `kind`. Hộp thoại Nấu gọi `usage-preview` khi đổi mặt hàng hoặc số lượng, rồi cho sửa các dòng.
- Query keys đều bắt đầu bằng `stock`: `['stock', date]`, `['stock', 'item', key, date]`, `['stock', 'alerts', date]`. `TOPIC_KEYS`: `inventory → stock, prep`; `orders` và `catalog` thêm `stock`.
- `Prep.tsx`: hai cột lấy thẳng `stock`/`toMake` từ `GET /prep/:date`, không thêm query.
- Ô "Hạn dùng (ngày)" thêm vào hộp thoại món (`Products.tsx`) và hộp thoại nguyên liệu (`Recipes.tsx`).

## Risks / Trade-offs

- [FEFO là ước tính. Nhân viên lấy nhầm lô mới thì số còn từng lô lệch] → Người dùng đã chấp nhận. Kiểm kê theo lô sửa lệch, khối cảnh báo nhắc lô cũ.
- [Ghi phiếu muộn, ví dụ quên ghi nấu, làm hiện tồn âm và phần thiếu] → Hiện màu đỏ, không chặn. Ghi bù với đúng ngày thì tự hết, vì tồn luôn được tính lại.
- [Một mặt hàng một đơn vị: công thức tính bằng kg mà nhập bằng con thì sai số] → Dùng chung đơn vị của `Ingredient` cho công thức và phiếu kho. Form hiện đơn vị cạnh ô số lượng.
- [Đổi `yieldQty` hoặc dòng công thức không đổi các mẻ cũ] → Đúng như thiết kế (chụp lại lượng trừ). Muốn sửa mẻ cũ thì sửa danh sách trừ trên phiếu.
- [`add-recipes` chưa xong. Đang làm song song, code chưa commit] → Chỉ bắt đầu apply change này sau khi `add-recipes` được archive. Task 1.1 kiểm tra điều kiện này.
- [Bộ lọc tiền dựa vào tên khoá] → Test API vai trò `entry`: không có khoá `unitCost` trong `GET /stock/items/:key`.

## Migration Plan

1. Migration Prisma: tạo `StockEntry`, `StockUsage`, CHECK đúng một trong `productId`/`ingredientId`, thêm `shelfLifeDays` cho `Product` và `Ingredient`. Chỉ thêm, không đụng dữ liệu cũ, không cần backfill.
2. Deploy như thường lệ (`infra/deploy.sh`). Rollback: deploy lại bản trước. Bảng và cột mới để thừa cũng không ảnh hưởng gì.
3. Bắt đầu dùng: đặt hạn dùng mặc định cho các món, rồi kiểm kê ban đầu bằng phiếu "Nhập" (không giá) cho hàng đang có trong tủ.
