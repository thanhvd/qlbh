# Proposal

## Why

Công thức từng món (nguyên liệu, định lượng, cách sơ chế, chế biến, nấu) hiện chỉ nằm trong đầu người làm hoặc sổ tay. Vì vậy không biết giá vốn thực của món khi giá chợ thay đổi, và mỗi ngày phải nhẩm tay xem cần mua bao nhiêu nguyên liệu cho số đơn đã nhận. Màn Soạn hàng đã có tổng số lượng từng món theo ngày, nên khi có định lượng thì tính được ngay danh sách đi chợ.

## What Changes

- Thêm danh mục **nguyên liệu** gồm hai loại: nguyên liệu thô (chân gà, sả, tắc…) và **bán thành phẩm** (nước sốt dùng chung cho nhiều món). Mỗi nguyên liệu có một đơn vị.
- Thêm **giá nguyên liệu thô theo ngày áp dụng**, cùng cách làm với bảng giá món: chỉ thêm dòng khi giá đổi, tra giá hiệu lực tại một ngày, xoá mềm.
- Thêm **công thức** cho món và cho bán thành phẩm, tính theo mẻ ("1 mẻ ra N đơn vị"). Công thức gồm các dòng nguyên liệu kèm số lượng và ba phần mô tả: sơ chế, chế biến, nấu. Công thức được **lồng** (bán thành phẩm dùng trong công thức khác). Hệ thống chặn công thức tham chiếu vòng tròn.
- Tính **giá vốn theo công thức** của một món tại một ngày, bung đệ quy qua bán thành phẩm. Khi thiếu giá nguyên liệu, hệ thống báo "không tính được" kèm tên nguyên liệu thiếu, không coi là 0đ.
- Màn món: khi thêm giá, **gợi ý giá vốn** lấy từ công thức, và **cảnh báo** khi lãi thực theo công thức thấp hơn lãi đang dùng. Lãi đã chốt trong đơn và báo cáo **không đổi**.
- Màn Soạn hàng: thêm **danh sách đi chợ** của ngày. Hệ thống lấy tổng số lượng từng món nhân với công thức, bung bán thành phẩm xuống nguyên liệu thô rồi cộng dồn. Danh sách kèm số bán thành phẩm cần làm và các món chưa có công thức. Chỉ admin thấy tiền.
- Ghép món: công thức của món bị ghép chuyển sang món giữ lại nếu món giữ lại chưa có công thức, ngược lại thì bị xoá.

Ngoài phạm vi: tồn kho và trừ kho, quy đổi đơn vị (g ↔ kg), nhiều phiên bản công thức, ảnh hoặc từng bước có thời gian, làm tròn theo quy cách mua (bao, gói), dùng giá vốn theo công thức để tính lãi của đơn.

## Capabilities

### New Capabilities
- `recipes`: Danh mục nguyên liệu (thô và bán thành phẩm), giá nguyên liệu theo ngày áp dụng, công thức lồng của món và bán thành phẩm, tính giá vốn theo công thức và bung nhu cầu xuống nguyên liệu thô.

### Modified Capabilities
- `catalog`: Thêm gợi ý giá vốn và cảnh báo lãi thực theo công thức trên màn món. Ghép món xử lý công thức của món bị ghép.
- `prep`: Thêm danh sách đi chợ theo ngày.
- `realtime`: Thay đổi nguyên liệu, giá nguyên liệu và công thức phát `catalog`. Web làm mới thêm các truy vấn nguyên liệu, công thức và soạn hàng.
- `audit`: Ghi nhật ký thao tác nguyên liệu, giá nguyên liệu và công thức.

## Impact

- **DB (Prisma + migration)**: bảng mới `Ingredient`, `IngredientPrice`, `Recipe`, `RecipeLine`. `Product` có thêm quan hệ tới `Recipe`.
- **API**: module mới `apps/api/src/recipes/` (nguyên liệu, giá, công thức). Thêm `GET /products/:id/recipe-cost` trong `catalog`. Thêm `GET /prep/:date/shopping` trong `prep`. Sửa `CatalogService.merge`.
- **Shared** (`packages/shared`): hàm thuần tra giá nguyên liệu, tính giá vốn đệ quy, bung nhu cầu và phát hiện vòng tròn, có test vitest.
- **Web**: trang mới "Công thức" (tab Món / Nguyên liệu, hộp thoại sửa công thức), dòng giá vốn gợi ý và cảnh báo trong hộp thoại món, phần "Đi chợ" ở màn Soạn hàng, cập nhật bảng invalidate realtime.
- Ẩn tiền với người không phải admin dựa vào bộ lọc khoá `cost`/`profit` hiện có. Mọi khoá tiền mới MUST chứa `cost`.
