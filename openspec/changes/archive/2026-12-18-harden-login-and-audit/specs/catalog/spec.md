## MODIFIED Requirements

### Requirement: Xoá mức giá
Hệ thống SHALL cho admin xoá một mức giá (`DELETE /products/prices/:priceId`). Việc xoá MUST là xoá mềm: mức giá được đánh dấu đã xoá và giữ lại trong DB, không còn hiện trong lịch sử giá của chi tiết món, không được dùng khi tra giá hiệu lực, khi "Cập nhật lại giá các đơn đã tạo" hay khi kiểm tra trùng mức giá (sau khi xoá, admin thêm lại được mức giá cùng món, cùng loại, cùng ngày áp dụng). Xoá mức giá đã xoá MUST trả 404. Việc xoá MUST không đổi đơn giá đã chốt trong các đơn đã tạo.

#### Scenario: Xoá mức giá đã dùng
- **WHEN** admin xoá mức giá mà nhiều đơn đã dùng
- **THEN** mức giá biến mất khỏi lịch sử giá và các đơn đó giữ nguyên tiền/lãi

#### Scenario: Mức giá đã xoá vẫn còn trong DB
- **WHEN** admin xoá mức giá Lẻ 17.000đ áp dụng từ 20/11 của món "Ngô ngọt"
- **THEN** bản ghi mức giá vẫn còn trong DB với dấu đã xoá và nhật ký `price`/`delete` trỏ tới nó

#### Scenario: Tra giá bỏ qua mức giá đã xoá
- **WHEN** món có giá Lẻ 12.000đ từ 01/11 và 14.000đ từ 15/11, admin xoá mức 14.000đ rồi tra giá ngày 20/11
- **THEN** giá hiệu lực là 12.000đ

#### Scenario: Thêm lại mức giá cùng ngày sau khi xoá
- **WHEN** admin xoá giá Lẻ áp dụng 20/11 của món A rồi thêm giá Lẻ mới áp dụng 20/11 cho món A
- **THEN** mức giá mới được lưu, không báo "Đã có mức giá cùng món, cùng loại, cùng ngày áp dụng"

### Requirement: Ghép món
Hệ thống SHALL cho admin ghép hai món khác nhau (`POST /products/merge` với `keepId`, `mergeId`) trong một transaction: mọi dòng đơn của món bị ghép chuyển sang món giữ lại; mỗi mức giá của món bị ghép chuyển sang món giữ lại, trừ khi món giữ lại đã có mức giá cùng loại cùng ngày áp dụng thì mức giá đó bị xoá mềm và ở lại với món bị ghép; dữ liệu soạn hàng của món bị ghép bị xoá; rồi món bị ghép bị xoá mềm (giữ trong DB, không hiện trong `GET /products` kể cả khi có `all=1`; `GET /products/:id`, `PATCH /products/:id` và thêm giá cho món đó trả 404; không chọn được khi nhập đơn; không được dùng để khớp món khi nhập Google Sheet; không ghép lại được). Hệ thống MUST từ chối khi hai id trùng nhau, và trả 404 khi một trong hai món đã bị xoá mềm.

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
