# customers Specification

## Purpose
Quản lý danh bạ khách hàng (tên, tên gọi khác, SĐT, tòa/phòng mặc định, mức giá, ca hay dùng, tự đến lấy), tìm khách không dấu ngay trên máy, chuẩn hoá tòa/phòng và ghép khách trùng.

## Requirements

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

### Requirement: Tạo và sửa khách
Người dùng `admin` hoặc `entry` SHALL tạo khách qua `POST /api/customers` (`name` bắt buộc; `aliases` mặc định rỗng; các trường khác theo mặc định của DB: `type` `resident`, `priceTier` `retail`, `pickup` false) và sửa một phần qua `PATCH /api/customers/:id`. `name` SHALL được cắt khoảng trắng hai đầu khi tạo và sửa (như khách mới tạo từ form đơn); tên rỗng sau khi cắt MUST bị từ chối với 400. Khi sửa chỉ một trong hai trường tòa/phòng, hệ thống MUST lấy giá trị còn lại từ bản ghi hiện có để kiểm tra địa chỉ. Đánh dấu `archived` SHALL ẩn khách khỏi ô chọn khách nhưng không xoá. Không có API xoá khách.

#### Scenario: Thêm khách mới
- **WHEN** người nhập đơn tạo khách "Chị Lan" tòa "H2" phòng "2404"
- **THEN** khách được tạo và trả về dạng `CustomerView`

#### Scenario: Tên có khoảng trắng thừa
- **WHEN** người dùng tạo khách với tên "  Chị Lan  "
- **THEN** khách được lưu với tên "Chị Lan"

#### Scenario: Tên chỉ có khoảng trắng
- **WHEN** người dùng tạo khách với tên "   "
- **THEN** hệ thống trả 400 và không tạo khách

#### Scenario: Lưu trữ khách
- **WHEN** người dùng sửa khách với `archived = true`
- **THEN** khách không còn trong `GET /api/customers` nhưng vẫn có trong `GET /api/customers?all=1`

### Requirement: Chuẩn hoá và kiểm tra tòa/phòng
Khi lưu địa chỉ khách (và đơn), hệ thống SHALL chuẩn hoá mã tòa: bỏ dấu, viết hoa, gộp khoảng trắng; dạng H-số được rút gọn ("H3.1" → "H31", "HH4" → "H4", "h 2" → "H2"), mã khác chỉ viết hoa ("cty k" → "CTY K"). Mã tòa sau chuẩn hoá MUST có trong danh sách tòa, nếu không trả 400 `Tòa/điểm giao "X" chưa có trong danh sách`. Phòng SHALL được cắt khoảng trắng và viết hoa; phòng chứa mẫu "H" + chữ số MUST bị từ chối với 400 "Phòng không được chứa tên tòa (ví dụ 2404h2 → tòa H2, phòng 2404)". Giá trị rỗng được lưu là `null`.

#### Scenario: Mã tòa viết lệch
- **WHEN** người dùng lưu khách với tòa "h3.1"
- **THEN** khách được lưu với `locationCode` "H31"

#### Scenario: Tòa chưa khai báo
- **WHEN** người dùng lưu khách với tòa "H9" không có trong danh sách
- **THEN** hệ thống trả 400 `Tòa/điểm giao "H9" chưa có trong danh sách`

#### Scenario: Phòng chứa tên tòa
- **WHEN** người dùng lưu phòng "2404h2"
- **THEN** hệ thống trả 400 và không lưu

### Requirement: Tách phòng và tòa khi nhập
Hệ thống SHALL nhận dạng chuỗi gộp phòng + tòa theo cả hai thứ tự ("2404h2", "h2 2404", "2404 H3.1", có thể ngăn bởi khoảng trắng, "-" hoặc "/"), với phòng 2–5 chữ số kèm tối đa một chữ cái, và trả về phòng viết hoa + mã tòa đã chuẩn hoá; chuỗi không nhận ra MUST trả `null`. Ô phòng trên form nhập đơn SHALL tự tách và điền cả tòa khi nhận ra.

#### Scenario: Gõ phòng kèm tòa
- **WHEN** người dùng gõ "2404h2" vào ô phòng của form đơn
- **THEN** phòng thành "2404" và tòa thành "H2"

#### Scenario: Chuỗi không nhận ra
- **WHEN** chuỗi là "sảnh A"
- **THEN** hàm tách trả `null` và ô phòng giữ nguyên giá trị gõ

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

### Requirement: Đơn gần nhất và ca hay dùng
Hệ thống SHALL trả qua `GET /api/customers/:id/last-order` đơn gần nhất chưa xoá và chưa huỷ của khách (theo ngày rồi id giảm dần) gồm `slotMinutes`, `locationCode`, `room`, `note` và danh sách `{productId, qty}` để "Lặp lại đơn", hoặc `null` nếu chưa có. `defaultSlot` (ca hay dùng) trong danh sách khách SHALL là ca có nhiều đơn chưa xoá, chưa huỷ nhất của khách; hoà thì lấy ca của đơn có ngày giao gần nhất trong các ca hoà; khách chưa có đơn nào có ca thì `null`. `defaultSlot` MUST không sửa tay được. Khi chọn khách trên form đơn chưa có ca, form SHALL tự điền ca hay dùng.

#### Scenario: Khách chưa có đơn
- **WHEN** client gọi `last-order` cho khách chưa có đơn nào
- **THEN** response là `null`

#### Scenario: Ghi nhớ ca hay dùng
- **WHEN** tạo đơn ca 390 cho khách chưa có đơn nào có ca
- **THEN** `defaultSlot` của khách thành 390

#### Scenario: Ca đặt nhiều nhất
- **WHEN** khách có đơn đầu tiên ca 6h, sau đó 5 đơn ca 6h30 và 2 đơn ca 6h
- **THEN** `defaultSlot` của khách là 390 (6h30)

#### Scenario: Hai ca bằng số đơn
- **WHEN** khách có 2 đơn ca 6h (gần nhất ngày 10/12) và 2 đơn ca 7h (gần nhất ngày 12/12)
- **THEN** `defaultSlot` của khách là 420 (7h)

#### Scenario: Đơn huỷ không tính
- **WHEN** khách có 1 đơn ca 6h và 3 đơn ca 7h đã huỷ
- **THEN** `defaultSlot` của khách là 360 (6h)

#### Scenario: Chọn khách trên form đơn
- **WHEN** người nhập chọn khách có ca hay dùng 6h30 trên form đơn mới chưa chọn ca
- **THEN** form điền ca 6h30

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
