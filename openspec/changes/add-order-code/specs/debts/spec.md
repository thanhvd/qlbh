## ADDED Requirements

### Requirement: Mã đơn ở Thu nợ
Màn hình Thu nợ SHALL hiện mã đơn ở mỗi dòng, và ô tìm ở Thu nợ SHALL khớp mã đơn (đủ mã hoặc một phần mã, không phân biệt hoa thường) ngoài tên khách, tòa, phòng.

#### Scenario: Tìm theo mã đơn
- **WHEN** người dùng gõ `PTN-261205-0007` vào ô tìm ở Thu nợ và đơn đó đang Còn nợ
- **THEN** danh sách chỉ còn đơn `PTN-261205-0007`

#### Scenario: Tìm theo phần cuối mã
- **WHEN** người dùng gõ `0007` vào ô tìm ở Thu nợ
- **THEN** đơn `PTN-261205-0007` nằm trong kết quả
