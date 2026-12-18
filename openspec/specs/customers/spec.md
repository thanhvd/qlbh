# customers Specification

## Purpose
Quản lý danh bạ khách hàng (tên, tên gọi khác, SĐT, tòa/phòng mặc định, mức giá, ca hay dùng, tự đến lấy), tìm khách không dấu ngay trên máy, chuẩn hoá tòa/phòng và ghép khách trùng.

## Requirements

### Requirement: Danh sách khách
Hệ thống SHALL trả toàn bộ khách qua `GET /api/customers` (vai trò `admin`, `entry`), sắp theo tên, mặc định bỏ khách đã lưu trữ (`archived`); với `?all=1` MUST trả cả khách đã lưu trữ. Mỗi khách gồm `id`, `name`, `aliases`, `phone`, `type` (`resident` | `company` | `shop` | `other`), `locationCode`, `room`, `priceTier` (`retail` | `wholesale`), `defaultSlot`, `pickup`, `note`, `archived`. Web tải một lần và lọc trên máy.

#### Scenario: Khách đã lưu trữ
- **WHEN** khách có `archived = true` và client gọi `GET /api/customers`
- **THEN** khách đó không có trong danh sách

#### Scenario: Người ship gọi danh sách khách
- **WHEN** người dùng chỉ có vai trò `shipper` gọi `GET /api/customers`
- **THEN** hệ thống trả 403

### Requirement: Tạo và sửa khách
Người dùng `admin` hoặc `entry` SHALL tạo khách qua `POST /api/customers` (`name` bắt buộc, không rỗng; `aliases` mặc định rỗng; các trường khác theo mặc định của DB: `type` `resident`, `priceTier` `retail`, `pickup` false) và sửa một phần qua `PATCH /api/customers/:id`. Khi sửa chỉ một trong hai trường tòa/phòng, hệ thống MUST lấy giá trị còn lại từ bản ghi hiện có để kiểm tra địa chỉ. Đánh dấu `archived` SHALL ẩn khách khỏi ô chọn khách nhưng không xoá. Không có API xoá khách.

#### Scenario: Thêm khách mới
- **WHEN** người nhập đơn tạo khách "Chị Lan" tòa "H2" phòng "2404"
- **THEN** khách được tạo và trả về dạng `CustomerView`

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
Tìm kiếm SHALL so khớp không dấu và không phân biệt hoa thường (bỏ dấu tiếng Việt, "đ" → "d"): mọi từ trong chuỗi tìm MUST xuất hiện trong văn bản ghép từ tên, các tên gọi khác, tòa, phòng và SĐT của khách. Màn Khách hàng và ô chọn khách trên form đơn SHALL dùng cùng quy tắc này.

#### Scenario: Gõ không dấu
- **WHEN** người dùng gõ "lan h2" ở ô tìm
- **THEN** khách "Chị Lan" ở tòa H2 xuất hiện trong kết quả

#### Scenario: Tìm theo tên gọi khác
- **WHEN** khách có tên gọi khác "Lan béo" và người dùng gõ "beo"
- **THEN** khách đó xuất hiện trong kết quả

### Requirement: Ghép khách trùng
Admin SHALL ghép hai khách qua `POST /api/customers/merge` với `keepId` và `mergeId`; hai id trùng nhau MUST trả 400 "Chọn hai khách khác nhau". Trong một transaction, hệ thống SHALL chuyển mọi đơn của khách bị gộp sang khách giữ lại, thêm tên và các tên gọi khác của khách bị gộp vào `aliases` của khách giữ lại (bỏ trùng, bỏ giá trị bằng tên khách giữ lại), lấy SĐT của khách bị gộp nếu khách giữ lại chưa có, rồi xoá khách bị gộp. Nút "Ghép khách" trên web chỉ hiện với admin.

#### Scenario: Ghép hai khách
- **WHEN** admin ghép "Lan 2404" (bị gộp, có 5 đơn) vào "Chị Lan" (giữ lại, chưa có SĐT)
- **THEN** 5 đơn thuộc về "Chị Lan", "Lan 2404" thành tên gọi khác, SĐT được lấy từ khách bị gộp và khách bị gộp không còn

#### Scenario: Người nhập đơn ghép khách
- **WHEN** người dùng vai trò `entry` gọi `POST /api/customers/merge`
- **THEN** hệ thống trả 403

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
