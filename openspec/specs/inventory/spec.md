# inventory Specification

## Purpose
Theo dõi hàng trong kho của shop (thành phẩm, bán thành phẩm, nguyên liệu thô) theo từng lô có ngày sản xuất và hạn sử dụng, ghi nhập, nấu, huỷ, kiểm kê, và tính số còn theo FEFO từ phiếu kho và đơn hàng.

## Requirements
### Requirement: Hạn dùng mặc định
Món và nguyên liệu (thô và bán thành phẩm) SHALL có trường hạn dùng mặc định `shelfLifeDays`: số nguyên ≥ 0 hoặc trống. Admin sửa trường này qua `PATCH /products/:id` và `PATCH /ingredients/:id`. Giá trị âm hoặc không phải số nguyên MUST bị từ chối với lỗi 400.

#### Scenario: Đặt hạn dùng cho chân gà
- **WHEN** admin sửa món "Chân gà sả tắc" với `shelfLifeDays = 8`
- **THEN** chi tiết món trả `shelfLifeDays = 8`

#### Scenario: Hạn dùng âm
- **WHEN** admin sửa món với `shelfLifeDays = -1`
- **THEN** hệ thống trả lỗi 400 và không lưu

### Requirement: Ghi phiếu nhập
Người dùng SHALL ghi phiếu nhập (`POST /stock/entries`, `kind = in`) cho một món, một nguyên liệu thô hoặc một bán thành phẩm, gồm: ngày, số lượng > 0, NSX, HSD, giá nhập một đơn vị (số nguyên đồng > 0, tuỳ chọn) và ghi chú. Mỗi phiếu nhập là một lô. Giá nhập MUST chỉ lưu trên phiếu và MUST NOT tạo hay sửa giá nguyên liệu.

#### Scenario: Nhập chân gà sống có giá
- **WHEN** admin nhập 5 kg "Chân gà" ngày 18/12, giá nhập 85.000đ/kg
- **THEN** có một lô "Chân gà" 5 kg ngày 18/12 với giá nhập 85.000đ/kg
- **AND** bảng giá nguyên liệu của "Chân gà" không đổi

#### Scenario: Số lượng không hợp lệ
- **WHEN** người dùng ghi phiếu nhập với số lượng 0
- **THEN** hệ thống trả lỗi 400 "Số lượng phải > 0" và không lưu

### Requirement: NSX và HSD của lô
Khi ghi phiếu nhập hoặc nấu, NSX SHALL mặc định là ngày của phiếu. HSD SHALL mặc định là NSX + `shelfLifeDays` của mặt hàng; mặt hàng không có hạn dùng mặc định thì HSD để trống, nghĩa là lô không hết hạn. Người dùng sửa được cả hai. HSD trước NSX MUST bị từ chối với lỗi 400 "HSD phải từ NSX trở đi".

#### Scenario: HSD tự điền
- **WHEN** người dùng ghi nấu 30 hộp "Chân gà sả tắc" (hạn dùng mặc định 8 ngày) ngày 18/12 và không nhập NSX, HSD
- **THEN** lô có NSX 18/12 và HSD 26/12

#### Scenario: Muối không có hạn
- **WHEN** người dùng nhập 1 kg "Muối" (không có hạn dùng mặc định) và không nhập HSD
- **THEN** lô có HSD trống và không bao giờ bị coi là hết hạn

#### Scenario: HSD trước NSX
- **WHEN** người dùng ghi lô có NSX 18/12 và HSD 17/12
- **THEN** hệ thống trả lỗi 400 "HSD phải từ NSX trở đi"

### Requirement: Ghi phiếu nấu
Người dùng SHALL ghi phiếu nấu (`kind = produce`) cho một món hoặc một bán thành phẩm, gồm ngày, số lượng thành phẩm > 0, NSX, HSD, ghi chú và danh sách nguyên liệu bị trừ. Mỗi phiếu nấu là một lô. Nấu nguyên liệu thô MUST bị từ chối với lỗi 400 "Nguyên liệu thô chỉ nhập, không nấu".

#### Scenario: Nấu nguyên liệu thô
- **WHEN** người dùng ghi phiếu nấu cho "Sả" (nguyên liệu thô)
- **THEN** hệ thống trả lỗi 400 "Nguyên liệu thô chỉ nhập, không nấu"

### Requirement: Trừ nguyên liệu theo công thức khi nấu
Khi ghi phiếu nấu mà không gửi danh sách nguyên liệu bị trừ, hệ thống SHALL trừ mỗi dòng trực tiếp trong công thức của mặt hàng theo `số lượng dòng × số lượng nấu ÷ sản lượng mẻ`, làm tròn 3 chữ số. Bán thành phẩm trong công thức bị trừ từ tồn của chính nó, không bung xuống nguyên liệu thô. Có gửi danh sách thì hệ thống dùng đúng danh sách đó. Mặt hàng chưa có công thức thì nấu không trừ gì.

#### Scenario: Nấu chân gà trừ nước sốt
- **WHEN** công thức "Chân gà sốt Thái" ra 10 hộp/mẻ, gồm 1,5 kg "Chân gà" và 0,5 lít "Nước sốt Thái" (bán thành phẩm), người dùng nấu 20 hộp và không gửi danh sách trừ
- **THEN** phiếu nấu trừ 3 kg "Chân gà" và 1 lít "Nước sốt Thái"
- **AND** không trừ nguyên liệu thô của "Nước sốt Thái"

#### Scenario: Xem trước lượng trừ
- **WHEN** người dùng mở form nấu 20 hộp "Chân gà sốt Thái"
- **THEN** `GET /stock/usage-preview` trả 3 kg "Chân gà" và 1 lít "Nước sốt Thái" để người dùng sửa trước khi lưu

#### Scenario: Món chưa có công thức
- **WHEN** người dùng nấu 50 phần "Bánh đúc" (chưa có công thức)
- **THEN** phiếu nấu được lưu, không trừ nguyên liệu nào

### Requirement: Lượng trừ được chụp lại lúc nấu
Danh sách nguyên liệu bị trừ SHALL được lưu cùng phiếu nấu. Sửa hoặc bỏ công thức sau đó MUST NOT đổi lượng đã trừ của các phiếu nấu đã có.

#### Scenario: Sửa công thức sau khi nấu
- **WHEN** phiếu nấu ngày 18/12 đã trừ 3 kg "Chân gà" và admin sửa công thức thành 1,8 kg mỗi mẻ
- **THEN** phiếu nấu ngày 18/12 vẫn trừ 3 kg "Chân gà"

### Requirement: Huỷ hàng trong lô
Người dùng SHALL ghi huỷ (`kind = discard`) trên một lô với số lượng > 0 và lý do (`expired` hết hạn, `damaged` hỏng, `other` khác). "Huỷ cả lô" SHALL đặt số còn của lô về 0 vào cuối ngày huỷ, kể cả khi đơn trước ngày đó bị sửa về sau.

#### Scenario: Huỷ 2 hộp bị hỏng
- **WHEN** lô #15 còn 6 hộp và người dùng huỷ 2 hộp lý do hỏng ngày 19/12
- **THEN** từ cuối ngày 19/12 lô #15 còn 4 hộp

#### Scenario: Huỷ cả lô rồi đơn cũ bị xoá
- **WHEN** người dùng huỷ cả lô #15 ngày 22/12, sau đó một đơn ngày 20/12 đã lấy từ lô #15 bị xoá
- **THEN** lô #15 vẫn còn 0 từ cuối ngày 22/12

### Requirement: Kiểm kê theo lô
Người dùng SHALL ghi kiểm kê (`kind = count`) trên một lô với số đếm thực tế ≥ 0. Số đếm là số còn cuối ngày kiểm kê: từ cuối ngày đó, số còn của lô bằng số đếm, và hàng bán sau đó tiếp tục trừ vào. Response MUST trả phần lệch so với số hệ thống tính.

#### Scenario: Đếm thấy ít hơn
- **WHEN** hệ thống tính lô #18 còn 40 hộp cuối ngày 19/12 và người dùng kiểm kê 37 hộp
- **THEN** phiếu kiểm kê trả lệch −3, và lô #18 còn 37 hộp từ cuối ngày 19/12

### Requirement: Sửa và xoá phiếu kho
Người dùng SHALL sửa phiếu kho (`PATCH /stock/entries/:id`): ngày, số lượng, NSX, HSD, giá nhập, lý do, ghi chú, danh sách trừ của phiếu nấu. Không đổi được loại phiếu, mặt hàng hay lô. Chỉ admin SHALL xoá phiếu (`DELETE /stock/entries/:id`); xoá là xoá mềm. Xoá một lô MUST xoá mềm luôn các phiếu huỷ, kiểm kê của lô đó. Phiếu đã xoá MUST NOT được tính.

#### Scenario: Xoá lô có phiếu kiểm kê
- **WHEN** admin xoá lô #18 đang có một phiếu kiểm kê
- **THEN** lô #18 và phiếu kiểm kê đều bị xoá mềm, không còn trong tồn

#### Scenario: Nhân viên xoá phiếu
- **WHEN** người dùng vai trò `entry` gọi `DELETE /stock/entries/:id`
- **THEN** hệ thống từ chối với lỗi 403 "Không có quyền"

### Requirement: Tính số còn của lô theo FEFO
Số còn SHALL được tính lại từ phiếu kho chưa xoá, không lưu sẵn. Lượng ra gồm số lượng món trong đơn chưa xoá, không `cancelled` (theo ngày đơn) và lượng trừ của phiếu nấu. Lượng ra trong ngày D trừ vào lô có NSX ≤ D, HSD trống hoặc ≥ D, còn hàng, theo HSD sớm nhất (trống cuối cùng), rồi NSX, rồi lô tạo trước. Không ghi đơn nào lấy từ lô nào.

#### Scenario: Bán lô cũ trước
- **WHEN** chân gà sả tắc có lô #15 (HSD 22/12, còn 6) và lô #18 (HSD 26/12, còn 40), ngày 20/12 có đơn 10 hộp
- **THEN** sau ngày 20/12 lô #15 còn 0, lô #18 còn 36

#### Scenario: Sửa đơn thì tồn tự đúng
- **WHEN** đơn 10 hộp ngày 20/12 trong ví dụ trên bị sửa thành 4 hộp
- **THEN** lô #15 còn 2 và lô #18 còn 40

#### Scenario: Đơn huỷ không trừ kho
- **WHEN** một đơn ngày 20/12 có trạng thái `cancelled`
- **THEN** món trong đơn đó không bị trừ vào lô nào

### Requirement: Thứ tự trong một ngày
Trong cùng một ngày, hệ thống SHALL tính theo thứ tự: nhập và nấu, rồi bán và trừ nguyên liệu khi nấu, rồi huỷ và kiểm kê. Nhờ vậy nguyên liệu nhập và bán thành phẩm nấu trong ngày dùng được ngay cho phiếu nấu cùng ngày.

#### Scenario: Nhập rồi nấu cùng ngày
- **WHEN** kho hết "Chân gà" và ngày 18/12 có phiếu nhập 5 kg "Chân gà" và phiếu nấu trừ 3 kg "Chân gà"
- **THEN** sau ngày 18/12 lô "Chân gà" còn 2 kg

### Requirement: Lô đã hết hạn và tồn âm
Lô có HSD trước ngày D MUST NOT nhận lượng ra của ngày D; hàng còn trong lô đó vẫn tính vào tồn cho tới khi huỷ. Lượng ra không đủ lô để trừ SHALL thành phần thiếu, và tồn của mặt hàng bị âm. Phần thiếu SHALL được trừ vào các lô nhập hoặc nấu sau đó theo cùng thứ tự FEFO. Tồn âm MUST NOT chặn việc tạo hay sửa đơn.

#### Scenario: Bánh đúc hôm qua không bán cho hôm nay
- **WHEN** lô bánh đúc HSD 18/12 còn 5 phần và ngày 19/12 có đơn 3 phần bánh đúc nhưng chưa ghi nấu
- **THEN** lô HSD 18/12 vẫn còn 5 phần (đã hết hạn) và tồn bánh đúc có phần thiếu 3

#### Scenario: Ghi nấu muộn bù phần thiếu
- **WHEN** ngày 19/12 thiếu 3 phần bánh đúc và người dùng ghi nấu 40 phần ngày 20/12
- **THEN** lô ngày 20/12 còn 37 phần trước khi trừ đơn ngày 20/12, và phần thiếu về 0

### Requirement: Mặt hàng theo dõi kho
Một món, nguyên liệu hoặc bán thành phẩm SHALL được coi là đang theo dõi kho khi có ít nhất một phiếu kho chưa xoá. Mặt hàng chưa theo dõi MUST NOT hiện trên màn Kho và MUST NOT bị báo tồn âm, kể cả khi bị bán hoặc bị trừ khi nấu.

#### Scenario: Muối chưa từng nhập
- **WHEN** công thức có "Muối" nhưng chưa có phiếu kho nào cho muối, người dùng nấu một mẻ
- **THEN** màn Kho không có dòng "Muối" và không có cảnh báo tồn âm cho muối

### Requirement: Xem tồn kho
`GET /stock?date=` (mặc định hôm nay) SHALL trả mỗi mặt hàng đang theo dõi, gồm loại (món, thô, bán thành phẩm), tên, đơn vị, tồn cuối ngày (cộng các lô trừ phần thiếu), số đã hết hạn, số sắp hết hạn. `GET /stock/items/:key?date=` SHALL trả các lô (NSX, HSD, số ban đầu, số còn, giá nhập, trạng thái) và các phiếu kho của mặt hàng, mới nhất trước.

#### Scenario: Tồn cuối ngày
- **WHEN** chân gà sả tắc có lô #15 còn 6 và lô #18 còn 40 cuối ngày 19/12
- **THEN** `GET /stock?date=2026-12-19` trả tồn 46 cho "Chân gà sả tắc"

### Requirement: Trạng thái hạn của lô
Với ngày xem D, lô còn hàng SHALL có trạng thái: `expired` khi HSD < D, `expiring` khi D ≤ HSD ≤ D + 2 ngày, `ok` khi còn lại; lô hết hàng có trạng thái `empty`. `GET /stock/alerts?date=` SHALL trả các lô `expired` và `expiring` của mặt hàng đang theo dõi, sắp theo HSD tăng dần.

#### Scenario: Lô sắp hết hạn
- **WHEN** ngày xem 20/12 và lô #15 HSD 22/12 còn 6 hộp
- **THEN** lô #15 có trạng thái `expiring` và nằm trong `GET /stock/alerts`

#### Scenario: Lô đã hết hạn còn hàng
- **WHEN** ngày xem 23/12 và lô #15 HSD 22/12 còn 6 hộp
- **THEN** lô #15 có trạng thái `expired` và nằm trong `GET /stock/alerts`

### Requirement: Quyền kho và ẩn giá nhập
Admin và nhân viên nhập đơn (`entry`) SHALL xem tồn, ghi và sửa phiếu kho. Vai trò khác MUST bị từ chối với lỗi 403. Giá nhập MUST bị loại khỏi mọi response gửi người không phải admin.

#### Scenario: Nhân viên xem lô
- **WHEN** người dùng vai trò `entry` gọi `GET /stock/items/:key` của "Chân gà"
- **THEN** các lô trả về không có giá nhập

### Requirement: Màn hình Kho
Web SHALL có mục menu "Kho" cho admin và `entry`, gồm: khối cảnh báo hạn (lô hết hạn còn hàng, lô sắp hết hạn, mỗi lô có nút "Huỷ lô"); bảng tồn theo mặt hàng với bộ lọc loại, tồn âm hiện màu đỏ; bấm một mặt hàng mở danh sách lô và lịch sử phiếu; các nút "Nhập", "Nấu", "Kiểm kê". Form nấu SHALL hiện sẵn lượng trừ theo công thức và cho sửa.

#### Scenario: Huỷ lô từ cảnh báo
- **WHEN** khối cảnh báo hiện lô #15 hết hạn còn 6 hộp và người dùng bấm "Huỷ lô"
- **THEN** lô #15 được huỷ cả lô với lý do hết hạn và biến mất khỏi khối cảnh báo
