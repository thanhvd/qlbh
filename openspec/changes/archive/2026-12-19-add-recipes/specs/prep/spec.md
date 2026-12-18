# Spec Delta

## ADDED Requirements

### Requirement: Danh sách đi chợ theo ngày
`GET /prep/:date/shopping` SHALL lấy tổng số lượng từng món của các đơn tính trong soạn hàng ngày đó (cùng điều kiện với tổng theo món) và bung xuống nguyên liệu thô theo capability `recipes`. Kết quả gồm: nguyên liệu thô (tên, đơn vị, lượng cần), bán thành phẩm cần làm (tên, đơn vị, lượng), và các món hoặc bán thành phẩm chưa có công thức kèm lượng cần. Mỗi danh sách sắp theo tên tiếng Việt, lượng làm tròn 3 chữ số thập phân.

#### Scenario: Ngày có hai món dùng chung nước sốt
- **WHEN** ngày 20/12 có các đơn không huỷ tổng 16 hộp "Chân gà sả tắc" và 5 hộp "Sụn gà sốt tắc", cả hai món đều có công thức dùng "Nước sốt tắc"
- **THEN** danh sách đi chợ có dòng "Nước sốt tắc" trong phần cần làm, và lượng tắc, đường, chân gà, sụn gà đã cộng dồn từ cả hai món

#### Scenario: Đơn huỷ không tính
- **WHEN** một đơn ngày 20/12 có trạng thái giao `cancelled`
- **THEN** số lượng món của đơn đó không được tính vào danh sách đi chợ

### Requirement: Tiền nguyên liệu trên danh sách đi chợ
Với admin, mỗi nguyên liệu thô trong danh sách đi chợ SHALL kèm thành tiền dự kiến theo giá hiệu lực tại ngày soạn hàng, và danh sách SHALL kèm tổng tiền dự kiến. Nguyên liệu không có giá thì thành tiền để trống, và tổng tiền MUST là không tính được kèm tên các nguyên liệu thiếu giá. Người không phải admin MUST không nhận được các giá trị tiền này.

#### Scenario: Thiếu giá một nguyên liệu
- **WHEN** danh sách đi chợ ngày 20/12 có "Sả" chưa có giá tại 20/12
- **THEN** dòng "Sả" không có thành tiền và tổng tiền hiện "Chưa tính được, thiếu giá: Sả"

#### Scenario: Nhân viên xem danh sách đi chợ
- **WHEN** người dùng vai trò `entry` mở danh sách đi chợ
- **THEN** họ thấy tên, đơn vị và lượng cần của nguyên liệu nhưng không thấy tiền

### Requirement: Phần Đi chợ trên màn Soạn hàng
Màn Soạn hàng SHALL có phần "Đi chợ" cho ngày đang xem, hiển thị ba nhóm: "Nguyên liệu cần mua", "Bán thành phẩm cần làm" và "Chưa có công thức". Nhóm rỗng thì ẩn. Phần này MUST được in cùng khi bấm "In A4". Danh sách MUST tự cập nhật khi đơn của ngày, công thức hoặc giá nguyên liệu thay đổi.

#### Scenario: Thêm đơn làm đổi lượng cần mua
- **WHEN** máy A đang mở phần Đi chợ ngày 20/12 và máy B thêm đơn 8 hộp "Chân gà sả tắc" cho ngày 20/12
- **THEN** máy A thấy lượng chân gà cần mua tăng mà không phải tải lại trang

#### Scenario: Ngày không có món nào có công thức
- **WHEN** ngày đang xem có đơn nhưng không món nào có công thức
- **THEN** phần Đi chợ chỉ hiện nhóm "Chưa có công thức" với các món và lượng cần
