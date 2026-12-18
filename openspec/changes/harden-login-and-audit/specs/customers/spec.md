## MODIFIED Requirements

### Requirement: Ghép khách trùng
Admin SHALL ghép hai khách qua `POST /api/customers/merge` với `keepId` và `mergeId`; hai id trùng nhau MUST trả 400 "Chọn hai khách khác nhau". Trong một transaction, hệ thống SHALL chuyển mọi đơn của khách bị gộp sang khách giữ lại, thêm tên và các tên gọi khác của khách bị gộp vào `aliases` của khách giữ lại (bỏ trùng, bỏ giá trị bằng tên khách giữ lại), lấy SĐT của khách bị gộp nếu khách giữ lại chưa có, rồi xoá mềm khách bị gộp: bản ghi được giữ trong DB nhưng MUST NOT xuất hiện trong `GET /api/customers` (kể cả `?all=1`), không sửa được (`PATCH` trả 404), không chọn được khi tạo/sửa đơn, không ghép lại được và không được dùng khi nhập Google Sheet. Nút "Ghép khách" trên web chỉ hiện với admin.

#### Scenario: Ghép hai khách
- **WHEN** admin ghép "Lan 2404" (bị gộp, có 5 đơn) vào "Chị Lan" (giữ lại, chưa có SĐT)
- **THEN** 5 đơn thuộc về "Chị Lan", "Lan 2404" thành tên gọi khác, SĐT được lấy từ khách bị gộp và khách bị gộp không còn trong danh sách khách

#### Scenario: Khách bị gộp vẫn còn trong DB
- **WHEN** admin đã ghép "Lan 2404" vào "Chị Lan" và gọi `GET /api/customers?all=1`
- **THEN** danh sách không có "Lan 2404" nhưng bản ghi của khách đó vẫn còn trong DB với dấu đã xoá

#### Scenario: Ghép lại khách đã bị gộp
- **WHEN** admin gọi ghép với `mergeId` là khách đã bị gộp trước đó
- **THEN** hệ thống trả 404 và không đổi dữ liệu

#### Scenario: Người nhập đơn ghép khách
- **WHEN** người dùng vai trò `entry` gọi `POST /api/customers/merge`
- **THEN** hệ thống trả 403
