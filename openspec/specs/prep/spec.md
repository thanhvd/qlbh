# prep Specification

## Purpose
Màn hình Soạn hàng cho biết trong một ngày cần chuẩn bị bao nhiêu mỗi món (tổng và theo từng ca), tóm tắt ngày, cho đánh dấu món đã soạn, in danh sách giao và nhãn dán túi. API ở `apps/api/src/prep/`, giao diện ở `apps/web/src/pages/Prep.tsx`.

## Requirements

### Requirement: Tổng theo món trong ngày
Hệ thống SHALL tổng hợp qua `GET /prep/:date` mọi đơn của ngày chưa xoá và không ở trạng thái `cancelled` (kể cả đơn "Tự lấy"). Với mỗi món, hệ thống MUST trả về tổng số lượng, số đơn khác nhau có món đó, doanh thu (tổng thành tiền các dòng món), số lượng theo từng ca (khoá là số phút của ca, đơn chưa có ca dùng khoá `none`) và trạng thái đã soạn; danh sách món MUST được sắp theo tên theo thứ tự tiếng Việt. Chỉ admin và nhân viên nhập đơn được gọi các endpoint soạn hàng.

#### Scenario: Cùng món ở hai ca
- **WHEN** ngày có đơn A ca 6h đặt 2 hộp chân gà và đơn B ca 7h đặt 3 hộp chân gà
- **THEN** dòng "chân gà" có tổng 5, số đơn 2, cột 6h là 2 và cột 7h là 3

#### Scenario: Đơn huỷ không cần soạn
- **WHEN** một đơn trong ngày có trạng thái giao `cancelled`
- **THEN** các món của đơn đó không được cộng vào tổng soạn hàng

### Requirement: Cột ca và gộp theo lượt ship
Hệ thống SHALL trả về danh sách các ca thực tế có đơn trong ngày, sắp tăng dần với "Chưa xếp ca" ở cuối, cùng `mergeWindow` của tham số xếp ship. Khi bật công tắc "Gộp theo lượt ship", màn hình MUST gộp các cột ca cách ca mở lượt không quá `mergeWindow` phút thành một cột (nhãn dạng "6h–6h15") giống cách chia lượt khi xếp ship; cột "Chưa xếp ca" luôn đứng riêng.

#### Scenario: Gộp cột 6h và 6h15
- **WHEN** ngày có ca 6h, 6h15, 7h, `mergeWindow = 15` và người dùng bật "Gộp theo lượt ship"
- **THEN** bảng có cột "6h–6h15" bằng tổng hai ca và cột "7h"

### Requirement: Tóm tắt ngày
Hệ thống SHALL trả về số đơn, doanh thu dự kiến (tổng tiền đơn), lãi dự kiến, số đơn theo tòa (đơn không có tòa tính vào "—") và số đơn chưa xếp ca. Lãi MUST bị loại khỏi response với người dùng không phải admin và chỉ hiện trên màn hình cho admin.

#### Scenario: Nhân viên nhập đơn không thấy lãi
- **WHEN** người dùng vai trò `entry` mở màn hình Soạn hàng
- **THEN** họ thấy số đơn, doanh thu dự kiến, chưa xếp ca, theo tòa nhưng không thấy "Lãi dự kiến"

### Requirement: Đánh dấu món đã soạn
Hệ thống SHALL cho đánh dấu hoặc bỏ đánh dấu một món đã soạn trong một ngày qua `POST /prep/:date/check` (`productId`, `checked`); trạng thái được lưu theo cặp (ngày, món) và MUST phát sự kiện realtime để màn hình khác cập nhật. Món đã soạn hiện mờ và gạch ngang.

#### Scenario: Tích món đã soạn
- **WHEN** người dùng tích ô "Soạn" của một món
- **THEN** lần tải lại trang Soạn hàng của ngày đó món vẫn ở trạng thái đã soạn
- **AND** ngày khác không bị ảnh hưởng

### Requirement: Danh sách giao theo tuyến
Màn hình Soạn hàng SHALL liệt kê các đơn không huỷ của ngày, nhóm theo phương án xếp ship nếu có: theo lượt ship của ngày (thứ tự lượt), trong mỗi lượt theo người ship theo thứ tự ưu tiên với tiêu đề gồm tên và lượt riêng của người đó, trong mỗi người theo thứ tự giao; đơn "Tự lấy" vào nhóm "Tự lấy"; đơn chưa có trong phương án vào nhóm "Chưa xếp ship" (sắp theo ca, mã tòa, phòng). Mỗi dòng MUST hiện nhãn tuyến đầy đủ dạng "Thành (1.2)", mã đơn, ca, tòa/phòng, khách, tóm tắt món, ghi chú, tổng tiền và "Đã thu" hoặc "Thu tiền".

#### Scenario: Ngày chưa xếp ship
- **WHEN** ngày chưa có phương án xếp ship
- **THEN** mọi đơn giao nằm trong nhóm "Chưa xếp ship" và đơn tự lấy nằm trong nhóm "Tự lấy"

#### Scenario: Người ship theo ưu tiên và lượt riêng
- **WHEN** lượt ship 6h–6h15 có Lâm (ưu tiên 2, lượt riêng 1) và Thành (ưu tiên 1, lượt riêng 1), lượt 7h chỉ có Thành (lượt riêng 2)
- **THEN** lượt 6h–6h15 hiện nhóm Thành · lượt 1 trước nhóm Lâm · lượt 1, lượt 7h hiện nhóm Thành · lượt 2
- **AND** các dòng của Thành ở lượt 7h có nhãn "Thành (2.1)", "Thành (2.2)", …

### Requirement: In A4 và bill giao hàng
Màn hình Soạn hàng SHALL có nút "In A4" in trang hiện tại, nút "In bill" mở PDF bill giao hàng của cả ngày và nút "In bill mới/đã sửa" mở PDF chỉ gồm đơn mới hoặc đã sửa từ lần in trước (capability `delivery-bill`). Nút "In nhãn túi" không còn. Hai nút in bill MUST bị vô hiệu khi ngày không có đơn không huỷ.

#### Scenario: In bill cho 12 đơn
- **WHEN** ngày có 12 đơn không huỷ và người dùng bấm "In bill"
- **THEN** trình duyệt mở PDF 2 trang A4 gồm 12 bill và 8 bill trống

#### Scenario: Ngày không có đơn
- **WHEN** ngày đang xem không có đơn không huỷ
- **THEN** nút "In bill" và "In bill mới/đã sửa" bị vô hiệu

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

### Requirement: Tồn và cần nấu thêm theo món
Với mỗi món trong `GET /prep/:date`, hệ thống SHALL trả `stock` = tồn dùng được cho ngày D và `toMake` = max(0, tổng cần soạn − `stock`). Tồn dùng được = số còn của các lô có HSD trống hoặc ≥ D, tính từ mọi phiếu kho và lượng ra trước ngày D cộng phiếu nhập, nấu của ngày D, trừ phần thiếu. Món chưa theo dõi kho có `stock = null` và `toMake` = tổng cần soạn.

#### Scenario: Chân gà còn tồn
- **WHEN** ngày 20/12 cần soạn 25 hộp "Chân gà sả tắc" và cuối ngày 19/12 có 8 hộp trong các lô HSD ≥ 20/12
- **THEN** dòng "Chân gà sả tắc" có `stock = 8`, `toMake = 17`

#### Scenario: Ngô hôm qua còn hạn
- **WHEN** ngày 20/12 cần 40 bắp ngô, lô ngô hôm 19/12 HSD 20/12 còn 6 bắp và lô ngô hôm 18/12 HSD 19/12 còn 3 bắp
- **THEN** dòng ngô có `stock = 6`, `toMake = 34`

#### Scenario: Đã nấu đủ trong ngày
- **WHEN** ngày 20/12 cần 40 phần "Bánh đúc" và đã có phiếu nấu 45 phần ngày 20/12
- **THEN** dòng bánh đúc có `stock = 45`, `toMake = 0`

#### Scenario: Món chưa theo dõi kho
- **WHEN** món "Khoai lang" chưa từng có phiếu kho và ngày 20/12 cần 30 củ
- **THEN** dòng khoai có `stock = null`, `toMake = 30`

### Requirement: Cột Tồn và Cần nấu thêm trên màn Soạn hàng
Bảng món ở màn Soạn hàng SHALL có thêm cột "Tồn" và "Cần nấu thêm" sau cột tổng. Món chưa theo dõi kho hiện "—" ở cột Tồn. Tồn âm hiện màu đỏ. "Cần nấu thêm" bằng 0 hiện mờ.

#### Scenario: Món đủ hàng
- **WHEN** món "Ngô nếp" cần 40 và tồn 45
- **THEN** cột Cần nấu thêm hiện 0 màu mờ
