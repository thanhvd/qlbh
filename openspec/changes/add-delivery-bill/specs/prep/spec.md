## MODIFIED Requirements

### Requirement: Danh sách giao theo tuyến
Màn hình Soạn hàng SHALL liệt kê các đơn không huỷ của ngày, nhóm theo phương án xếp ship nếu có: theo lượt ship của ngày (thứ tự lượt), trong mỗi lượt theo người ship theo thứ tự ưu tiên với tiêu đề gồm tên và lượt riêng của người đó, trong mỗi người theo thứ tự giao; đơn "Tự lấy" vào nhóm "Tự lấy"; đơn chưa có trong phương án vào nhóm "Chưa xếp ship" (sắp theo ca, mã tòa, phòng). Mỗi dòng MUST hiện nhãn tuyến đầy đủ dạng "Thành (1.2)", mã đơn, ca, tòa/phòng, khách, tóm tắt món, ghi chú, tổng tiền và "Đã thu" hoặc "Thu tiền".

#### Scenario: Ngày chưa xếp ship
- **WHEN** ngày chưa có phương án xếp ship
- **THEN** mọi đơn giao nằm trong nhóm "Chưa xếp ship" và đơn tự lấy nằm trong nhóm "Tự lấy"

#### Scenario: Người ship theo ưu tiên và lượt riêng
- **WHEN** lượt ship 6h–6h15 có Lâm (ưu tiên 2, lượt riêng 1) và Thành (ưu tiên 1, lượt riêng 1), lượt 7h chỉ có Thành (lượt riêng 2)
- **THEN** lượt 6h–6h15 hiện nhóm Thành · lượt 1 trước nhóm Lâm · lượt 1, lượt 7h hiện nhóm Thành · lượt 2
- **AND** các dòng của Thành ở lượt 7h có nhãn "Thành (2.1)", "Thành (2.2)", …

## REMOVED Requirements

### Requirement: In A4 và nhãn túi
**Reason**: Doc §7 ② và §8 thay nhãn túi do trình duyệt in bằng bill giao hàng PDF theo mẫu (mã đơn, nhãn viết tắt, QR, chân bill, bill trống).
**Migration**: Dùng nút "In bill" / "In bill mới/đã sửa" (requirement "In A4 và bill giao hàng" và capability `delivery-bill`); nút "In A4" giữ nguyên.

## ADDED Requirements


### Requirement: In A4 và bill giao hàng
Màn hình Soạn hàng SHALL có nút "In A4" in trang hiện tại, nút "In bill" mở PDF bill giao hàng của cả ngày và nút "In bill mới/đã sửa" mở PDF chỉ gồm đơn mới hoặc đã sửa từ lần in trước (capability `delivery-bill`). Nút "In nhãn túi" không còn. Hai nút in bill MUST bị vô hiệu khi ngày không có đơn không huỷ.

#### Scenario: In bill cho 12 đơn
- **WHEN** ngày có 12 đơn không huỷ và người dùng bấm "In bill"
- **THEN** trình duyệt mở PDF 2 trang A4 gồm 12 bill và 8 bill trống

#### Scenario: Ngày không có đơn
- **WHEN** ngày đang xem không có đơn không huỷ
- **THEN** nút "In bill" và "In bill mới/đã sửa" bị vô hiệu
