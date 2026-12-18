# Spec Delta

## ADDED Requirements

### Requirement: Gợi ý giá vốn theo công thức khi thêm giá
`GET /products/:id/recipe-cost?date=` SHALL trả giá vốn một đơn vị của món theo công thức tại `date` (capability `recipes`), kèm danh sách thiếu khi không tính được. Trong hộp thoại món, khi admin thêm giá ở chế độ nhập "Giá vốn" và ô giá vốn còn trống, màn hình SHALL điền sẵn giá vốn theo công thức tại ngày áp dụng đang chọn. Admin sửa được giá trị này trước khi lưu. Mức giá lưu như hiện nay (giá bán và lãi).

#### Scenario: Điền sẵn giá vốn
- **WHEN** món "Chân gà sả tắc" có giá vốn theo công thức 20.650đ tại 20/12 và admin thêm giá áp dụng 20/12, chọn nhập "Giá vốn"
- **THEN** ô giá vốn hiện sẵn 20650 và khi lưu với giá bán 35.000đ thì mức giá có lãi 14.350đ

#### Scenario: Món chưa có công thức
- **WHEN** admin thêm giá cho món chưa có công thức
- **THEN** ô giá vốn để trống như hiện nay

### Requirement: Cảnh báo lãi thực theo công thức
Hộp thoại món SHALL hiện cho admin dòng "Giá vốn theo công thức: X đ · lãi thực Y đ (Z%)" theo giá Lẻ hiện tại và giá vốn theo công thức hôm nay, khi tính được. Khi lãi thực thấp hơn lãi/ĐVT của giá Lẻ hiện tại, dòng này MUST hiện dạng cảnh báo. Cảnh báo không chặn thao tác nào và không đổi lãi của mức giá hay của đơn đã tạo.

#### Scenario: Giá chợ tăng làm lãi giảm
- **WHEN** món có giá Lẻ 35.000đ với lãi đang dùng 15.000đ và giá vốn theo công thức hôm nay là 22.000đ
- **THEN** hộp thoại hiện cảnh báo "Giá vốn theo công thức: 22.000đ · lãi thực 13.000đ (37,1%)"
- **AND** lãi các đơn đã tạo của món không đổi

### Requirement: Gợi ý giá vốn trên màn hình nhập giá theo ngày
Trên màn hình nhập giá hàng loạt theo ngày, ô giá vốn còn trống của mỗi món có công thức SHALL hiện giá vốn theo công thức tại ngày áp dụng dưới dạng gợi ý mờ (placeholder). Gợi ý MUST không được tính là đã nhập: món chỉ được lưu khi admin gõ giá vốn hoặc đổi giá bán như hiện nay.

#### Scenario: Gợi ý không tự lưu
- **WHEN** màn hình nhập giá ngày 20/12 hiện gợi ý 20.650đ ở ô giá vốn của "Chân gà sả tắc" và admin không gõ gì vào dòng đó
- **THEN** khi lưu lô giá, món "Chân gà sả tắc" không có mức giá mới

## MODIFIED Requirements

### Requirement: Ghép món
Hệ thống SHALL cho admin ghép hai món khác nhau (`POST /products/merge` với `keepId`, `mergeId`) trong một transaction: mọi dòng đơn của món bị ghép chuyển sang món giữ lại; mỗi mức giá của món bị ghép chuyển sang món giữ lại, trừ khi món giữ lại đã có mức giá cùng loại cùng ngày áp dụng thì mức giá đó bị xoá mềm và ở lại với món bị ghép; dữ liệu soạn hàng của món bị ghép bị xoá; công thức của món bị ghép chuyển sang món giữ lại nếu món giữ lại chưa có công thức, ngược lại công thức của món bị ghép bị xoá; rồi món bị ghép bị xoá mềm (giữ trong DB, không hiện trong `GET /products` kể cả khi có `all=1`; `GET /products/:id`, `PATCH /products/:id` và thêm giá cho món đó trả 404; không chọn được khi nhập đơn; không được dùng để khớp món khi nhập Google Sheet; không ghép lại được). Hệ thống MUST từ chối khi hai id trùng nhau, và trả 404 khi một trong hai món đã bị xoá mềm.

#### Scenario: Ghép hai món trùng ngày giá
- **WHEN** admin ghép món B vào món A, cả hai đều có giá Lẻ áp dụng 01/11
- **THEN** giá Lẻ 01/11 của A được giữ, giá 01/11 của B bị xoá mềm, các mức giá khác của B chuyển sang A, và món B bị xoá mềm

#### Scenario: Chọn cùng một món
- **WHEN** admin gọi ghép với `keepId` bằng `mergeId`
- **THEN** hệ thống trả lỗi 400 "Chọn hai món khác nhau"

#### Scenario: Món đã ghép không còn trong danh sách
- **WHEN** món "Ngô ngọt ngày 20/11" đã được ghép vào "Ngô ngọt" và admin gọi `GET /products?all=1`
- **THEN** kết quả không có món "Ngô ngọt ngày 20/11" nhưng bản ghi món đó vẫn còn trong DB

#### Scenario: Tạo món trùng tên món đã ghép
- **WHEN** món "Ngô ngọt ngày 20/11" đã bị ghép và admin tạo món mới tên "Ngô ngọt ngày 20/11"
- **THEN** món mới được tạo (món đã xoá mềm không tính là trùng tên)

#### Scenario: Ghép lại món đã ghép
- **WHEN** admin gọi ghép với `mergeId` là món đã bị ghép trước đó
- **THEN** hệ thống trả 404 "Không tìm thấy món" và không đổi dữ liệu

#### Scenario: Ghép món có công thức vào món chưa có
- **WHEN** admin ghép món B (có công thức) vào món A (chưa có công thức)
- **THEN** món A có công thức trước đây của B

#### Scenario: Cả hai món đều có công thức
- **WHEN** admin ghép món B vào món A và cả hai đều có công thức
- **THEN** món A giữ công thức của mình và công thức của B bị xoá
