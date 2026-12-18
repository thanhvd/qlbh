# recipes Specification

## Purpose
Quản lý nguyên liệu (thô và bán thành phẩm), giá nguyên liệu theo ngày áp dụng và công thức lồng của món và bán thành phẩm. Từ đó tính giá vốn theo công thức tại một ngày và bung nhu cầu món xuống nguyên liệu thô cần mua.

## Requirements

### Requirement: Quản lý nguyên liệu
Hệ thống SHALL cho admin tạo nguyên liệu (`POST /ingredients`: tên, đơn vị, loại `raw` = thô hoặc `semi` = bán thành phẩm, ghi chú) và sửa nguyên liệu (`PATCH /ingredients/:id`: tên, đơn vị, ghi chú). Loại MUST không đổi được sau khi tạo. Tên MUST không trùng với nguyên liệu chưa xoá (không phân biệt hoa thường, sau khi cắt khoảng trắng hai đầu). `GET /ingredients` SHALL trả các nguyên liệu chưa xoá, sắp theo tên tiếng Việt.

#### Scenario: Tạo nguyên liệu trùng tên
- **WHEN** admin tạo nguyên liệu "sả" trong khi đã có nguyên liệu "Sả"
- **THEN** hệ thống trả lỗi 400 `Đã có nguyên liệu "Sả"` và không tạo

#### Scenario: Nhân viên nhập đơn tạo nguyên liệu
- **WHEN** người dùng vai trò `entry` gọi `POST /ingredients`
- **THEN** hệ thống từ chối với lỗi 403 "Không có quyền"

### Requirement: Xoá nguyên liệu
Hệ thống SHALL cho admin xoá nguyên liệu (`DELETE /ingredients/:id`) bằng xoá mềm: bản ghi giữ trong DB, không còn trong danh sách, không chọn được trong công thức. Khi nguyên liệu còn nằm trong một công thức chưa xoá, hệ thống MUST từ chối với lỗi 400 liệt kê tên các món hoặc bán thành phẩm đang dùng nó. Xoá bán thành phẩm SHALL xoá luôn công thức của nó.

#### Scenario: Xoá nguyên liệu đang dùng
- **WHEN** admin xoá "Tắc" trong khi công thức "Nước sốt tắc" và "Chân gà sả tắc" có dùng tắc
- **THEN** hệ thống trả lỗi 400 "Nguyên liệu đang dùng trong: Chân gà sả tắc, Nước sốt tắc" và không xoá

#### Scenario: Thêm lại tên đã xoá
- **WHEN** nguyên liệu "Riềng" đã bị xoá và admin tạo nguyên liệu mới tên "Riềng"
- **THEN** nguyên liệu mới được tạo

### Requirement: Giá nguyên liệu thô theo ngày áp dụng
Admin SHALL thêm giá cho nguyên liệu thô (`POST /ingredients/:id/prices`: ngày áp dụng, giá vốn một đơn vị bằng số nguyên đồng > 0). Không ghi ngày thì dùng hôm nay (giờ Việt Nam). Hệ thống MUST từ chối thêm giá cho bán thành phẩm và hai mức giá chưa xoá cùng nguyên liệu, cùng ngày. Xoá giá (`DELETE /ingredients/prices/:priceId`) MUST là xoá mềm. Chi tiết nguyên liệu SHALL trả lịch sử giá, mới nhất trước.

#### Scenario: Thêm giá trùng ngày
- **WHEN** admin thêm giá cho "Chân gà" áp dụng 15/12 trong khi đã có giá áp dụng 15/12
- **THEN** hệ thống trả lỗi 400 "Đã có giá cùng nguyên liệu, cùng ngày áp dụng"

#### Scenario: Thêm giá cho bán thành phẩm
- **WHEN** admin thêm giá cho "Nước sốt tắc" (loại bán thành phẩm)
- **THEN** hệ thống trả lỗi 400 "Bán thành phẩm lấy giá từ công thức"

#### Scenario: Giá vốn không hợp lệ
- **WHEN** admin thêm giá 0đ cho "Sả"
- **THEN** hệ thống trả lỗi 400 "Giá phải > 0" và không lưu

### Requirement: Tra giá nguyên liệu hiệu lực
Giá hiệu lực của nguyên liệu thô tại một ngày SHALL là mức giá chưa xoá có ngày áp dụng lớn nhất nhưng không sau ngày đó. Không có mức nào như vậy thì nguyên liệu không có giá tại ngày đó. Danh sách nguyên liệu (`GET /ingredients?date=`) SHALL trả giá hiệu lực tại `date` (mặc định hôm nay).

#### Scenario: Giá chợ tăng giữa tháng
- **WHEN** "Chân gà" có giá 80.000đ/kg từ 01/12 và 90.000đ/kg từ 15/12, tra giá ngày 14/12
- **THEN** giá hiệu lực là 80.000đ/kg

#### Scenario: Tra giá bỏ qua mức đã xoá
- **WHEN** admin xoá mức 90.000đ áp dụng 15/12 của "Chân gà" rồi tra giá ngày 20/12
- **THEN** giá hiệu lực là 80.000đ/kg

### Requirement: Lưu công thức
Admin SHALL lưu công thức cho món (`PUT /products/:id/recipe`) hoặc cho bán thành phẩm (`PUT /ingredients/:id/recipe`), mỗi món hoặc bán thành phẩm tối đa một công thức. Công thức gồm sản lượng một mẻ (theo đơn vị của món hoặc bán thành phẩm), danh sách dòng (nguyên liệu, số lượng theo đơn vị nguyên liệu) và ba phần text: sơ chế, chế biến, nấu. Lưu MUST thay toàn bộ công thức cũ. `DELETE` cùng đường dẫn SHALL bỏ công thức.

#### Scenario: Lưu công thức chân gà
- **WHEN** admin lưu cho món "Chân gà sả tắc" (đơn vị hộp): 1 mẻ ra 8 hộp, dòng chân gà 2 kg, sả 10 cây, nước sốt tắc 0,4 lít, kèm phần sơ chế "rửa, chặt móng"
- **THEN** `GET /products/:id/recipe` trả đúng sản lượng 8, ba dòng nguyên liệu và các phần text đã lưu

#### Scenario: Lưu lại thay toàn bộ dòng
- **WHEN** công thức có ba dòng và admin lưu lại chỉ với hai dòng
- **THEN** công thức chỉ còn hai dòng đó

### Requirement: Kiểm tra công thức
Hệ thống MUST từ chối lưu công thức (lỗi 400, không đổi dữ liệu) khi: sản lượng một mẻ ≤ 0 ("Sản lượng mẻ phải > 0"), không có dòng nào ("Công thức cần ít nhất một nguyên liệu"), số lượng một dòng ≤ 0 ("Số lượng phải > 0"), một nguyên liệu xuất hiện hai dòng ("Nguyên liệu X bị lặp"), dòng trỏ tới nguyên liệu đã xoá hoặc không tồn tại ("Không tìm thấy nguyên liệu"), hoặc bán thành phẩm dùng chính nó.

#### Scenario: Nguyên liệu lặp
- **WHEN** admin lưu công thức có hai dòng "Sả"
- **THEN** hệ thống trả lỗi 400 "Nguyên liệu Sả bị lặp"

#### Scenario: Sản lượng bằng 0
- **WHEN** admin lưu công thức với sản lượng mẻ 0
- **THEN** hệ thống trả lỗi 400 "Sản lượng mẻ phải > 0"

### Requirement: Chặn công thức vòng tròn
Khi lưu công thức của bán thành phẩm, hệ thống MUST từ chối nếu sau khi lưu có một chuỗi bán thành phẩm dùng nhau quay về chính nó, với lỗi 400 nêu chuỗi đó dạng "Công thức vòng tròn: A → B → A".

#### Scenario: Hai nước sốt dùng nhau
- **WHEN** công thức "Sốt A" dùng "Sốt B", và admin lưu công thức "Sốt B" có dùng "Sốt A"
- **THEN** hệ thống trả lỗi 400 "Công thức vòng tròn: Sốt B → Sốt A → Sốt B" và công thức "Sốt B" giữ nguyên

### Requirement: Giá vốn theo công thức
Giá vốn một đơn vị của món hoặc bán thành phẩm tại ngày D SHALL bằng tổng (số lượng dòng × giá một đơn vị của nguyên liệu tại D) chia cho sản lượng mẻ. Giá nguyên liệu thô là giá hiệu lực tại D. Giá bán thành phẩm là giá vốn theo công thức của nó tại D, tính đệ quy. Kết quả chỉ làm tròn đến đồng ở bước cuối. `GET /products/:id/recipe?date=` và `GET /ingredients/:id/recipe?date=` SHALL trả giá vốn một đơn vị và thành tiền từng dòng.

#### Scenario: Món dùng nước sốt
- **WHEN** "Nước sốt tắc" 1 mẻ ra 2 lít gồm tắc 0,5 kg × 40.000đ và đường 0,3 kg × 20.000đ; "Chân gà sả tắc" 1 mẻ ra 8 hộp gồm chân gà 2 kg × 80.000đ và nước sốt tắc 0,4 lít; tra ngày D
- **THEN** giá nước sốt là 13.000đ/lít và giá vốn chân gà sả tắc là (160.000 + 5.200) / 8 = 20.650đ/hộp

### Requirement: Thiếu dữ liệu để tính giá vốn
Khi có nguyên liệu thô không có giá tại D, hoặc bán thành phẩm chưa có công thức, ở bất kỳ tầng nào, giá vốn MUST là không tính được (null) và không coi phần thiếu là 0đ. Kết quả SHALL kèm danh sách tên nguyên liệu hoặc bán thành phẩm gây thiếu, không lặp tên.

#### Scenario: Thiếu giá sả
- **WHEN** công thức "Chân gà sả tắc" dùng "Sả" và "Sả" chưa có giá nào áp dụng tới ngày D
- **THEN** giá vốn tại D là null và danh sách thiếu là ["Sả"]

#### Scenario: Thiếu sâu trong bán thành phẩm
- **WHEN** món dùng "Nước sốt tắc" và công thức nước sốt dùng "Đường" chưa có giá tại D
- **THEN** giá vốn món tại D là null và danh sách thiếu có "Đường"

### Requirement: Bung nhu cầu xuống nguyên liệu thô
Với một tập (món, số lượng), hệ thống SHALL tính lượng cần của từng nguyên liệu thô bằng cách nhân số lượng món / sản lượng mẻ với từng dòng, bung đệ quy qua bán thành phẩm và cộng dồn theo nguyên liệu. Lượng từng bán thành phẩm cần làm SHALL được cộng dồn và trả riêng. Món hoặc bán thành phẩm chưa có công thức SHALL được trả trong danh sách "chưa có công thức" kèm lượng cần, không bị bỏ qua.

#### Scenario: Hai món dùng chung nước sốt
- **WHEN** cần 16 hộp "Chân gà sả tắc" (8 hộp/mẻ, nước sốt 0,4 lít/mẻ) và 5 hộp "Sụn gà sốt tắc" (5 hộp/mẻ, nước sốt 0,3 lít/mẻ); nước sốt 2 lít/mẻ dùng tắc 0,5 kg
- **THEN** cần làm 1,1 lít nước sốt tắc và lượng tắc cần từ nước sốt là 0,275 kg

#### Scenario: Món chưa có công thức
- **WHEN** cần 10 bắp "Ngô nếp" và món này chưa có công thức
- **THEN** kết quả có "Ngô nếp" 10 bắp trong danh sách chưa có công thức

### Requirement: Quyền xem công thức và ẩn tiền
Admin và nhân viên nhập đơn SHALL xem được danh sách nguyên liệu và công thức (dòng, số lượng, các phần text). Mọi giá trị tiền của nguyên liệu, công thức và danh sách đi chợ MUST nằm trong khoá có chữ `cost` để bị loại khỏi response gửi người dùng không phải admin. Chỉ admin được tạo, sửa, xoá nguyên liệu, giá nguyên liệu và công thức.

#### Scenario: Nhân viên xem công thức
- **WHEN** người dùng vai trò `entry` gọi `GET /products/:id/recipe`
- **THEN** response có sản lượng mẻ, các dòng và số lượng, các phần text nhưng không có giá vốn hay thành tiền

### Requirement: Màn hình Công thức
Web SHALL có trang "Công thức" cho admin và nhân viên nhập đơn, gồm tab "Món" (mọi món đang bán, đánh dấu món chưa có công thức) và tab "Nguyên liệu" (thô và bán thành phẩm, kèm giá hiện tại với admin). Bấm một món hoặc bán thành phẩm SHALL mở hộp thoại xem và sửa công thức. Với admin, hộp thoại hiện thành tiền từng dòng, giá vốn một đơn vị và danh sách thiếu khi không tính được. Nhân viên chỉ xem.

#### Scenario: Admin sửa công thức
- **WHEN** admin mở công thức "Chân gà sả tắc", đổi chân gà từ 2 kg thành 2,2 kg rồi lưu
- **THEN** hộp thoại hiện giá vốn một hộp mới tính theo 2,2 kg

#### Scenario: Thiếu giá trên hộp thoại
- **WHEN** admin mở công thức có nguyên liệu "Sả" chưa có giá
- **THEN** hộp thoại hiện "Chưa tính được giá vốn, thiếu giá: Sả"
