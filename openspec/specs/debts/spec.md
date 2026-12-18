# debts Specification

## Purpose
Theo dõi công nợ trên từng đơn: xác định trạng thái và màu nợ, liệt kê và tổng hợp các đơn còn nợ, ghi số lần nhắc nợ, tạo tin đòi tiền và đánh dấu đã thu nợ.

## Requirements

### Requirement: Trạng thái nợ của đơn
Hệ thống SHALL xác định trạng thái nợ của mỗi đơn tại ngày hôm nay (giờ Asia/Ho_Chi_Minh) theo thứ tự: đơn đã huỷ là `cancelled` (không tính nợ); đơn đã thu là `paid`; đơn chưa thu và (đã giao hoặc ngày giao trước hôm nay) là `owing` (Còn nợ); còn lại là `notDelivered` (Chưa giao). Mỗi đơn trả về SHALL có `daysOwed = max(0, số ngày từ ngày giao đến hôm nay)` khi Còn nợ, ngược lại 0.

#### Scenario: Đơn hôm qua chưa đánh dấu giao
- **WHEN** đơn ngày giao là hôm qua, trạng thái giao `pending`, chưa thu
- **THEN** trạng thái nợ là `owing` và `daysOwed = 1`

#### Scenario: Đơn hôm nay chưa giao
- **WHEN** đơn ngày giao là hôm nay, chưa giao, chưa thu
- **THEN** trạng thái nợ là `notDelivered`

#### Scenario: Đơn huỷ
- **WHEN** đơn đã huỷ và chưa thu
- **THEN** trạng thái nợ là `cancelled` và đơn không tính vào nợ

### Requirement: Màu nợ
Hệ thống SHALL gán màu cho mỗi đơn theo quy ước sheet: `green` khi đã thu; khi Còn nợ thì `red` nếu đã nhắc từ 3 lần trở lên, `pink` nếu đã nhắc 1–2 lần, `none` (không màu) nếu chưa nhắc; `grey` cho đơn Chưa giao hoặc đã huỷ. Giao diện SHALL tô nền: xanh `#e8f5e9`, hồng `#fce4ec`, đỏ `#ef9a9a`, và chữ mờ cho đơn `grey`.

#### Scenario: Nhắc 3 lần
- **WHEN** đơn Còn nợ có `reminderCount = 3`
- **THEN** màu nợ là `red`

#### Scenario: Nhắc 1 lần
- **WHEN** đơn Còn nợ có `reminderCount = 1`
- **THEN** màu nợ là `pink`

### Requirement: Danh sách nợ
Hệ thống SHALL cho người dùng `admin`/`entry` xem danh sách nợ (`GET /debts`), sắp theo ngày giao rồi id, bỏ qua đơn đã xoá và đơn đã huỷ, có thể lọc theo `customerId`. Mặc định danh sách MUST chỉ gồm đơn Còn nợ (chưa thu và (đã giao hoặc ngày giao trước hôm nay)). Tham số `include` (danh sách ngăn bởi dấu phẩy, gồm `paid` và/hoặc `notDelivered`) SHALL thêm vào danh sách mọi đơn Đã thu (dù thu khi giao hay thu nợ sau) và/hoặc mọi đơn Chưa giao. Màn hình Thu nợ SHALL có hai bộ lọc bật/tắt độc lập "Đã thu" và "Chưa giao", mặc định tắt, và cho tìm không dấu theo tên khách, tòa, phòng và mã đơn (xem "Mã đơn ở Thu nợ").

#### Scenario: Lọc mặc định
- **WHEN** gọi `GET /debts` không có tham số
- **THEN** chỉ trả các đơn đang Còn nợ

#### Scenario: Xem cả đơn đã thu nợ
- **WHEN** gọi `GET /debts?include=paid`
- **THEN** kết quả gồm đơn Còn nợ và mọi đơn đã thu, kể cả đơn thu ngay khi giao mà chưa từng được nhắc, nhưng không gồm đơn Chưa giao

#### Scenario: Xem thêm đơn chưa giao
- **WHEN** người dùng bật bộ lọc "Chưa giao" và để tắt "Đã thu" trên màn Thu nợ
- **THEN** danh sách gồm đơn Còn nợ và đơn Chưa giao (chữ xám), không có đơn đã thu

#### Scenario: Đơn huỷ
- **WHEN** gọi `GET /debts?include=paid,notDelivered`
- **THEN** đơn đã huỷ không có trong kết quả

### Requirement: Tổng hợp công nợ
Hệ thống SHALL trả tổng hợp công nợ (`GET /debts/summary`) trên các đơn chưa xoá đang Còn nợ: tổng tiền còn nợ (tổng `total`), số đơn, số khách khác nhau, số đơn đã nhắc ít nhất 1 lần và số đơn đã nhắc từ 3 lần.

#### Scenario: Hai khách nợ
- **WHEN** khách A nợ 2 đơn 50.000đ và 30.000đ (đơn 30.000đ đã nhắc 3 lần), khách B nợ 1 đơn 20.000đ chưa nhắc
- **THEN** tổng hợp là tổng còn nợ 100.000đ, 3 đơn, 2 khách, 1 đơn đã nhắc, 1 đơn nhắc từ 3 lần

### Requirement: Ghi lần nhắc nợ
Hệ thống SHALL cho ghi nhắc nợ trên một hoặc nhiều đơn (`POST /debts/remind`, `delta` là `1` hoặc `-1`) trong một transaction, có audit. `delta = 1` SHALL tăng `reminderCount` thêm 1, đặt ngày nhắc gần nhất là hôm nay và lưu một bản ghi nhắc nợ. `delta = 1` MUST chỉ áp cho đơn Còn nợ (cùng điều kiện với danh sách nợ mặc định); có đơn không còn nợ trong lô thì trả lỗi 400 "Đơn `<mã đơn>` không còn nợ, không nhắc được" và không đơn nào trong lô được ghi. Giao diện SHALL vô hiệu nút "Nhắc" trên đơn không Còn nợ. `delta = -1` (bấm nhầm) SHALL chỉ có tác dụng khi `reminderCount > 0`: giảm 1, xoá bản ghi nhắc gần nhất, và đặt ngày nhắc gần nhất theo bản ghi nhắc còn lại mới nhất, hoặc bỏ trống nếu số lần nhắc về 0.

#### Scenario: Bấm nhầm nhắc
- **WHEN** đơn đã nhắc 1 lần và người dùng gửi `delta = -1`
- **THEN** `reminderCount` về 0 và ngày nhắc gần nhất bị xoá

#### Scenario: Giảm khi chưa nhắc
- **WHEN** đơn có `reminderCount = 0` và người dùng gửi `delta = -1`
- **THEN** số lần nhắc giữ nguyên 0

#### Scenario: Nhắc đơn đã thu
- **WHEN** người dùng gửi `delta = 1` cho một đơn Còn nợ và một đơn đã thu
- **THEN** hệ thống trả lỗi 400 "Đơn `<mã đơn đã thu>` không còn nợ, không nhắc được" và số lần nhắc của cả hai đơn giữ nguyên

### Requirement: Tin đòi tiền
Hệ thống SHALL tạo tin đòi tiền (`POST /debts/message`) chỉ gồm các đơn Còn nợ (chưa xoá, cùng điều kiện với danh sách nợ mặc định) trong các đơn được chọn; đơn Đã thu, Chưa giao hoặc đã huỷ được chọn kèm SHALL bị bỏ qua, không vào tin, không cộng vào tổng và không được +1 lần nhắc. Tin có dạng "`<tên khách>` ơi, đơn ngày `<dd/mm>[, dd/mm…] và <dd/mm>` tổng `<tổng tiền>`đ ạ" với các ngày không trùng, sắp tăng dần và tổng tiền định dạng `14.000đ`. Các đơn MUST thuộc cùng một khách, nếu không trả lỗi "Chỉ chọn đơn của một khách cho mỗi tin nhắn"; không có đơn Còn nợ nào trong các đơn được chọn trả lỗi 400 "Không có đơn còn nợ trong các đơn đã chọn". Mỗi lần tạo tin SHALL tự ghi +1 lần nhắc (kênh `copy`, lưu nội dung tin) cho từng đơn. Giao diện SHALL chép tin vào clipboard.

#### Scenario: Tin cho hai đơn
- **WHEN** chọn hai đơn của "Chị X" ngày 18/11 (85.000đ) và 20/11 (100.000đ)
- **THEN** tin là "Chị X ơi, đơn ngày 18/11 và 20/11 tổng 185.000đ ạ" và mỗi đơn được +1 lần nhắc

#### Scenario: Chọn kèm đơn đã thu và đơn chưa giao
- **WHEN** chọn đơn Còn nợ 02/12 (10.000đ), đơn đã thu 03/12 và đơn Chưa giao 04/12 của "Chị X"
- **THEN** tin là "Chị X ơi, đơn ngày 02/12 tổng 10.000đ ạ", chỉ đơn 02/12 được +1 lần nhắc

#### Scenario: Chọn đơn của hai khách
- **WHEN** các đơn được chọn thuộc hai khách khác nhau
- **THEN** hệ thống trả lỗi 400 "Chỉ chọn đơn của một khách cho mỗi tin nhắn"

### Requirement: Thu nợ
Hệ thống SHALL cho đánh dấu đã thu nợ cho một hoặc nhiều đơn (`POST /debts/pay` với `paid = true`, hình thức `cash`/`transfer` tuỳ chọn): mỗi đơn được ghi đã thu, ngày thu hôm nay, nguồn thu `debt` và hình thức là giá trị gửi lên hoặc giá trị cũ hoặc `cash`. `paid = false` SHALL hoàn tác: bỏ đã thu, xoá ngày thu, hình thức và nguồn thu. Cả lô MUST chạy trong một transaction (mỗi đơn có audit): một đơn lỗi (ví dụ không tồn tại) thì không đơn nào trong lô bị ghi. Màn hình Thu nợ SHALL có nút "Đã thu" cho từng đơn, "Thu hết" cho mọi đơn còn nợ của một khách, và thông báo kèm nút "Hoàn tác". Nút "Đã thu" và "Thu hết" SHALL cho chọn hình thức Tiền mặt hoặc Chuyển khoản. Đơn đã thu qua thu nợ SHALL hiện nhãn "✔ Thu nợ".

#### Scenario: Thu hết một khách
- **WHEN** người dùng bấm "Thu hết" cho khách có 2 đơn còn nợ
- **THEN** cả 2 đơn chuyển sang đã thu với `paidVia = debt` và màu nợ `green`

#### Scenario: Hoàn tác thu
- **WHEN** người dùng bấm "Hoàn tác" ngay sau khi thu
- **THEN** các đơn trở lại chưa thu và lại Còn nợ

#### Scenario: Một đơn trong lô lỗi
- **WHEN** người dùng thu nợ một lô gồm một đơn Còn nợ và một mã đơn không tồn tại
- **THEN** hệ thống trả lỗi 404 "Không tìm thấy đơn" và đơn Còn nợ vẫn chưa thu

#### Scenario: Thu bằng chuyển khoản
- **WHEN** người dùng chọn "Đã thu" → Chuyển khoản cho một đơn còn nợ
- **THEN** đơn có `paid = true`, `paidVia = debt`, `paymentMethod = transfer`

### Requirement: Ghi chú nợ
Hệ thống SHALL cho ghi hoặc sửa ghi chú nợ của từng đơn (qua `PATCH /orders/:id/status` với `debtNote`) và hiển thị ghi chú cùng ngày nhắc gần nhất trên thẻ đơn ở màn hình Thu nợ.

#### Scenario: Thêm ghi chú
- **WHEN** người dùng nhập ghi chú "hẹn cuối tuần" cho một đơn nợ
- **THEN** ghi chú được lưu và hiện dưới thẻ đơn

### Requirement: Xem nợ theo khách
Màn hình Thu nợ SHALL có chế độ "Theo khách": gom các đơn đang Còn nợ theo khách, sắp theo tổng nợ giảm dần, mỗi khách hiện số đơn, các ngày (dd/mm), tổng tiền và số lần nhắc lớn nhất trong các đơn ("Chưa nhắc" khi bằng 0).

#### Scenario: Khách nợ nhiều đơn
- **WHEN** khách A nợ đơn 18/11 (nhắc 1 lần) và 20/11 (nhắc 2 lần)
- **THEN** dòng của khách A hiện "2 đơn: 18/11, 20/11 · Đã nhắc 2 lần" cùng tổng tiền hai đơn

### Requirement: Nhóm tuổi nợ
Hệ thống SHALL phân nhóm tuổi nợ theo số ngày nợ: `0-3` khi ≤ 3 ngày, `4-7` khi từ 4 đến 7 ngày, `>7` khi trên 7 ngày.

#### Scenario: Nợ 5 ngày
- **WHEN** một đơn đã nợ 5 ngày
- **THEN** đơn thuộc nhóm tuổi nợ `4-7`

### Requirement: Mã đơn ở Thu nợ
Màn hình Thu nợ SHALL hiện mã đơn ở mỗi dòng, và ô tìm ở Thu nợ SHALL khớp mã đơn (đủ mã hoặc một phần mã, không phân biệt hoa thường) ngoài tên khách, tòa, phòng.

#### Scenario: Tìm theo mã đơn
- **WHEN** người dùng gõ `PTN-261205-0007` vào ô tìm ở Thu nợ và đơn đó đang Còn nợ
- **THEN** danh sách chỉ còn đơn `PTN-261205-0007`

#### Scenario: Tìm theo phần cuối mã
- **WHEN** người dùng gõ `0007` vào ô tìm ở Thu nợ
- **THEN** đơn `PTN-261205-0007` nằm trong kết quả
