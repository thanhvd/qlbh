# catalog Specification

## Purpose
Quản lý danh mục món (tên, nhóm, đơn vị tính) và bảng giá có lịch sử theo ngày áp dụng, gồm giá Lẻ và giá Sỉ, lãi/ĐVT và giá vốn. Cung cấp cách tra giá hiệu lực tại một ngày cho việc tính tiền đơn hàng.

## Requirements

### Requirement: Quản lý món
Hệ thống SHALL cho phép admin tạo món (`POST /products`) và sửa thông tin món (`PATCH /products/:id`: tên, nhóm, đơn vị, cho bán số lượng lẻ, đang bán, ghi chú, thứ tự). Khi tạo món, hệ thống MUST kèm một mức giá đầu tiên, MUST từ chối tên món trùng với món đã có (so sánh không phân biệt hoa thường, sau khi cắt khoảng trắng hai đầu) và SHALL dùng giá trị mặc định: nhóm `""`, đơn vị `phần`, không cho số lượng lẻ. Mọi thay đổi SHALL được ghi audit và phát sự kiện realtime `catalog`.

#### Scenario: Tạo món trùng tên
- **WHEN** admin tạo món "ngô nếp" trong khi đã có món "Ngô nếp"
- **THEN** hệ thống trả lỗi 400 `Đã có món "Ngô nếp"` và không tạo món

#### Scenario: Người không phải admin tạo món
- **WHEN** người dùng vai trò `entry` gọi `POST /products`
- **THEN** hệ thống từ chối với lỗi 403 "Không có quyền"

### Requirement: Danh sách món kèm giá hiệu lực
Hệ thống SHALL trả danh sách món (`GET /products?date=YYYY-MM-DD`) kèm giá Lẻ hiệu lực tại `date` (mặc định hôm nay theo giờ Asia/Ho_Chi_Minh), sắp xếp theo thứ tự (`sortOrder`), nhóm, rồi tên. Món ngừng bán (`active = false`) MUST bị ẩn trừ khi gọi với `all=1`. Mỗi món SHALL có `price`, `profit`, `profitPct = round(profit / price × 1000) / 10` (một chữ số thập phân), và `wholesalePrice`/`wholesaleProfit` chỉ khi món có ít nhất một dòng giá Sỉ (ngược lại là null).

#### Scenario: Món chỉ có giá Lẻ
- **WHEN** món có giá Lẻ 14.000đ, lãi 5.000đ hiệu lực tại ngày tra và không có dòng giá Sỉ nào
- **THEN** món được trả với `price = 14000`, `profit = 5000`, `profitPct = 35.7`, `wholesalePrice = null`

#### Scenario: Món ngừng bán
- **WHEN** gọi `GET /products` không có `all=1`
- **THEN** các món có `active = false` không nằm trong kết quả

### Requirement: Bảng giá có lịch sử theo ngày áp dụng
Mỗi mức giá SHALL gồm mức giá (`retail` = Lẻ hoặc `wholesale` = Sỉ), ngày áp dụng, giá bán và lãi/ĐVT (số nguyên đồng). Hệ thống MUST không cho hai mức giá cùng món, cùng loại, cùng ngày áp dụng. Khi thêm giá (`POST /products/:id/prices`, chỉ admin) không ghi loại hoặc ngày, hệ thống SHALL dùng loại Lẻ và ngày hôm nay (giờ Việt Nam). Chi tiết món (`GET /products/:id`) SHALL trả toàn bộ lịch sử giá, sắp theo loại rồi ngày áp dụng giảm dần.

#### Scenario: Thêm giá trùng ngày
- **WHEN** admin thêm giá Lẻ cho món A áp dụng 20/11/2026 trong khi món A đã có giá Lẻ áp dụng 20/11/2026
- **THEN** hệ thống trả lỗi 400 "Đã có mức giá cùng món, cùng loại, cùng ngày áp dụng"

### Requirement: Nhập lãi hoặc giá vốn và kiểm tra mức giá
Khi tạo món hoặc thêm giá, người nhập SHALL được ghi lãi/ĐVT hoặc giá vốn; nếu chỉ có giá vốn, hệ thống MUST tính `lãi = giá bán − giá vốn` và chỉ lưu giá bán và lãi. Thiếu cả hai, hệ thống MUST trả lỗi "Cần nhập lãi hoặc giá vốn". Hệ thống MUST chặn mức giá có giá bán ≤ 0 ("Giá bán phải > 0") hoặc lãi lớn hơn giá bán ("Lãi không được lớn hơn giá bán"). Màn hình món SHALL hiển thị % lãi và cảnh báo (không chặn) khi % lãi < 10% hoặc > 80%.

#### Scenario: Nhập theo giá vốn
- **WHEN** admin thêm giá bán 20.000đ với giá vốn 12.000đ
- **THEN** mức giá được lưu với lãi/ĐVT 8.000đ

#### Scenario: Lãi lớn hơn giá bán
- **WHEN** admin thêm giá bán 10.000đ với lãi 12.000đ
- **THEN** hệ thống trả lỗi 400 "Lãi không được lớn hơn giá bán" và không lưu

#### Scenario: Cảnh báo % lãi thấp
- **WHEN** admin nhập giá bán 50.000đ, lãi 4.000đ trên màn hình món
- **THEN** màn hình hiện "% lãi thấp (8%)" nhưng vẫn cho lưu

### Requirement: Tra giá hiệu lực
Giá hiệu lực của một món tại một ngày SHALL là dòng giá cùng loại có ngày áp dụng lớn nhất nhưng không sau ngày đó. Khi tra giá Sỉ mà món không có giá Sỉ hiệu lực, hệ thống MUST dùng giá Lẻ hiệu lực. Khi không có giá Lẻ hiệu lực, kết quả MUST là không có giá.

#### Scenario: Giá đổi giữa kỳ
- **WHEN** món có giá Lẻ 12.000đ áp dụng từ 01/11 và 14.000đ áp dụng từ 15/11, tra giá ngày 14/11
- **THEN** giá hiệu lực là 12.000đ

#### Scenario: Khách sỉ, món chưa có giá Sỉ
- **WHEN** tra giá Sỉ cho món chỉ có giá Lẻ hiệu lực 14.000đ
- **THEN** giá hiệu lực là giá Lẻ 14.000đ

#### Scenario: Ngày trước mọi mức giá
- **WHEN** tra giá Lẻ tại ngày trước ngày áp dụng sớm nhất của món
- **THEN** kết quả là không có giá

### Requirement: Cập nhật lại giá các đơn đã tạo
Khi thêm giá với `repriceOrders = true`, hệ thống SHALL áp giá mới cho các dòng đơn chưa xoá của món đó có ngày giao từ ngày áp dụng đến trước ngày áp dụng kế tiếp cùng loại (nếu có), trong cùng transaction với việc tạo giá. Tập dòng bị đổi MUST là mọi dòng mà giá hiệu lực theo mức của khách tại ngày đơn là mức giá vừa thêm: với giá Sỉ chỉ xét đơn của khách mức Sỉ; với giá Lẻ xét đơn của khách không phải Sỉ, và đơn của khách Sỉ có ngày giao trước mức giá Sỉ đầu tiên của món (khi đó khách Sỉ dùng giá Lẻ). Mỗi dòng bị đổi MUST được tính lại thành tiền/lãi, và tổng tiền/lãi của đơn MUST được tính lại (cộng điều chỉnh ±) kèm tăng `version`. `GET /products/:id/reprice-impact?tier=&from=` SHALL trả số dòng sẽ bị đổi. Màn hình món SHALL chỉ hỏi xác nhận khi ngày áp dụng trước hôm nay và có ít nhất một dòng bị ảnh hưởng, bằng hộp thoại "Cập nhật lại N dòng đơn từ ngày dd/mm/yyyy theo giá mới?" có hai nút "Giữ giá cũ" và "Cập nhật N dòng"; lựa chọn mặc định MUST là "Giữ giá cũ" (nút được focus sẵn; Enter, Esc hoặc bấm ra ngoài đều là không cập nhật). Không cập nhật thì giá mới vẫn được lưu và đơn cũ giữ giá đã chốt.

#### Scenario: Áp giá mới về quá khứ
- **WHEN** admin thêm giá Lẻ 15.000đ áp dụng từ 10/11, món có giá kế tiếp từ 20/11, và chọn cập nhật lại đơn
- **THEN** các dòng đơn của món đó ngày 10/11–19/11 của khách dùng giá Lẻ tại ngày đơn được đổi sang đơn giá 15.000đ và tổng đơn được tính lại

#### Scenario: Khách Sỉ chưa có giá Sỉ tại ngày đơn
- **WHEN** món có giá Sỉ từ 15/11, khách Sỉ có đơn ngày 12/11 và 16/11, admin thêm giá Lẻ 15.000đ từ 10/11 và chọn cập nhật lại đơn
- **THEN** dòng ngày 12/11 của khách Sỉ (đang dùng giá Lẻ) được đổi sang 15.000đ và được đếm trong `reprice-impact`, dòng ngày 16/11 giữ giá Sỉ

#### Scenario: Không cập nhật đơn cũ
- **WHEN** admin thêm giá áp dụng về quá khứ và chọn giữ giá cũ
- **THEN** các đơn đã tạo giữ nguyên đơn giá và lãi đã chốt

#### Scenario: Nhấn Enter ở hộp thoại
- **WHEN** admin thêm giá Lẻ áp dụng từ 10/11 ảnh hưởng 12 dòng đơn, hộp thoại "Cập nhật lại 12 dòng đơn từ ngày 10/11/2026 theo giá mới?" hiện ra và admin nhấn Enter
- **THEN** giá mới được lưu với `repriceOrders = false` và 12 dòng đơn giữ giá đã chốt

#### Scenario: Đóng hộp thoại
- **WHEN** hộp thoại hỏi cập nhật lại đơn đang mở và admin bấm ra ngoài hoặc nhấn Esc
- **THEN** giá mới được lưu và không dòng đơn nào bị đổi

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

### Requirement: Ẩn lãi và giá vốn với người không phải admin
Hệ thống MUST xoá khỏi mọi response API gửi cho người dùng không có vai trò `admin` các khoá có chứa `profit` hoặc `cost` (không phân biệt hoa thường), ví dụ `profit`, `unitProfit`, `wholesaleProfit`, `profitPct`. File tải về (stream) không bị lọc.

#### Scenario: Người nhập đơn xem danh sách món
- **WHEN** người dùng vai trò `entry` gọi `GET /products`
- **THEN** response có `price`, `wholesalePrice` nhưng không có `profit`, `profitPct`, `wholesaleProfit`

### Requirement: Đơn vị phụ của món
Admin SHALL khai báo cho mỗi món tối đa một đơn vị phụ khi tạo hoặc sửa món (`POST /products`, `PATCH /products/:id`): tên đơn vị phụ (`subUnit`, vd "lạng") và hệ số quy đổi ra đơn vị chính (`subUnitFactor`, vd 0,1 nghĩa là 1 lạng = 0,1 kg). Tên và hệ số MUST đi cùng nhau; hệ số MUST > 0. Gửi `null` cho cả hai SHALL bỏ đơn vị phụ. Danh sách và chi tiết món SHALL trả `subUnit` và `subUnitFactor` (`null` khi không có). Đổi đơn vị phụ MUST không đổi số lượng các dòng đơn đã lưu.

#### Scenario: Khai báo lạng cho món bán theo kg
- **WHEN** admin sửa món "Giò lụa" (đơn vị kg) với `subUnit` "lạng", `subUnitFactor` 0,1
- **THEN** `GET /products` trả món "Giò lụa" có `subUnit = "lạng"` và `subUnitFactor = 0.1`

#### Scenario: Thiếu hệ số
- **WHEN** admin lưu món với `subUnit` "lạng" mà không có `subUnitFactor`
- **THEN** hệ thống trả lỗi 400 "Đơn vị phụ cần có tên và hệ số quy đổi" và không lưu

#### Scenario: Hệ số không hợp lệ
- **WHEN** admin lưu món với `subUnit` "lạng" và `subUnitFactor` 0
- **THEN** hệ thống trả lỗi 400 "Hệ số quy đổi phải > 0" và không lưu

#### Scenario: Bỏ đơn vị phụ
- **WHEN** admin gửi `subUnit = null`, `subUnitFactor = null` cho món đang có đơn vị phụ "lạng"
- **THEN** món không còn đơn vị phụ và các đơn đã có của món giữ nguyên số lượng

### Requirement: Nhập giá hàng loạt theo ngày
Hệ thống SHALL cho admin lưu nhiều mức giá cùng lúc (`POST /products/prices/bulk`) với một ngày áp dụng, một mức giá (Lẻ/Sỉ) và danh sách dòng (món, giá bán, giá vốn hoặc lãi). Mỗi dòng MUST theo quy tắc "Nhập lãi hoặc giá vốn và kiểm tra mức giá". Cả lô SHALL lưu trong một transaction: một dòng lỗi thì không lưu dòng nào, lỗi MUST nêu tên món. Mỗi mức giá tạo ra SHALL được ghi audit; lưu xong phát sự kiện `catalog`.

#### Scenario: Lưu hai món bằng giá vốn
- **WHEN** admin lưu lô giá Lẻ áp dụng 19/12/2026 gồm "Ngô ngọt" giá bán 15.000đ vốn 10.000đ và "Giò lụa" giá bán 190.000đ vốn 150.000đ
- **THEN** "Ngô ngọt" có mức giá Lẻ từ 19/12/2026 với lãi 5.000đ và "Giò lụa" có mức giá Lẻ từ 19/12/2026 với lãi 40.000đ

#### Scenario: Một dòng không hợp lệ
- **WHEN** admin lưu lô gồm "Ngô ngọt" hợp lệ và "Cánh gà" giá bán 0đ
- **THEN** hệ thống trả lỗi 400 nêu "Cánh gà" và "Giá bán phải > 0", và không món nào có mức giá mới

#### Scenario: Người không phải admin
- **WHEN** người dùng vai trò `entry` gọi `POST /products/prices/bulk`
- **THEN** hệ thống từ chối với lỗi 403 "Không có quyền"

### Requirement: Thay mức giá cùng ngày khi nhập hàng loạt
Khi một dòng của lô trùng món, mức giá và ngày áp dụng với một mức giá chưa xoá, hệ thống SHALL xoá mềm mức giá đó và tạo mức giá mới thay thế, không báo trùng. Thêm giá từng món (`POST /products/:id/prices`) MUST vẫn báo trùng như cũ.

#### Scenario: Sửa giá trong ngày
- **WHEN** "Ngô ngọt" đã có giá Lẻ 14.000đ áp dụng 19/12/2026 và admin lưu lô giá Lẻ 19/12/2026 với "Ngô ngọt" 15.000đ vốn 10.000đ
- **THEN** mức 14.000đ bị xoá mềm, "Ngô ngọt" có đúng một mức giá Lẻ áp dụng 19/12/2026 là 15.000đ lãi 5.000đ

### Requirement: Cập nhật lại đơn cho cả lô giá
`POST /products/prices/bulk/impact` với cùng nội dung lô SHALL trả tổng số dòng đơn sẽ bị đổi, tính như "Cập nhật lại giá các đơn đã tạo" cho từng dòng của lô. Khi lô có `repriceOrders = true`, hệ thống SHALL cập nhật lại các dòng đó trong cùng transaction với việc lưu giá. Màn hình SHALL hỏi xác nhận một lần cho cả lô với cùng hộp thoại và cùng mặc định "Giữ giá cũ" như khi thêm giá từng món.

#### Scenario: Lô giá về quá khứ
- **WHEN** admin lưu lô giá Lẻ áp dụng 15/12/2026 cho 2 món, có 7 dòng đơn bị ảnh hưởng, và chọn "Cập nhật 7 dòng"
- **THEN** 7 dòng đơn đó lấy đơn giá/lãi mới, tổng các đơn liên quan được tính lại và tăng `version`

#### Scenario: Lô giá hôm nay không có đơn bị ảnh hưởng
- **WHEN** admin lưu lô giá áp dụng hôm nay và impact trả 0 dòng
- **THEN** màn hình không hỏi xác nhận và lưu với `repriceOrders = false`

### Requirement: Màn hình nhập giá theo ngày
Màn hình món SHALL có nút "Nhập giá theo ngày" chỉ hiện với admin, mở bảng mọi món đang bán theo ngày áp dụng (mặc định hôm nay) và mức giá đã chọn. Mỗi món SHALL hiện giá bán và giá vốn (= giá − lãi) đang hiệu lực tại ngày đó, ô giá vốn mới (trống), ô giá bán (điền sẵn giá hiện tại), và % lãi tính ngay khi nhập kèm cảnh báo (không chặn) khi < 10% hoặc > 80%. Chỉ món có nhập giá vốn mới hoặc đổi giá bán SHALL được gửi đi.

#### Scenario: Chỉ đổi giá vốn
- **WHEN** "Ngô ngọt" đang hiệu lực giá 15.000đ lãi 6.000đ, admin nhập vốn mới 10.000đ và không sửa giá bán
- **THEN** màn hình hiện vốn cũ 9.000đ, % lãi 33,3% và lô gửi đi có "Ngô ngọt" giá 15.000đ vốn 10.000đ

#### Scenario: Món không thay đổi
- **WHEN** admin không nhập gì ở dòng "Cánh gà"
- **THEN** lô gửi đi không có "Cánh gà" và "Cánh gà" không có mức giá mới

#### Scenario: Món chưa có giá
- **WHEN** món chưa có giá hiệu lực tại ngày đã chọn và admin nhập vốn 8.000đ mà không nhập giá bán
- **THEN** màn hình báo dòng đó thiếu giá bán và không cho lưu

### Requirement: Đổi tên hoặc đơn vị món không đổi dòng đơn đã lưu
Sửa tên hoặc đơn vị món (`PATCH /products/:id`) và ghép món MUST không đổi tên món và đơn vị đã lưu trên các dòng đơn đã có.

#### Scenario: Đổi tên món
- **WHEN** món "Ngô ngọt" có dòng đơn ngày 10/12/2026 và admin đổi tên món thành "Ngô ngọt Mỹ"
- **THEN** dòng đơn ngày 10/12/2026 vẫn hiện "Ngô ngọt"

#### Scenario: Ghép món
- **WHEN** admin ghép "Ngô ngọt ngày 20/11" vào "Ngô ngọt"
- **THEN** các dòng đơn của món bị ghép chuyển sang món "Ngô ngọt" nhưng vẫn hiện tên "Ngô ngọt ngày 20/11"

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
