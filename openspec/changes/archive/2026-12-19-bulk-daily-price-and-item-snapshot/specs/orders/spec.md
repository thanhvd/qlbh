# Spec Delta

## ADDED Requirements

### Requirement: Chốt tên món và đơn vị cho từng dòng
Khi tạo đơn, mỗi dòng SHALL lưu tên món và đơn vị của món tại lúc lưu. Chi tiết đơn, sổ đơn, bill và file xuất sổ đơn MUST hiện tên món và đơn vị đã lưu trên dòng, không đọc lại từ món. Dòng đơn có trước thay đổi này SHALL được điền tên và đơn vị hiện tại của món.

#### Scenario: Đổi đơn vị sau khi lên đơn
- **WHEN** đơn có 1,5 "Giò lụa" đơn vị kg, sau đó admin đổi đơn vị món "Giò lụa" thành "lạng"
- **THEN** chi tiết đơn và bill vẫn hiện "1,5 kg Giò lụa"

#### Scenario: In lại bill sau khi đổi tên món
- **WHEN** đơn ngày 10/12/2026 có món "Ngô ngọt", món được đổi tên thành "Ngô ngọt Mỹ", rồi in lại bill đơn đó
- **THEN** bill hiện "Ngô ngọt"

#### Scenario: Đơn tạo sau khi đổi tên
- **WHEN** món đã đổi tên thành "Ngô ngọt Mỹ" và người nhập tạo đơn mới có món đó
- **THEN** dòng đơn mới lưu tên "Ngô ngọt Mỹ"

### Requirement: Sửa đơn giữ tên món và đơn vị đã lưu
Khi sửa đơn, món đã có trong đơn trước khi sửa SHALL giữ tên món và đơn vị đã lưu, kể cả khi đổi ngày giao hoặc đổi sang khách có mức giá khác; món mới thêm SHALL lấy tên và đơn vị hiện tại của món.

#### Scenario: Sửa số lượng đơn cũ sau khi đổi tên món
- **WHEN** đơn có "Ngô ngọt" đã lưu, món được đổi tên thành "Ngô ngọt Mỹ", người nhập sửa số lượng dòng đó
- **THEN** dòng vẫn lưu tên "Ngô ngọt"

#### Scenario: Thêm món mới khi sửa
- **WHEN** người nhập sửa đơn và thêm món "Cánh gà" chưa có trong đơn
- **THEN** dòng "Cánh gà" lưu tên và đơn vị hiện tại của món "Cánh gà"
