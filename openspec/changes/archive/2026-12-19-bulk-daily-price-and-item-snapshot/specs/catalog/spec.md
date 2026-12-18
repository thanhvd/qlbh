# Spec Delta

## ADDED Requirements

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
