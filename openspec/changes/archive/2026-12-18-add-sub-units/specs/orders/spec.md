## ADDED Requirements

### Requirement: Nhập số lượng theo đơn vị phụ
Với món có đơn vị phụ, form đơn SHALL cho chọn nhập số lượng theo đơn vị chính hoặc đơn vị phụ. Số lượng nhập theo đơn vị phụ SHALL được quy đổi thành `SL × hệ số`, làm tròn 3 chữ số thập phân, và gửi lên server theo đơn vị chính; form SHALL hiện phép quy đổi (vd "3 lạng = 0,3 kg"). Dòng đơn MUST lưu và hiển thị số lượng theo đơn vị chính. Quy tắc số lượng của "Tạo đơn" (> 0, số nguyên nếu món không bán lẻ) MUST áp cho số lượng sau quy đổi.

#### Scenario: Nhập 3 lạng
- **WHEN** món "Giò lụa" (kg, đơn vị phụ lạng = 0,1 kg) và người nhập chọn "lạng", nhập 3
- **THEN** form hiện "3 lạng = 0,3 kg", đơn được lưu với dòng "Giò lụa" số lượng 0,3 và thành tiền = round(0,3 × đơn giá/kg)

#### Scenario: Sửa đơn đã lưu theo lạng
- **WHEN** người nhập mở lại đơn có dòng "Giò lụa" 0,3 kg
- **THEN** dòng hiện số lượng 0,3 theo kg

#### Scenario: Quy đổi ra số lẻ ở món không bán lẻ
- **WHEN** món "Khoai" đơn vị kg không cho bán số lượng lẻ, có đơn vị phụ lạng = 0,1 kg, và người nhập lưu đơn với 3 lạng
- **THEN** số lượng sau quy đổi là 0,3 và hệ thống trả lỗi 400 "Khoai không bán số lượng lẻ"

#### Scenario: Món không có đơn vị phụ
- **WHEN** món "Ngô nếp" không khai báo đơn vị phụ
- **THEN** form đơn chỉ cho nhập số lượng theo đơn vị chính như hiện nay
