## MODIFIED Requirements

### Requirement: Thu nợ
Hệ thống SHALL cho đánh dấu đã thu nợ cho một hoặc nhiều đơn (`POST /debts/pay` với `paid = true`, hình thức `cash`/`transfer` tuỳ chọn): mỗi đơn được ghi đã thu, ngày thu hôm nay, nguồn thu `debt` và hình thức là giá trị gửi lên hoặc giá trị cũ hoặc `cash`. `paid = false` SHALL hoàn tác: bỏ đã thu, xoá ngày thu, hình thức và nguồn thu. Màn hình Thu nợ SHALL có nút "Đã thu" cho từng đơn, "Thu hết" cho mọi đơn còn nợ của một khách, và thông báo kèm nút "Hoàn tác". Nút "Đã thu" và "Thu hết" SHALL cho chọn hình thức Tiền mặt hoặc Chuyển khoản. Đơn đã thu qua thu nợ SHALL hiện nhãn "✔ Thu nợ".

#### Scenario: Thu hết một khách
- **WHEN** người dùng bấm "Thu hết" cho khách có 2 đơn còn nợ
- **THEN** cả 2 đơn chuyển sang đã thu với `paidVia = debt` và màu nợ `green`

#### Scenario: Hoàn tác thu
- **WHEN** người dùng bấm "Hoàn tác" ngay sau khi thu
- **THEN** các đơn trở lại chưa thu và lại Còn nợ

#### Scenario: Thu bằng chuyển khoản
- **WHEN** người dùng chọn "Đã thu" → Chuyển khoản cho một đơn còn nợ
- **THEN** đơn có `paid = true`, `paidVia = debt`, `paymentMethod = transfer`
