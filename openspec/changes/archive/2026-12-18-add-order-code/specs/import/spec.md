## ADDED Requirements

### Requirement: Lấy mã đơn từ cột "Mã đơn" của SỔ ĐƠN
Hệ thống SHALL đọc cột "Mã đơn" của SỔ ĐƠN (cột R khi không có dòng tiêu đề) và gán mã đó cho đơn được gom, kể cả khi nhập lại. Mã hợp lệ có dạng `PTN-YYMMDD-NNNN`. Đơn có mã trống hoặc sai dạng MUST được cấp mã mới theo quy tắc cấp mã đơn kèm cảnh báo. Sau khi nhập, đơn tạo mới trong app MUST nhận số thứ tự lớn hơn mọi mã đã nhập của cùng ngày giao.

#### Scenario: Giữ mã từ sheet
- **WHEN** các dòng SỔ ĐƠN của đơn "Hoài Trần" H2/2601 ngày 11/12/2026 có cột "Mã đơn" là `PTN-261211-0002`
- **THEN** đơn được nhập có mã `PTN-261211-0002` và tìm được bằng mã này trong app

#### Scenario: Mã sai dạng
- **WHEN** dòng 15 của SỔ ĐƠN có cột "Mã đơn" là `PTN-2612-2`
- **THEN** đơn được cấp mã mới và có cảnh báo `orders` dòng 15 "Mã đơn "PTN-2612-2" không hợp lệ — cấp mã mới"

#### Scenario: Tạo đơn sau khi nhập
- **WHEN** ngày 11/12/2026 đã nhập các mã đến `PTN-261211-0009` và người nhập tạo đơn mới cho ngày đó trong app
- **THEN** đơn mới có mã `PTN-261211-0010`

#### Scenario: Các dòng của một đơn ghi mã khác nhau
- **WHEN** hai dòng gom vào cùng một đơn có mã `PTN-261211-0002` và `PTN-261211-0003`
- **THEN** đơn lấy mã của dòng đầu tiên và có cảnh báo cho dòng ghi mã khác

#### Scenario: Mã trên sheet đã thuộc đơn khác trong app
- **WHEN** mã trên sheet đã là mã của một đơn khác trong app (khác khoá nhập)
- **THEN** đơn đang nhập giữ mã hiện có (hoặc được cấp mã mới nếu chưa có) và có cảnh báo trùng mã
