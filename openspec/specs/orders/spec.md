# orders Specification

## Purpose
Ghi sổ đơn hàng theo ngày giao: tạo, sửa, nhân bản, xoá đơn; chốt giá từng dòng và tính tổng tiền/lãi; giới hạn ai được sửa ngày nào và chốt sổ; đổi trạng thái giao/thu tiền; điền nhanh đơn từ tin nhắn Zalo.

## Requirements

### Requirement: Tạo đơn
Hệ thống SHALL cho người dùng vai trò `admin` hoặc `entry` tạo đơn (`POST /orders`) với ngày giao `YYYY-MM-DD`, ca (phút trong ngày, có thể trống), khách và ít nhất một dòng món. Khách MUST là khách đã có (`customerId`) hoặc khách mới (`newCustomer` có tên, được tạo cùng lúc); thiếu cả hai MUST trả lỗi "Chọn khách hoặc nhập khách mới". Tòa/phòng không gửi lên SHALL lấy theo địa chỉ mặc định của khách; "Tự lấy" (`pickup`) không gửi lên SHALL lấy theo khách. Mỗi dòng MUST có số lượng > 0, và MUST là số nguyên nếu món không cho bán số lượng lẻ. Việc tạo SHALL chạy trong một transaction, ghi audit và phát sự kiện realtime `orders` và `debts`.

#### Scenario: Món không bán lẻ nhận số lượng thập phân
- **WHEN** người nhập tạo đơn có 1,5 phần của món không cho bán số lượng lẻ
- **THEN** hệ thống trả lỗi 400 "<tên món> không bán số lượng lẻ" và không tạo đơn

#### Scenario: Khách mới gõ tay
- **WHEN** người nhập tạo đơn với `newCustomer` tên "C Mi", tòa H2, phòng 707
- **THEN** hệ thống tạo khách "C Mi" với địa chỉ đó và tạo đơn cho khách này

#### Scenario: Cảnh báo nhập trùng trên form
- **WHEN** trên form đơn, khách đã chọn đã có đơn chưa huỷ cùng ngày cùng ca
- **THEN** form hiện cảnh báo "có thể nhập trùng" nhưng vẫn cho lưu

### Requirement: Chốt đơn giá cho từng dòng
Khi tạo đơn, mỗi dòng SHALL lưu đơn giá và lãi/ĐVT là giá hiệu lực của món tại ngày giao theo mức giá của khách (Lẻ hoặc Sỉ, Sỉ không có thì dùng Lẻ). Nếu món không có giá hiệu lực, hệ thống MUST trả lỗi "<tên món> chưa có giá áp dụng ngày dd/mm/yyyy". Đơn giá đã chốt MUST không tự đổi khi bảng giá thay đổi sau đó (trừ khi admin chọn cập nhật lại đơn khi thêm giá).

#### Scenario: Khách Sỉ
- **WHEN** khách mức Sỉ đặt món có giá Sỉ 12.000đ và giá Lẻ 14.000đ hiệu lực ngày giao
- **THEN** dòng đơn lưu đơn giá 12.000đ cùng lãi/ĐVT của giá Sỉ

#### Scenario: Món chưa có giá
- **WHEN** đơn ngày 20/11/2026 có món chỉ có giá áp dụng từ 25/11/2026
- **THEN** hệ thống trả lỗi 400 "<tên món> chưa có giá áp dụng ngày 20/11/2026"

### Requirement: Tính tổng tiền và lãi của đơn
Hệ thống SHALL tính thành tiền dòng = `round(SL × đơn giá)` và lãi dòng = `round(SL × lãi/ĐVT)` (tiền là số nguyên đồng). Tổng tiền đơn SHALL bằng tổng thành tiền các dòng cộng điều chỉnh ±; lãi đơn SHALL bằng tổng lãi các dòng cộng cùng điều chỉnh ± đó. Điều chỉnh khác 0 MUST có lý do, nếu không hệ thống trả lỗi "Điều chỉnh ± cần ghi lý do".

#### Scenario: Đơn có điều chỉnh
- **WHEN** đơn có 2 phần × 14.000đ (lãi 5.000đ/phần) và 1,5 kg × 30.000đ (lãi 10.000đ/kg), điều chỉnh −3.000đ lý do "bớt lẻ"
- **THEN** tổng tiền đơn là 28.000 + 45.000 − 3.000 = 70.000đ và lãi đơn là 10.000 + 15.000 − 3.000 = 22.000đ

#### Scenario: Điều chỉnh thiếu lý do
- **WHEN** người nhập lưu đơn với điều chỉnh +70.000đ và lý do trống
- **THEN** hệ thống trả lỗi 400 "Điều chỉnh ± cần ghi lý do"

### Requirement: Sửa đơn có kiểm tra phiên bản
Sửa đơn (`PUT /orders/:id`, vai trò `admin`/`entry`) MUST gửi kèm `version` của đơn; thiếu thì trả lỗi 400, khác phiên bản hiện tại thì trả lỗi 409 "Đơn vừa được người khác sửa. Tải lại để xem bản mới nhất.". Mỗi lần sửa SHALL thay toàn bộ dòng món, tính lại tổng và tăng `version` thêm 1. Nếu ngày giao không đổi và mức giá (Lẻ/Sỉ) của khách sau khi sửa giống của khách trước khi sửa, món đã có trong đơn SHALL giữ đơn giá/lãi đã chốt, món mới thêm lấy giá hiệu lực; nếu đổi ngày giao hoặc đổi sang khách có mức giá khác, mọi dòng SHALL lấy lại giá hiệu lực của ngày giao theo mức giá của khách mới. Trường không gửi lên SHALL giữ giá trị cũ; gửi `null` là xoá. Đơn đã xoá MUST trả lỗi 404.

#### Scenario: Hai người cùng sửa
- **WHEN** hai người mở cùng đơn ở version 3, người thứ nhất lưu trước
- **THEN** lần lưu của người thứ hai bị từ chối với lỗi 409

#### Scenario: Giá đổi sau khi tạo đơn
- **WHEN** món A trong đơn đã chốt 12.000đ, bảng giá sau đó đổi thành 14.000đ, người nhập sửa số lượng món A mà không đổi ngày
- **THEN** dòng món A vẫn dùng đơn giá 12.000đ

#### Scenario: Đổi sang khách khác mức giá
- **WHEN** đơn của khách Lẻ có món A giá Lẻ 10.000đ được sửa sang khách Sỉ, món A có giá Sỉ 8.000đ
- **THEN** dòng món A lấy đơn giá 8.000đ và lãi/ĐVT của giá Sỉ

### Requirement: Quyền tạo/sửa đơn theo ngày
Admin SHALL được tạo/sửa đơn mọi ngày. Người dùng không phải admin MUST chỉ được tạo/sửa nội dung đơn khi ngày giao chưa chốt sổ VÀ là hôm nay hoặc ngày mai (theo giờ Asia/Ho_Chi_Minh); vi phạm trả lỗi 403 "Ngày đã chốt sổ, chỉ admin sửa được" hoặc "Chỉ được tạo/sửa đơn hôm nay và ngày mai". Khi sửa, điều kiện MUST đúng cho cả ngày giao cũ và ngày giao mới. Điều kiện này cũng áp dụng cho việc huỷ đơn và bỏ huỷ đơn.

#### Scenario: Người nhập sửa đơn hôm qua
- **WHEN** người dùng `entry` sửa đơn có ngày giao là hôm qua
- **THEN** hệ thống từ chối với lỗi 403 "Chỉ được tạo/sửa đơn hôm nay và ngày mai"

#### Scenario: Người nhập tạo đơn ngày mai đã chốt sổ
- **WHEN** ngày mai đã chốt sổ và người dùng `entry` tạo đơn cho ngày mai
- **THEN** hệ thống từ chối với lỗi 403 "Ngày đã chốt sổ, chỉ admin sửa được"

### Requirement: Đơn của ngày đã chốt sổ
Việc chốt sổ và mở lại một ngày thuộc capability `config`. Mỗi đơn trả về SHALL có cờ `locked = true` nếu ngày giao đã chốt sổ, và tổng kết ngày SHALL có `closed`. Sau khi chốt, chỉ admin MUST sửa được nội dung đơn của ngày đó.

#### Scenario: Chốt sổ
- **WHEN** admin bấm "Chốt sổ" cho ngày 20/11
- **THEN** các đơn ngày 20/11 hiện nhãn "Đã chốt" và người dùng `entry` không sửa được nội dung các đơn đó

### Requirement: Sổ đơn theo ngày và tổng kết ngày
Hệ thống SHALL trả danh sách đơn chưa xoá của một ngày (`GET /orders?date=`) sắp theo ngày, ca, tòa, phòng, kèm nhãn xếp ship, trạng thái nợ và màu nợ của từng đơn. Tổng kết ngày (`GET /orders/summary?date=`) SHALL bỏ qua đơn đã huỷ và gồm: số đơn, doanh thu (tổng `total`), lãi (tổng `profit`), số đơn chưa giao (`pending`), số tiền chưa thu (tổng `total` của đơn chưa thu) và ngày đã chốt sổ hay chưa.

#### Scenario: Ngày có đơn huỷ
- **WHEN** ngày có 3 đơn 50.000đ, trong đó 1 đơn đã huỷ
- **THEN** tổng kết ngày báo 2 đơn và doanh thu 100.000đ

### Requirement: Đổi trạng thái giao và thu tiền
Hệ thống SHALL cho đổi trạng thái giao (`pending` / `delivered` / `cancelled`), đã thu, hình thức thu (`cash` / `transfer`) và ghi chú nợ qua `PATCH /orders/:id/status`; mọi lần đổi tăng `version`. Người dùng `entry` SHALL đổi được trạng thái giao/thu ở mọi ngày, trừ huỷ/bỏ huỷ theo quy tắc quyền sửa theo ngày. Chuyển sang `delivered` SHALL ghi thời điểm giao; chuyển khỏi `delivered` xoá thời điểm này. Đánh dấu đã thu SHALL ghi ngày thu là hôm nay, hình thức thu là giá trị gửi lên hoặc giá trị cũ hoặc `cash`, và nguồn thu `debt` nếu đơn đang ở trạng thái Còn nợ, ngược lại `delivery`. Bỏ đã thu MUST xoá ngày thu, hình thức và nguồn thu. Gửi lại trạng thái đơn đang có MUST không ghi đè thời điểm/hình thức cũ.

#### Scenario: Thu tiền khi giao
- **WHEN** người nhập đánh dấu đã thu cho đơn hôm nay chưa giao
- **THEN** đơn có `paid = true`, `paymentMethod = cash`, `paidVia = delivery`, ngày thu là hôm nay

#### Scenario: Bấm lại đã giao
- **WHEN** gửi `deliveryStatus = delivered` cho đơn đã ở trạng thái `delivered`
- **THEN** thời điểm giao cũ được giữ nguyên

### Requirement: Người ship cập nhật đơn trong tuyến của mình
Người dùng không có vai trò `admin` hay `entry` (người ship) MUST chỉ đổi được trạng thái của đơn nằm trong tuyến đã chốt (`final`) được giao cho chính mình; đơn khác trả lỗi 403 "Không phải đơn của bạn". Người ship MUST không huỷ đơn và không sửa đơn đã huỷ.

#### Scenario: Ship đánh dấu đơn của người khác
- **WHEN** người ship gọi đổi trạng thái cho đơn thuộc tuyến của người ship khác
- **THEN** hệ thống từ chối với lỗi 403 "Không phải đơn của bạn"

#### Scenario: Ship huỷ đơn
- **WHEN** người ship gửi `deliveryStatus = cancelled` cho đơn trong tuyến của mình
- **THEN** hệ thống từ chối với lỗi 403

### Requirement: Xoá và nhân bản đơn
Chỉ admin SHALL xoá được đơn (`DELETE /orders/:id`); xoá là xoá mềm (ghi `deletedAt`, tăng `version`), đồng thời bỏ đơn khỏi phương án xếp ship, và đơn đã xoá MUST không còn trong sổ đơn, danh sách nợ hay tổng kết. Hệ thống SHALL cho `admin`/`entry` nhân bản đơn sang ngày khác (`POST /orders/:id/duplicate`): đơn mới chép ca, khách, tòa, phòng, ghi chú, "Tự lấy" và các dòng món (không chép điều chỉnh ±), lấy giá hiệu lực của ngày mới, và tuân theo mọi quy tắc tạo đơn.

#### Scenario: Người nhập xoá đơn
- **WHEN** người dùng `entry` gọi `DELETE /orders/:id`
- **THEN** hệ thống từ chối với lỗi 403

#### Scenario: Nhân bản sang ngày mai
- **WHEN** người nhập nhân bản đơn hôm nay có điều chỉnh −5.000đ sang ngày mai
- **THEN** đơn mới ngày mai có cùng khách và món, giá theo bảng giá ngày mai, điều chỉnh 0đ

### Requirement: Điền đơn từ tin nhắn Zalo
Form đơn SHALL cho dán một tin nhắn và tách thành tên khách, phòng, tòa và các dòng món: tách theo khoảng trắng, dấu phẩy, chấm phẩy, dấu `+` và xuống dòng; token dạng phòng+tòa dính nhau (vd `2404h2`) cho cả phòng và tòa; token `H`/`HH` + chữ số (vd `H2`, `H3.1`) hoặc mã tòa đã khai báo là tòa (được chuẩn hoá, vd `H3.1` → `H31`); token 3–5 chữ số (có thể thêm một chữ cái) là phòng; token 1–2 chữ số (có thể có phần thập phân `.`/`,`) bắt đầu một dòng món với số lượng đó; các từ sau số lượng là tên món; các từ trước địa chỉ đầu tiên là tên khách. Tên món SHALL được khớp không dấu: món có mọi từ khớp, ưu tiên tên ngắn nhất; không có thì món có từ bắt đầu bằng từ đầu tiên. Form SHALL tìm khách theo phòng + tòa + tên (gồm tên gọi khác), rồi theo phòng + tòa, rồi theo tên; không thấy thì điền khách mới. Kết quả MUST chỉ là gợi ý: người nhập kiểm tra rồi bấm Lưu, và form báo các món không nhận ra.

#### Scenario: Tin nhắn chuẩn
- **WHEN** người nhập dán "C Mi 707 H2 2 ngô nếp 1 cánh"
- **THEN** form điền tên "C Mi", phòng "707", tòa "H2", 2 × món khớp "ngô nếp" và 1 × món khớp "cánh"

#### Scenario: Món không nhận ra
- **WHEN** tin nhắn có dòng "1 bánh xyz" không khớp món nào
- **THEN** dòng đó không được điền và form báo "Không nhận ra món: bánh xyz"

### Requirement: Cấp mã đơn
Khi tạo đơn (form tạo đơn hoặc nhân bản), hệ thống SHALL cấp mã dạng `PTN-YYMMDD-NNNN`: `YYMMDD` là ngày giao của đơn lúc tạo, `NNNN` là số thứ tự 4 chữ số đếm lại từ `0001` cho mỗi ngày giao theo thứ tự tạo đơn. Mã MUST duy nhất trong toàn hệ thống và được cấp trong cùng transaction tạo đơn. Một đơn là một khách, một ngày, một ca, một địa chỉ; mọi món trong đơn dùng chung một mã.

#### Scenario: Đơn thứ 3 của ngày
- **WHEN** ngày giao 11/12/2026 đã có 2 đơn và người nhập tạo thêm một đơn cho ngày đó
- **THEN** đơn mới có mã `PTN-261211-0003`

#### Scenario: Ngày giao mới đếm lại
- **WHEN** người nhập tạo đơn đầu tiên cho ngày giao 12/12/2026
- **THEN** đơn có mã `PTN-261212-0001`

#### Scenario: Cùng khách đặt hai ca
- **WHEN** cùng một khách có một đơn ca 6h và một đơn ca 19h ngày 11/12/2026
- **THEN** hai đơn có hai mã khác nhau

#### Scenario: Hai người tạo đơn cùng lúc
- **WHEN** hai người nhập lưu đơn cho cùng ngày giao cùng một lúc
- **THEN** hai đơn nhận hai số thứ tự liên tiếp khác nhau và không lần lưu nào bị lỗi vì trùng mã

#### Scenario: Nhân bản đơn
- **WHEN** người nhập nhân bản một đơn sang ngày 12/12/2026
- **THEN** đơn mới được cấp mã mới theo ngày 12/12/2026, đơn gốc giữ mã cũ

### Requirement: Mã đơn cố định và không dùng lại
Mã đơn SHALL không đổi sau khi cấp: sửa món, đổi ca, đổi ngày giao, đổi trạng thái giao/thu tiền hay xoá/huỷ đơn khác đều không làm đổi mã. Đơn huỷ MUST giữ mã với trạng thái Đã huỷ. Một mã đã cấp MUST không được cấp lại cho đơn khác, kể cả khi đơn mang mã đó đã huỷ hoặc đã xoá mềm. API MUST bỏ qua `code` nếu client gửi lên khi tạo hoặc sửa đơn.

#### Scenario: Xoá đơn ở giữa ngày
- **WHEN** ngày 11/12/2026 có các đơn `PTN-261211-0001` đến `PTN-261211-0003`, admin xoá đơn `PTN-261211-0002` rồi người nhập tạo đơn mới cho ngày đó
- **THEN** đơn `PTN-261211-0003` giữ nguyên mã và đơn mới có mã `PTN-261211-0004`

#### Scenario: Huỷ đơn
- **WHEN** người nhập huỷ đơn `PTN-261211-0002`
- **THEN** đơn vẫn có mã `PTN-261211-0002` với trạng thái Đã huỷ

#### Scenario: Đổi ca và đổi ngày giao
- **WHEN** người nhập sửa đơn `PTN-261211-0003` sang ca khác và sang ngày giao 12/12/2026
- **THEN** đơn vẫn có mã `PTN-261211-0003`

### Requirement: Hiện mã đơn
Mỗi đơn API trả về (sổ đơn, danh sách nợ, soạn hàng, xếp ship) SHALL có trường `code`. Web MUST hiện mã đơn trên thẻ đơn ở Sổ đơn, ở tiêu đề form sửa đơn, ở mỗi dòng danh sách giao của Soạn hàng, ở mỗi điểm giao của Xếp ship và ở mỗi dòng của Thu nợ.

#### Scenario: Thẻ đơn ở Sổ đơn
- **WHEN** người nhập mở Sổ đơn ngày 11/12/2026
- **THEN** mỗi thẻ đơn hiện mã đơn của nó, ví dụ `PTN-261211-0003`

#### Scenario: Form sửa đơn
- **WHEN** người nhập mở form sửa đơn `PTN-261211-0003`
- **THEN** tiêu đề form hiện `PTN-261211-0003` thay cho số id

### Requirement: Tìm đơn theo mã ở Sổ đơn
Ô tìm ở Sổ đơn SHALL khớp mã đơn ngoài tên khách, phòng và tòa, không phân biệt hoa thường; gõ một phần mã (ví dụ `0003` hoặc `261211-0003`) cũng khớp.

#### Scenario: Gõ đủ mã
- **WHEN** Sổ đơn đang xem ngày 11/12/2026 và người dùng gõ `ptn-261211-0003` vào ô tìm
- **THEN** danh sách chỉ còn đơn `PTN-261211-0003`

#### Scenario: Gõ phần cuối mã
- **WHEN** người dùng gõ `0003` vào ô tìm
- **THEN** đơn `PTN-261211-0003` nằm trong kết quả

### Requirement: Vuốt thẻ đơn để đánh dấu đã giao/đã thu
Trên Sổ đơn theo ngày và tuyến của người ship, vuốt ngang thẻ đơn qua ngưỡng SHALL đổi trạng thái qua cùng API với nút trên thẻ: vuốt sang phải đánh dấu Đã giao, vuốt sang trái đánh dấu Đã thu tiền mặt (thu chuyển khoản vẫn chọn qua nút "Đã thu"), kèm thông báo có nút "Hoàn tác". Vuốt khi đơn đã ở trạng thái đó MUST không đổi gì. Đơn đã huỷ MUST không vuốt được. Vuốt chưa qua ngưỡng SHALL trả thẻ về chỗ cũ. Nút bấm trên thẻ SHALL giữ nguyên.

#### Scenario: Vuốt phải đánh dấu đã giao
- **WHEN** người nhập vuốt sang phải thẻ đơn chưa giao của "C Mi"
- **THEN** đơn chuyển sang Đã giao và hiện thông báo "Đã giao C Mi" có nút "Hoàn tác"

#### Scenario: Vuốt trái đánh dấu đã thu
- **WHEN** người nhập vuốt sang trái thẻ đơn 70.000đ chưa thu trên Sổ đơn
- **THEN** đơn chuyển sang Đã thu tiền mặt và hiện thông báo "Đã thu 70.000đ" có nút "Hoàn tác"

#### Scenario: Vuốt đơn đã giao
- **WHEN** người nhập vuốt sang phải thẻ đơn đã ở trạng thái Đã giao
- **THEN** trạng thái đơn không đổi

#### Scenario: Vuốt đơn đã huỷ
- **WHEN** người nhập vuốt thẻ đơn đã huỷ
- **THEN** thẻ không di chuyển và đơn không đổi

### Requirement: Nhập số lượng theo đơn vị phụ
Với món có đơn vị phụ, form đơn SHALL cho chọn nhập số lượng theo đơn vị chính hoặc đơn vị phụ. Số lượng nhập theo đơn vị phụ SHALL được quy đổi thành `SL × hệ số`, làm tròn 3 chữ số thập phân, và gửi lên server theo đơn vị chính; form SHALL hiện phép quy đổi (vd "3 lạng = 0,3 kg"). Dòng đơn MUST lưu và hiển thị số lượng theo đơn vị chính. Quy tắc số lượng của "Tạo đơn" (> 0, số nguyên nếu món không bán lẻ) MUST áp cho số lượng sau quy đổi.

#### Scenario: Nhập 3 lạng
- **WHEN** món "Giò lụa" (kg, đơn vị phụ lạng = 0,1 kg) và người nhập chọn "lạng", nhập 3
- **THEN** form hiện "3 lạng = 0,3 kg", đơn được lưu với dòng "Giò lụa" số lượng 0,3 và thành tiền = round(0,3 × đơn giá/kg)

#### Scenario: Sửa đơn đã lưu theo lạng
- **WHEN** người nhập mở lại đơn có dòng "Giò lụa" 0,3 kg
- **THEN** dòng hiện số lượng 0,3 theo kg

#### Scenario: Quy đổi ra số lẻ ở món không bán lẻ
- **WHEN** món "Khoai" đơn vị kg không cho bán số lượng lẻ, có đơn vị phụ lạng = 0,1 kg, và người nhập lưu đơn với 3 lạng
- **THEN** số lượng sau quy đổi là 0,3 và hệ thống trả lỗi 400 "Khoai không bán số lượng lẻ"

#### Scenario: Món không có đơn vị phụ
- **WHEN** món "Ngô nếp" không khai báo đơn vị phụ
- **THEN** form đơn chỉ cho nhập số lượng theo đơn vị chính như hiện nay

### Requirement: Chọn địa chỉ của khách trên form đơn
Khi chọn khách trên form đơn, form SHALL tự điền tòa, phòng theo địa chỉ mặc định của khách. Nếu khách có địa chỉ phụ, form SHALL hiện mọi địa chỉ của khách (mặc định đứng đầu) dạng nút "tòa/phòng"; bấm một nút SHALL điền tòa, phòng của địa chỉ đó và đánh dấu nút đang chọn. Tòa, phòng vẫn sửa tay được và đơn chỉ lưu một tòa/phòng. Khi mở sửa đơn đã lưu, form MUST giữ tòa/phòng đã lưu trên đơn.

#### Scenario: Khách có hai địa chỉ
- **WHEN** người nhập chọn "C Mi" (mặc định H2/707, địa chỉ phụ H31/1203) trên form đơn mới
- **THEN** tòa H2, phòng 707 được điền và form hiện hai nút "H2/707" (đang chọn) và "H31/1203"

#### Scenario: Chọn địa chỉ phụ
- **WHEN** người nhập bấm nút "H31/1203" rồi lưu đơn
- **THEN** đơn được lưu với tòa H31, phòng 1203 và địa chỉ của khách không đổi

#### Scenario: Khách chỉ có địa chỉ mặc định
- **WHEN** người nhập chọn khách không có địa chỉ phụ
- **THEN** form điền địa chỉ mặc định và không hiện nút chọn địa chỉ

#### Scenario: Sửa đơn đã lưu
- **WHEN** người nhập mở sửa đơn của "C Mi" đã lưu với H31/1203
- **THEN** form hiện tòa H31, phòng 1203 và nút "H31/1203" đang chọn

### Requirement: Chốt tên món và đơn vị cho từng dòng
Khi tạo đơn, mỗi dòng SHALL lưu tên món và đơn vị của món tại lúc lưu. Chi tiết đơn, sổ đơn, bill và file xuất sổ đơn MUST hiện tên món và đơn vị đã lưu trên dòng, không đọc lại từ món. Dòng đơn có trước thay đổi này SHALL được điền tên và đơn vị hiện tại của món.

#### Scenario: Đổi đơn vị sau khi lên đơn
- **WHEN** đơn có 1,5 "Giò lụa" đơn vị kg, sau đó admin đổi đơn vị món "Giò lụa" thành "lạng"
- **THEN** chi tiết đơn và bill vẫn hiện "1,5 kg Giò lụa"

#### Scenario: In lại bill sau khi đổi tên món
- **WHEN** đơn ngày 10/12/2026 có món "Ngô ngọt", món được đổi tên thành "Ngô ngọt Mỹ", rồi in lại bill đơn đó
- **THEN** bill hiện "Ngô ngọt"

#### Scenario: Đơn tạo sau khi đổi tên
- **WHEN** món đã đổi tên thành "Ngô ngọt Mỹ" và người nhập tạo đơn mới có món đó
- **THEN** dòng đơn mới lưu tên "Ngô ngọt Mỹ"

### Requirement: Sửa đơn giữ tên món và đơn vị đã lưu
Khi sửa đơn, món đã có trong đơn trước khi sửa SHALL giữ tên món và đơn vị đã lưu, kể cả khi đổi ngày giao hoặc đổi sang khách có mức giá khác; món mới thêm SHALL lấy tên và đơn vị hiện tại của món.

#### Scenario: Sửa số lượng đơn cũ sau khi đổi tên món
- **WHEN** đơn có "Ngô ngọt" đã lưu, món được đổi tên thành "Ngô ngọt Mỹ", người nhập sửa số lượng dòng đó
- **THEN** dòng vẫn lưu tên "Ngô ngọt"

#### Scenario: Thêm món mới khi sửa
- **WHEN** người nhập sửa đơn và thêm món "Cánh gà" chưa có trong đơn
- **THEN** dòng "Cánh gà" lưu tên và đơn vị hiện tại của món "Cánh gà"
