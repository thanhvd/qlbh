## MODIFIED Requirements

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
Hệ thống SHALL ghi: `location` `put` và `slot` `put` (`entityId` "*", `after` = danh sách gửi lên); `shipper` `create`/`update` (`after` = người ship); `shipperAvailability` `put` (`entityId` = "id|ngày", `after` = dữ liệu gửi lên); `setting` `dispatch` `update` (`before`/`after` = tham số); `user` `create`/`update` (`after` = tên, SĐT, vai trò, hoạt động — MUST NOT chứa PIN hay hash PIN); `closedDay` `close`/`reopen`; `customer` `create`, `update` (`before`/`after`), `merge` (`entityId` = id khách bị gộp, `before` = khách bị gộp, `after` = `{keepId, orderIds}` với `orderIds` là danh sách id đơn đã chuyển sang khách giữ lại); `dispatch` (`entityId` = ngày) `move` (`after` = đơn, người ship, vị trí), `unpin` (`after` = `{orderId}`), `finalize`. Các thao tác sau hiện KHÔNG được ghi: đăng nhập/đăng xuất/đổi PIN, xoá tòa, chạy "Xếp lại", tick soạn hàng.

#### Scenario: Đổi PIN người dùng qua quản trị
- **WHEN** admin đặt PIN mới cho người dùng 3
- **THEN** bản ghi `user`/`3`/`update` không chứa PIN

#### Scenario: Kéo-thả đơn sang người ship khác
- **WHEN** admin kéo đơn 20 sang người ship 2 trong ngày 2026-11-20
- **THEN** có bản ghi `dispatch`/`2026-11-20`/`move` với `after` chứa `orderId` 20 và `shipperId` 2

#### Scenario: Ghép khách ghi các đơn đã chuyển
- **WHEN** admin ghép khách 9 (có đơn 40, 41) vào khách 4
- **THEN** bản ghi `customer`/`9`/`merge` có `after` = `{keepId: 4, orderIds: [40, 41]}`
