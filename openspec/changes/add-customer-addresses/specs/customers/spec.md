## ADDED Requirements

### Requirement: Địa chỉ phụ của khách
Ngoài địa chỉ mặc định (`locationCode`, `room`), mỗi khách SHALL có danh sách địa chỉ phụ `addresses`, mỗi địa chỉ gồm `id`, `locationCode`, `room`. `POST /api/customers` và `PATCH /api/customers/:id` SHALL nhận `addresses: [{locationCode, room}]` và thay toàn bộ danh sách; không gửi thì giữ nguyên. Mỗi địa chỉ phụ MUST qua cùng quy tắc chuẩn hoá và kiểm tra tòa/phòng như địa chỉ mặc định, MUST có tòa, và địa chỉ trùng (cùng tòa, phòng với địa chỉ mặc định hoặc địa chỉ phụ khác) SHALL bị bỏ. Màn Khách hàng SHALL cho thêm và xoá địa chỉ phụ.

#### Scenario: Thêm địa chỉ phụ
- **WHEN** admin sửa khách "C Mi" (mặc định H2/707) với `addresses` [{"locationCode": "h3.1", "room": "1203"}]
- **THEN** khách có địa chỉ phụ H31/1203 và địa chỉ mặc định vẫn là H2/707

#### Scenario: Địa chỉ phụ thiếu tòa
- **WHEN** người dùng lưu khách với địa chỉ phụ chỉ có phòng "1203"
- **THEN** hệ thống trả lỗi 400 "Địa chỉ phụ cần có tòa" và không lưu

#### Scenario: Địa chỉ phụ trùng địa chỉ mặc định
- **WHEN** khách có địa chỉ mặc định H2/707 và người dùng lưu địa chỉ phụ H2/707
- **THEN** địa chỉ phụ đó bị bỏ, khách không có địa chỉ phụ trùng

#### Scenario: Tòa địa chỉ phụ chưa khai báo
- **WHEN** người dùng lưu địa chỉ phụ tòa "H9" không có trong danh sách tòa
- **THEN** hệ thống trả 400 `Tòa/điểm giao "H9" chưa có trong danh sách` và không lưu

## MODIFIED Requirements

### Requirement: Danh sách khách
Hệ thống SHALL trả toàn bộ khách qua `GET /api/customers` (vai trò `admin`, `entry`), sắp theo tên, mặc định bỏ khách đã lưu trữ (`archived`); với `?all=1` MUST trả cả khách đã lưu trữ. Mỗi khách gồm `id`, `name`, `aliases`, `phone`, `type` (`resident` | `company` | `shop` | `other`), `locationCode`, `room`, `addresses` (danh sách địa chỉ phụ, rỗng nếu không có), `priceTier` (`retail` | `wholesale`), `defaultSlot`, `pickup`, `note`, `archived`. Web tải một lần và lọc trên máy.

#### Scenario: Khách đã lưu trữ
- **WHEN** khách có `archived = true` và client gọi `GET /api/customers`
- **THEN** khách đó không có trong danh sách

#### Scenario: Người ship gọi danh sách khách
- **WHEN** người dùng chỉ có vai trò `shipper` gọi `GET /api/customers`
- **THEN** hệ thống trả 403

#### Scenario: Khách có địa chỉ phụ
- **WHEN** khách "C Mi" có địa chỉ mặc định H2/707 và một địa chỉ phụ H31/1203
- **THEN** `GET /api/customers` trả "C Mi" với `locationCode` "H2", `room` "707" và `addresses` gồm một phần tử H31/1203

### Requirement: Tìm khách không dấu
Tìm kiếm SHALL so khớp không dấu và không phân biệt hoa thường (bỏ dấu tiếng Việt, "đ" → "d"): mọi từ trong chuỗi tìm MUST xuất hiện trong văn bản ghép từ tên, các tên gọi khác, tòa và phòng của địa chỉ mặc định và mọi địa chỉ phụ, và SĐT của khách. Màn Khách hàng và ô chọn khách trên form đơn SHALL dùng cùng quy tắc này.

#### Scenario: Gõ không dấu
- **WHEN** người dùng gõ "lan h2" ở ô tìm
- **THEN** khách "Chị Lan" ở tòa H2 xuất hiện trong kết quả

#### Scenario: Tìm theo tên gọi khác
- **WHEN** khách có tên gọi khác "Lan béo" và người dùng gõ "beo"
- **THEN** khách đó xuất hiện trong kết quả

#### Scenario: Tìm theo phòng của địa chỉ phụ
- **WHEN** khách "C Mi" có địa chỉ mặc định H2/707, địa chỉ phụ H31/1203, và người dùng gõ "1203"
- **THEN** "C Mi" xuất hiện trong kết quả

### Requirement: Ghép khách trùng
Admin SHALL ghép hai khách qua `POST /api/customers/merge` với `keepId` và `mergeId`; hai id trùng nhau MUST trả 400 "Chọn hai khách khác nhau". Trong một transaction, hệ thống SHALL chuyển mọi đơn của khách bị gộp sang khách giữ lại, chuyển các địa chỉ phụ của khách bị gộp sang khách giữ lại (bỏ địa chỉ trùng với địa chỉ của khách giữ lại), thêm tên và các tên gọi khác của khách bị gộp vào `aliases` của khách giữ lại (bỏ trùng, bỏ giá trị bằng tên khách giữ lại), lấy SĐT của khách bị gộp nếu khách giữ lại chưa có, rồi xoá khách bị gộp. Nút "Ghép khách" trên web chỉ hiện với admin.

#### Scenario: Ghép hai khách
- **WHEN** admin ghép "Lan 2404" (bị gộp, có 5 đơn) vào "Chị Lan" (giữ lại, chưa có SĐT)
- **THEN** 5 đơn thuộc về "Chị Lan", "Lan 2404" thành tên gọi khác, SĐT được lấy từ khách bị gộp và khách bị gộp không còn

#### Scenario: Người nhập đơn ghép khách
- **WHEN** người dùng vai trò `entry` gọi `POST /api/customers/merge`
- **THEN** hệ thống trả 403

#### Scenario: Ghép khách có địa chỉ phụ
- **WHEN** admin ghép khách bị gộp có địa chỉ phụ H4/0805 và H31/1203 vào khách giữ lại đã có địa chỉ phụ H31/1203
- **THEN** khách giữ lại có địa chỉ phụ H31/1203 và H4/0805, không có địa chỉ trùng
