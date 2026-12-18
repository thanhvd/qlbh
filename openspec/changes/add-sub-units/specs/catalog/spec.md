## ADDED Requirements

### Requirement: Đơn vị phụ của món
Admin SHALL khai báo cho mỗi món tối đa một đơn vị phụ khi tạo hoặc sửa món (`POST /products`, `PATCH /products/:id`): tên đơn vị phụ (`subUnit`, vd "lạng") và hệ số quy đổi ra đơn vị chính (`subUnitFactor`, vd 0,1 nghĩa là 1 lạng = 0,1 kg). Tên và hệ số MUST đi cùng nhau; hệ số MUST > 0. Gửi `null` cho cả hai SHALL bỏ đơn vị phụ. Danh sách và chi tiết món SHALL trả `subUnit` và `subUnitFactor` (`null` khi không có). Đổi đơn vị phụ MUST không đổi số lượng các dòng đơn đã lưu.

#### Scenario: Khai báo lạng cho món bán theo kg
- **WHEN** admin sửa món "Giò lụa" (đơn vị kg) với `subUnit` "lạng", `subUnitFactor` 0,1
- **THEN** `GET /products` trả món "Giò lụa" có `subUnit = "lạng"` và `subUnitFactor = 0.1`

#### Scenario: Thiếu hệ số
- **WHEN** admin lưu món với `subUnit` "lạng" mà không có `subUnitFactor`
- **THEN** hệ thống trả lỗi 400 "Đơn vị phụ cần có tên và hệ số quy đổi" và không lưu

#### Scenario: Hệ số không hợp lệ
- **WHEN** admin lưu món với `subUnit` "lạng" và `subUnitFactor` 0
- **THEN** hệ thống trả lỗi 400 "Hệ số quy đổi phải > 0" và không lưu

#### Scenario: Bỏ đơn vị phụ
- **WHEN** admin gửi `subUnit = null`, `subUnitFactor = null` cho món đang có đơn vị phụ "lạng"
- **THEN** món không còn đơn vị phụ và các đơn đã có của món giữ nguyên số lượng
