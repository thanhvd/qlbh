# Proposal

## Why

Shop bán hai nhóm hàng. Đồ ăn sáng (bánh đúc, ngô, khoai) nấu theo đơn đặt trước theo ca; ngô, khoai thừa cất tủ lạnh bán hôm sau. Chân gà (sả tắc, sốt Thái) nấu theo mẻ, để tủ lạnh 7–10 ngày, khách đặt bất kỳ lúc nào. Hiện không có chỗ nào ghi trong tủ còn bao nhiêu, lô nào sắp hết hạn, nguyên liệu còn đủ nấu không. Sáng nào cũng phải nhẩm "cần soạn bao nhiêu trừ đi còn bao nhiêu" và dễ để hàng quá hạn. Change `add-recipes` đã có nguyên liệu và công thức, nên giờ ghi được việc nấu và tự trừ nguyên liệu theo công thức.

## What Changes

- Thêm **phiếu kho** cho thành phẩm (món), bán thành phẩm và nguyên liệu thô: **nhập** (mua về, có giá nhập tuỳ chọn), **nấu** (ra một mẻ món hoặc bán thành phẩm), **huỷ** (hỏng, hết hạn) và **kiểm kê** (đặt lại số còn thực tế của một lô).
- Mỗi phiếu nhập hoặc nấu là một **lô** có ngày sản xuất (NSX) và hạn sử dụng (HSD). Món và nguyên liệu có thêm **hạn dùng mặc định (ngày)** để tự điền HSD.
- **Nấu tự trừ nguyên liệu** theo các dòng trực tiếp trong công thức của món hoặc bán thành phẩm (một tầng). Nấu chân gà trừ nước sốt từ tồn bán thành phẩm, không bung xuống nguyên liệu thô. Lượng bị trừ được **chụp lại lúc nấu** và sửa được trước khi lưu.
- **Tồn được tính, không lưu**: lấy phiếu kho, số lượng trong đơn chưa xoá và không huỷ (giống Soạn hàng) và lượng nguyên liệu đã chụp lúc nấu, rồi phân bổ vào lô theo **FEFO**: lô hết hạn sớm nhất trước, bỏ qua lô đã hết hạn. Không ghi đơn nào lấy từ lô nào. Sửa hoặc xoá đơn thì tồn tự đúng.
- Màn hình **Kho**: tồn theo mặt hàng và theo lô, cảnh báo lô **đã hết hạn còn hàng** và lô **sắp hết hạn** (còn ≤ 2 ngày), thao tác nhập, nấu, huỷ lô, kiểm kê. Tồn âm vẫn cho, hiện màu đỏ, không chặn tạo đơn.
- Màn **Soạn hàng** thêm cột **Tồn** (chỉ tính lô còn hạn tới ngày giao) và **Cần nấu thêm** = max(0, cần soạn − tồn).
- Giá nhập lưu riêng trên phiếu nhập, **không** ghi vào bảng giá nguyên liệu của `add-recipes`. Chỉ admin thấy giá nhập.

Ngoài phạm vi: ghi đơn lấy từ lô nào, quy đổi đơn vị, khoá phiếu kho theo ngày chốt sổ, giá trị tồn kho hay hao hụt bằng tiền, dùng giá nhập để tính giá vốn hay lãi, tồn dự kiến theo đơn đặt cho ngày sau.

**Phụ thuộc**: làm sau khi `add-recipes` xong và được archive. Change này dùng lại `Ingredient`, `Recipe`, `RecipeLine` của nó, và các delta `catalog`/`realtime` dưới đây viết trên nội dung đã sửa của `add-recipes`.

## Capabilities

### New Capabilities
- `inventory`: Phiếu kho (nhập, nấu, huỷ, kiểm kê), lô với NSX/HSD và hạn dùng mặc định, trừ nguyên liệu khi nấu, tính tồn theo FEFO, cảnh báo hạn, màn hình Kho.

### Modified Capabilities
- `prep`: Thêm cột Tồn và Cần nấu thêm trên màn Soạn hàng.
- `catalog`: Ghép món chuyển phiếu kho của món bị ghép sang món giữ lại.
- `realtime`: Thêm chủ đề `inventory`. Chủ đề `orders` làm mới thêm truy vấn tồn kho.
- `audit`: Ghi nhật ký thao tác phiếu kho.

## Impact

- **DB (Prisma + migration)**: bảng mới `StockEntry` (phiếu kho, đồng thời là lô) và `StockUsage` (nguyên liệu bị trừ khi nấu). `Product` và `Ingredient` thêm cột `shelfLifeDays`.
- **API**: module mới `apps/api/src/inventory/`. Sửa `GET /prep/:date` để trả tồn và cần nấu thêm. Sửa `CatalogService.merge`. Thêm `shelfLifeDays` vào DTO sửa món và nguyên liệu.
- **Shared** (`packages/shared`): hàm thuần tính tồn theo lô (FEFO), có test vitest.
- **Web**: trang mới "Kho". Thêm hai cột ở `Prep.tsx`. Thêm ô hạn dùng mặc định ở hộp thoại món và nguyên liệu. Thêm chủ đề `inventory` vào `TOPIC_KEYS`.
- Giá nhập đặt tên khoá `unitCost` để `HideProfitInterceptor` tự ẩn với người không phải admin.
