## MODIFIED Requirements

### Requirement: Tạo đơn
Hệ thống SHALL cho người dùng vai trò `admin` hoặc `entry` tạo đơn (`POST /orders`) với ngày giao `YYYY-MM-DD`, ca (phút trong ngày, có thể trống), khách và ít nhất một dòng món. Khách MUST là khách đã có (`customerId`) hoặc khách mới (`newCustomer` có tên, được tạo cùng lúc); thiếu cả hai MUST trả lỗi "Chọn khách hoặc nhập khách mới". Tòa/phòng không gửi lên SHALL lấy theo địa chỉ mặc định của khách; "Tự lấy" (`pickup`) không gửi lên SHALL lấy theo khách. Mỗi dòng MUST có số lượng > 0, và MUST là số nguyên nếu món không cho bán số lượng lẻ. Việc tạo SHALL chạy trong một transaction, ghi audit và phát sự kiện realtime `orders` và `debts`.

#### Scenario: Món không bán lẻ nhận số lượng thập phân
- **WHEN** người nhập tạo đơn có 1,5 phần của món không cho bán số lượng lẻ
- **THEN** hệ thống trả lỗi 400 "<tên món> không bán số lượng lẻ" và không tạo đơn

#### Scenario: Khách mới gõ tay
- **WHEN** người nhập tạo đơn với `newCustomer` tên "C Mi", tòa H2, phòng 707
- **THEN** hệ thống tạo khách "C Mi" với địa chỉ đó và tạo đơn cho khách này

#### Scenario: Cảnh báo nhập trùng trên form
- **WHEN** trên form đơn, khách đã chọn đã có đơn chưa huỷ cùng ngày cùng ca
- **THEN** form hiện cảnh báo "có thể nhập trùng" nhưng vẫn cho lưu

## ADDED Requirements

### Requirement: Vuốt thẻ đơn để đánh dấu đã giao/đã thu
Trên Sổ đơn theo ngày và tuyến của người ship, vuốt ngang thẻ đơn qua ngưỡng SHALL đổi trạng thái qua cùng API với nút trên thẻ: vuốt sang phải đánh dấu Đã giao, vuốt sang trái đánh dấu Đã thu tiền mặt (thu chuyển khoản vẫn chọn qua nút "Đã thu"), kèm thông báo có nút "Hoàn tác". Vuốt khi đơn đã ở trạng thái đó MUST không đổi gì. Đơn đã huỷ MUST không vuốt được. Vuốt chưa qua ngưỡng SHALL trả thẻ về chỗ cũ. Nút bấm trên thẻ SHALL giữ nguyên.

#### Scenario: Vuốt phải đánh dấu đã giao
- **WHEN** người nhập vuốt sang phải thẻ đơn chưa giao của "C Mi"
- **THEN** đơn chuyển sang Đã giao và hiện thông báo "Đã giao C Mi" có nút "Hoàn tác"

#### Scenario: Vuốt trái đánh dấu đã thu
- **WHEN** người nhập vuốt sang trái thẻ đơn 70.000đ chưa thu trên Sổ đơn
- **THEN** đơn chuyển sang Đã thu tiền mặt và hiện thông báo "Đã thu 70.000đ" có nút "Hoàn tác"

#### Scenario: Vuốt đơn đã giao
- **WHEN** người nhập vuốt sang phải thẻ đơn đã ở trạng thái Đã giao
- **THEN** trạng thái đơn không đổi

#### Scenario: Vuốt đơn đã huỷ
- **WHEN** người nhập vuốt thẻ đơn đã huỷ
- **THEN** thẻ không di chuyển và đơn không đổi
