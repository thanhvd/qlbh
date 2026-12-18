## MODIFIED Requirements

### Requirement: Đơn gần nhất và ca hay dùng
Hệ thống SHALL trả qua `GET /api/customers/:id/last-order` đơn gần nhất chưa xoá và chưa huỷ của khách (theo ngày rồi id giảm dần) gồm `slotMinutes`, `locationCode`, `room`, `note` và danh sách `{productId, qty}` để "Lặp lại đơn", hoặc `null` nếu chưa có. `defaultSlot` (ca hay dùng) trong danh sách khách SHALL là ca có nhiều đơn chưa xoá, chưa huỷ nhất của khách; hoà thì lấy ca của đơn có ngày giao gần nhất trong các ca hoà; khách chưa có đơn nào có ca thì `null`. `defaultSlot` MUST không sửa tay được. Khi chọn khách trên form đơn chưa có ca, form SHALL tự điền ca hay dùng.

#### Scenario: Khách chưa có đơn
- **WHEN** client gọi `last-order` cho khách chưa có đơn nào
- **THEN** response là `null`

#### Scenario: Ghi nhớ ca hay dùng
- **WHEN** tạo đơn ca 390 cho khách chưa có đơn nào có ca
- **THEN** `defaultSlot` của khách thành 390

#### Scenario: Ca đặt nhiều nhất
- **WHEN** khách có đơn đầu tiên ca 6h, sau đó 5 đơn ca 6h30 và 2 đơn ca 6h
- **THEN** `defaultSlot` của khách là 390 (6h30)

#### Scenario: Hai ca bằng số đơn
- **WHEN** khách có 2 đơn ca 6h (gần nhất ngày 10/12) và 2 đơn ca 7h (gần nhất ngày 12/12)
- **THEN** `defaultSlot` của khách là 420 (7h)

#### Scenario: Đơn huỷ không tính
- **WHEN** khách có 1 đơn ca 6h và 3 đơn ca 7h đã huỷ
- **THEN** `defaultSlot` của khách là 360 (6h)

#### Scenario: Chọn khách trên form đơn
- **WHEN** người nhập chọn khách có ca hay dùng 6h30 trên form đơn mới chưa chọn ca
- **THEN** form điền ca 6h30
