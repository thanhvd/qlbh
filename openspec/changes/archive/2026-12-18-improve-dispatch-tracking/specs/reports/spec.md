## MODIFIED Requirements

### Requirement: Báo cáo theo người ship
Hệ thống SHALL tổng hợp theo người ship trực tiếp từ các đơn trong kỳ còn hiệu lực (chưa xoá, không huỷ) và điểm giao hiện tại của từng đơn trong phương án xếp ship, không dùng phần tóm tắt lưu lúc xếp (tóm tắt sẽ cũ nếu đơn đổi sau lần xếp cuối): số đơn, số lượt (số lượt khác nhau của người đó trong các phương án có đơn), tổng phút giao các điểm (chưa gồm thời gian quay về); doanh thu là tổng tiền các đơn đó; tiền mặt thu hộ MUST chỉ gồm đơn đã thu bằng tiền mặt khi giao (`paidVia = delivery`). Đơn chưa có trong phương án hoặc chưa có người ship không được tính.

#### Scenario: Thu tiền mặt khi giao
- **WHEN** Thành giao đơn 80.000đ thu tiền mặt khi giao và đơn 60.000đ khách chuyển khoản
- **THEN** cột "Tiền mặt thu hộ" của Thành là 80.000đ

#### Scenario: Đơn huỷ sau khi đã xếp
- **WHEN** ngày đã xếp ship và Thành có 3 đơn, sau đó một đơn bị huỷ mà chưa "Xếp lại"
- **THEN** báo cáo theo người ship tính Thành 2 đơn và chỉ cộng phút, doanh thu của 2 đơn còn lại
