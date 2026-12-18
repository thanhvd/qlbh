## MODIFIED Requirements

### Requirement: Danh sách nợ
Hệ thống SHALL cho người dùng `admin`/`entry` xem danh sách nợ (`GET /debts`), sắp theo ngày giao rồi id, bỏ qua đơn đã xoá và đơn đã huỷ, có thể lọc theo `customerId`. Mặc định danh sách MUST chỉ gồm đơn Còn nợ (chưa thu và (đã giao hoặc ngày giao trước hôm nay)). Tham số `include` (danh sách ngăn bởi dấu phẩy, gồm `paid` và/hoặc `notDelivered`) SHALL thêm vào danh sách mọi đơn Đã thu (dù thu khi giao hay thu nợ sau) và/hoặc mọi đơn Chưa giao. Màn hình Thu nợ SHALL có hai bộ lọc bật/tắt độc lập "Đã thu" và "Chưa giao", mặc định tắt, và cho tìm không dấu theo tên khách, tòa, phòng và mã đơn (xem "Mã đơn ở Thu nợ").

#### Scenario: Lọc mặc định
- **WHEN** gọi `GET /debts` không có tham số
- **THEN** chỉ trả các đơn đang Còn nợ

#### Scenario: Xem cả đơn đã thu nợ
- **WHEN** gọi `GET /debts?include=paid`
- **THEN** kết quả gồm đơn Còn nợ và mọi đơn đã thu, kể cả đơn thu ngay khi giao mà chưa từng được nhắc, nhưng không gồm đơn Chưa giao

#### Scenario: Xem thêm đơn chưa giao
- **WHEN** người dùng bật bộ lọc "Chưa giao" và để tắt "Đã thu" trên màn Thu nợ
- **THEN** danh sách gồm đơn Còn nợ và đơn Chưa giao (chữ xám), không có đơn đã thu

#### Scenario: Đơn huỷ
- **WHEN** gọi `GET /debts?include=paid,notDelivered`
- **THEN** đơn đã huỷ không có trong kết quả
