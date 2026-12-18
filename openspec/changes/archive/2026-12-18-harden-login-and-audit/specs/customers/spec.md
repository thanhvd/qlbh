## MODIFIED Requirements

### Requirement: Ghép khách trùng
Admin SHALL ghép hai khách qua `POST /api/customers/merge` với `keepId` và `mergeId`; hai id trùng nhau MUST trả 400 "Chọn hai khách khác nhau". Trong một transaction, hệ thống SHALL chuyển mọi đơn của khách bị gộp sang khách giữ lại, thêm địa chỉ mặc định (nếu có tòa) và các địa chỉ phụ của khách bị gộp làm địa chỉ phụ của khách giữ lại (bỏ địa chỉ trùng với địa chỉ mặc định hoặc địa chỉ phụ của khách giữ lại, hoặc trùng nhau), thêm tên và các tên gọi khác của khách bị gộp vào `aliases` của khách giữ lại (bỏ trùng, bỏ giá trị bằng tên khách giữ lại), lấy SĐT của khách bị gộp nếu khách giữ lại chưa có; nếu khách giữ lại chưa có địa chỉ mặc định (cả tòa và phòng trống) thì lấy địa chỉ mặc định của khách bị gộp làm địa chỉ mặc định thay vì địa chỉ phụ; nếu ghi chú của khách bị gộp khác ghi chú của khách giữ lại thì nối vào sau, ngăn bởi "; "; rồi xoá mềm khách bị gộp: bản ghi được giữ trong DB nhưng MUST NOT xuất hiện trong `GET /api/customers` (kể cả `?all=1`), không sửa được (`PATCH` trả 404), không xem được đơn gần nhất (`last-order` trả 404), không chọn được khi tạo/sửa đơn (404), không ghép lại được (404, kể cả làm khách giữ lại) và không được dùng để khớp khách khi nhập Google Sheet. Nút "Ghép khách" trên web chỉ hiện với admin.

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

#### Scenario: Ghép khách có địa chỉ phụ
- **WHEN** admin ghép khách bị gộp có địa chỉ phụ H4/0805 và H31/1203 vào khách giữ lại đã có địa chỉ phụ H31/1203
- **THEN** khách giữ lại có địa chỉ phụ H31/1203 và H4/0805, không có địa chỉ trùng

#### Scenario: Giữ địa chỉ mặc định và ghi chú của khách bị gộp
- **WHEN** admin ghép khách bị gộp (mặc định H4/0805, ghi chú "để bảo vệ") vào khách giữ lại (mặc định H2/2404, ghi chú "gọi trước")
- **THEN** khách giữ lại vẫn có địa chỉ mặc định H2/2404, có thêm địa chỉ phụ H4/0805 và ghi chú "gọi trước; để bảo vệ"

#### Scenario: Khách giữ lại chưa có địa chỉ
- **WHEN** admin ghép khách bị gộp (mặc định H4/0805) vào khách giữ lại chưa có tòa, phòng
- **THEN** khách giữ lại có địa chỉ mặc định H4/0805
