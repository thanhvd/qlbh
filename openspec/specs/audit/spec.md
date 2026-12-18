# audit Specification

## Purpose
Ghi nhật ký thay đổi (ai, lúc nào, đối tượng nào, hành động gì, dữ liệu trước/sau) cho các thao tác ghi quan trọng, và cho admin tra cứu nhật ký qua API.

## Requirements

### Requirement: Cấu trúc bản ghi nhật ký
Mỗi bản ghi SHALL gồm `at` (thời điểm, mặc định lúc ghi), `userId` (người thực hiện), `entity` (loại đối tượng), `entityId` (chuỗi), `action`, `before` và `after` (JSON). Giá trị `before`/`after` MUST được tuần tự hoá qua JSON (ví dụ ngày thành chuỗi ISO); giá trị rỗng/không có MUST được lưu là SQL NULL. Bảng có chỉ mục theo (`entity`, `entityId`).

#### Scenario: Hành động không có dữ liệu trước/sau
- **WHEN** admin chốt sổ ngày 2026-11-20
- **THEN** có bản ghi `entity` "closedDay", `entityId` "2026-11-20", `action` "close", `before` và `after` là NULL

### Requirement: Ghi nhật ký trong transaction khi có thể
Dịch vụ nhật ký SHALL nhận tuỳ chọn transaction client; khi thao tác nghiệp vụ chạy trong transaction và truyền client đó, bản ghi nhật ký MUST được ghi cùng transaction (thao tác lỗi thì nhật ký cũng không còn). Hiện ghi trong transaction: tạo đơn, sửa đơn, nhắc/bỏ nhắc nợ, thêm giá, xoá giá, áp lại giá cho dòng đơn, ghép món, ghép khách, "Xếp lại", nhập Google Sheet. Các thao tác khác ghi nhật ký sau khi thao tác chính đã lưu.

#### Scenario: Tạo đơn lỗi giữa chừng
- **WHEN** tạo đơn thất bại trong transaction
- **THEN** không có bản ghi nhật ký `order`/`create` cho đơn đó

#### Scenario: Ghép khách lỗi giữa chừng
- **WHEN** ghép khách thất bại trong transaction
- **THEN** không có bản ghi nhật ký `customer`/`merge`, đơn vẫn thuộc khách cũ và khách bị gộp chưa bị xoá mềm

### Requirement: Thao tác đơn hàng được ghi
Hệ thống SHALL ghi nhật ký `entity` "order" với `entityId` là id đơn cho: `create` (`after` = dữ liệu gửi lên), `update` (`before` = đơn kèm dòng món và khách trước khi sửa, `after` = dữ liệu gửi lên), `status` (`before`/`after` chỉ gồm trạng thái giao, đã thu, hình thức, kênh thu, ghi chú nợ), `delete` (`before` = đơn), `remind`/`unremind` (`before` = `{reminderCount}`, `after` = `{delta}`).

#### Scenario: Đánh dấu đã thu
- **WHEN** người dùng đánh dấu đơn 12 đã thu tiền mặt
- **THEN** có bản ghi `order`/`12`/`status` với `before.paid = false` và `after.paid = true`, `after.paymentMethod = "cash"`

### Requirement: Thao tác món, giá và nhập dữ liệu được ghi
Hệ thống SHALL ghi: `product` `create` (`after` = dữ liệu gửi lên), `update` (`before`/`after` = món), `merge` (`entityId` = id món bị gộp, `before` = món bị gộp kèm giá, `after` = `{keepId, orderItemIds}` với `orderItemIds` là danh sách id dòng đơn đã chuyển sang món giữ lại); `price` `create` (`after` = mức giá) và `delete` (`before` = mức giá; mức giá bị xoá mềm nên vẫn tra được theo id); `orderItem` `reprice` với `entityId` là danh sách id dòng ngăn bởi dấu phẩy, `before` = danh sách `{id, orderId, unitPrice, unitProfit}` của từng dòng trước khi đổi và `after` = `{unitPrice, unitProfit}`; `import` `sheet` `commit` với tên file, số lượng đã nhập, các quyết định ghép và số cảnh báo.

#### Scenario: Áp giá mới cho đơn cũ
- **WHEN** admin thêm giá mới và chọn áp lại cho các dòng đơn 5, 6, 7
- **THEN** có bản ghi `price`/`create` và bản ghi `orderItem` với `entityId` "5,6,7", `action` "reprice"

#### Scenario: Nhật ký cập nhật lại giá giữ giá cũ
- **WHEN** dòng đơn 5 (đơn 12) có đơn giá 14.000đ, lãi 5.000đ và admin áp giá mới 15.000đ, lãi 6.000đ cho dòng đó
- **THEN** bản ghi `orderItem`/`reprice` có `before` chứa `{id: 5, orderId: 12, unitPrice: 14000, unitProfit: 5000}` và `after` = `{unitPrice: 15000, unitProfit: 6000}`

#### Scenario: Ghép món ghi các dòng đơn đã chuyển
- **WHEN** admin ghép món 8 (có dòng đơn 30, 31) vào món 3
- **THEN** bản ghi `product`/`8`/`merge` có `after` = `{keepId: 3, orderItemIds: [30, 31]}`

### Requirement: Thao tác cấu hình, khách và xếp ship được ghi
Hệ thống SHALL ghi: `location` `put` và `slot` `put` (`entityId` "*", `after` = danh sách gửi lên); `location` `delete` (`entityId` = mã tòa đã chuẩn hoá, `before` = tòa); `shipper` `create`/`update` (`after` = người ship); `shipperAvailability` `put` (`entityId` = "id|ngày", `after` = dữ liệu gửi lên); `setting` `dispatch` `update` (`before`/`after` = tham số); `user` `create`/`update` (`after` = tên, SĐT, vai trò, hoạt động — MUST NOT chứa PIN hay hash PIN); `closedDay` `close`/`reopen`; `customer` `create`, `update` (`before`/`after`), `merge` (`entityId` = id khách bị gộp, `before` = khách bị gộp, `after` = `{keepId, orderIds}` với `orderIds` là danh sách id đơn đã chuyển sang khách giữ lại); `dispatch` (`entityId` = ngày) `run` ("Xếp lại", `after` = `{version, settings}`), `move` (`after` = đơn, người ship, vị trí), `unpin` (`after` = `{orderId}`), `finalize`. Các thao tác sau hiện KHÔNG được ghi: đăng nhập/đăng xuất/đổi PIN, tick soạn hàng.

#### Scenario: Đổi PIN người dùng qua quản trị
- **WHEN** admin đặt PIN mới cho người dùng 3
- **THEN** bản ghi `user`/`3`/`update` không chứa PIN

#### Scenario: Kéo-thả đơn sang người ship khác
- **WHEN** admin kéo đơn 20 sang người ship 2 trong ngày 2026-11-20
- **THEN** có bản ghi `dispatch`/`2026-11-20`/`move` với `after` chứa `orderId` 20 và `shipperId` 2

#### Scenario: Ghép khách ghi các đơn đã chuyển
- **WHEN** admin ghép khách 9 (có đơn 40, 41) vào khách 4
- **THEN** bản ghi `customer`/`9`/`merge` có `after` = `{keepId: 4, orderIds: [40, 41]}`

#### Scenario: Xoá tòa được ghi
- **WHEN** admin xoá tòa "H32" chưa có đơn
- **THEN** có bản ghi `location`/`H32`/`delete` với `before` là tòa đã xoá

### Requirement: Tra cứu nhật ký
Admin SHALL tra cứu qua `GET /api/config/audit` với lọc tuỳ chọn `entity` và `entityId` (so khớp chính xác); kết quả MUST sắp mới nhất trước và tối đa 200 bản ghi. Người không phải admin MUST nhận 403. Web hiện chưa có màn hình xem nhật ký.

#### Scenario: Xem lịch sử một đơn
- **WHEN** admin gọi `GET /api/config/audit?entity=order&entityId=12`
- **THEN** hệ thống trả các bản ghi của đơn 12, mới nhất trước

#### Scenario: Người nhập đơn xem nhật ký
- **WHEN** người dùng vai trò `entry` gọi `GET /api/config/audit`
- **THEN** hệ thống trả 403

### Requirement: Thao tác nguyên liệu và công thức được ghi
Hệ thống SHALL ghi nhật ký: `ingredient` `create` (`after` = dữ liệu gửi lên), `update` (`before`/`after` = nguyên liệu), `delete` (`before` = nguyên liệu); `ingredientPrice` `create` (`after` = mức giá) và `delete` (`before` = mức giá); `recipe` `save` và `delete` với `entityId` dạng `product:<id>` hoặc `ingredient:<id>`, `before` = công thức cũ kèm các dòng (null nếu chưa có), `after` = công thức mới kèm các dòng (null khi bỏ).

#### Scenario: Sửa công thức
- **WHEN** admin đổi số lượng chân gà trong công thức món 12 từ 2 kg thành 2,2 kg
- **THEN** có bản ghi `recipe`/`product:12`/`save` với `before` chứa dòng chân gà 2 kg và `after` chứa dòng chân gà 2,2 kg

#### Scenario: Xoá giá nguyên liệu
- **WHEN** admin xoá mức giá 90.000đ áp dụng 15/12 của "Chân gà"
- **THEN** có bản ghi `ingredientPrice`/`delete` với `before` là mức giá đó, và mức giá vẫn tra được theo id vì bị xoá mềm

### Requirement: Thao tác phiếu kho được ghi
Hệ thống SHALL ghi nhật ký `entity` "stockEntry" với `entityId` là id phiếu, trong cùng transaction với thao tác: `create` (`after` = phiếu kèm danh sách trừ nếu là phiếu nấu), `update` (`before`/`after` = phiếu kèm danh sách trừ), `delete` (`before` = phiếu, kèm id các phiếu huỷ, kiểm kê bị xoá theo lô).

#### Scenario: Sửa số lượng nấu
- **WHEN** người dùng sửa phiếu nấu 21 từ 30 hộp thành 28 hộp
- **THEN** có bản ghi `stockEntry`/`21`/`update` với `before.qty = 30` và `after.qty = 28`
