# Spec Delta

## MODIFIED Requirements

### Requirement: Ghép món
Hệ thống SHALL cho admin ghép hai món khác nhau (`POST /products/merge` với `keepId`, `mergeId`) trong một transaction: mọi dòng đơn của món bị ghép chuyển sang món giữ lại; mỗi mức giá của món bị ghép chuyển sang món giữ lại, trừ khi món giữ lại đã có mức giá cùng loại cùng ngày áp dụng thì mức giá đó bị xoá mềm và ở lại với món bị ghép; dữ liệu soạn hàng của món bị ghép bị xoá; công thức của món bị ghép chuyển sang món giữ lại nếu món giữ lại chưa có công thức, ngược lại công thức của món bị ghép bị xoá; mọi phiếu kho (kể cả đã xoá mềm) của món bị ghép chuyển sang món giữ lại; rồi món bị ghép bị xoá mềm (giữ trong DB, không hiện trong `GET /products` kể cả khi có `all=1`; `GET /products/:id`, `PATCH /products/:id` và thêm giá cho món đó trả 404; không chọn được khi nhập đơn; không được dùng để khớp món khi nhập Google Sheet; không ghép lại được). Hệ thống MUST từ chối khi hai id trùng nhau, và trả 404 khi một trong hai món đã bị xoá mềm.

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

#### Scenario: Ghép món có tồn kho
- **WHEN** món B có lô 10 hộp, món A có lô 5 hộp và admin ghép B vào A
- **THEN** món A có cả hai lô, tồn 15 hộp, và màn Kho không còn dòng món B
