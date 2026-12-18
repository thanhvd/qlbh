# import Specification

## Purpose
Chuyển dữ liệu từ file Google Sheet cũ "Đơn Phượng Tiểu Nhị" vào app qua 3 file CSV (BẢNG GIÁ, SỔ ĐƠN, THU NỢ). Admin đọc thử, duyệt bảng ghép món và gợi ý gộp khách, rồi nhập; nhập lại nhiều lần trong tuần chạy song song không tạo trùng, không ghi đè đơn đã sửa trong app, và có bảng đối chiếu doanh thu/lãi từng ngày để kiểm tra.

## Requirements

### Requirement: Chỉ admin được nhập dữ liệu
Hệ thống SHALL chỉ cho người dùng có vai trò `admin` gọi `POST /import/preview` và `POST /import/commit`; menu "Nhập từ Google Sheet" (`/import`) trên web MUST chỉ hiện với admin. Mỗi request nhận tối đa 1 file cho mỗi trường `prices`, `orders`, `debts` (multipart), mỗi file tối đa 5 MB, đọc theo UTF-8.

#### Scenario: Người không phải admin gọi API nhập
- **WHEN** người dùng đã đăng nhập nhưng không có vai trò admin gọi `POST /import/preview`
- **THEN** request bị từ chối bởi guard vai trò và không file nào được đọc

#### Scenario: Không chọn file nào
- **WHEN** admin gọi preview hoặc commit mà không gửi file CSV nào
- **THEN** hệ thống trả lỗi 400 "Chưa chọn file CSV nào"

### Requirement: Đọc CSV và nhận cột theo tiêu đề
Hệ thống SHALL đọc CSV theo RFC 4180 (ngoặc kép, `""` thoát, dấu phẩy/xuống dòng trong ngoặc, bỏ BOM, nhận CRLF và dòng cuối không có xuống dòng). Hệ thống MUST tìm dòng tiêu đề trong 10 dòng đầu (dòng có ít nhất 2 ô khớp tên cột, so không dấu, không phân biệt hoa thường, bỏ phần trong ngoặc như "(đ)") và định vị cột theo tên. Khi có dòng tiêu đề mà thiếu một cột, cột đó MUST để trống thay vì đoán theo vị trí; chỉ khi không có dòng tiêu đề thì SỔ ĐƠN và THU NỢ mới dùng vị trí cột mặc định của sheet thật. Dòng mà mọi ô đều trống hoặc chỉ là `FALSE` (checkbox chưa tick) MUST được bỏ qua không cảnh báo.

#### Scenario: Tiêu đề có đơn vị trong ngoặc
- **WHEN** BẢNG GIÁ có cột "Giá bán (đ)" và "Lãi / ĐVT (đ)"
- **THEN** hệ thống nhận đúng đó là cột giá bán và cột lãi

#### Scenario: Dòng chỉ có ô tick FALSE
- **WHEN** SỔ ĐƠN có dòng `,,,,,,,,,,,,,,FALSE,FALSE,`
- **THEN** dòng đó bị bỏ qua và không sinh cảnh báo

### Requirement: Định dạng ngày và tiền
Hệ thống SHALL đọc ngày dạng ISO `YYYY-MM-DD`, `d/m/yyyy` hoặc `m/d/yyyy` (chấp nhận `/`, `.`, `-`, năm 2 chữ số được cộng 2000, phần giờ phía sau bị bỏ qua) và MUST trả `null` cho ngày không hợp lệ. Kiểu ngày MUST tự nhận theo cả cột: nếu có giá trị nào có phần đầu > 12 thì là ngày/tháng/năm, còn lại là tháng/ngày/năm; admin có thể ép kiểu ngày, áp cho cả ba file (BẢNG GIÁ, SỔ ĐƠN, THU NỢ). Tiền SHALL được đọc bằng cách bỏ ký tự không phải số/`.`/`,`/`-`; dấu `.` hoặc `,` cuối cùng theo sau bởi 1–2 chữ số là phần thập phân, còn lại là phân cách nghìn. Hệ số tiền MUST tự nhận riêng cho BẢNG GIÁ (theo cột giá bán) và SỔ ĐƠN (theo cột đơn giá): trung vị các giá > 0 nhỏ hơn 1000 thì nhân 1000, ngược lại nhân 1; admin có thể ép hệ số (> 0) áp cho cả hai file.

#### Scenario: Đọc tiền định dạng sheet thật
- **WHEN** ô tiền là `"180,000 ₫"`, `14.000đ` hoặc `-800 ₫`
- **THEN** giá trị đọc được lần lượt là 180000, 14000 và -800

#### Scenario: Ép kiểu ngày cho BẢNG GIÁ
- **WHEN** BẢNG GIÁ có cột "Áp dụng từ ngày" chỉ gồm ô `01/10/2026` và admin chọn "Kiểu ngày" là ngày/tháng/năm
- **THEN** ngày áp dụng là 2026-10-01 (để Tự nhận thì không phân biệt được và hiểu là tháng/ngày/năm: 2026-01-10)

#### Scenario: Sheet ghi giá theo nghìn đồng
- **WHEN** các đơn giá trong SỔ ĐƠN là 14, 25, 30 và admin để "Đơn vị tiền" là Tự nhận
- **THEN** hệ số tiền của SỔ ĐƠN là 1000 và đơn giá 25 được hiểu là 25.000đ

#### Scenario: Hệ số tiền không hợp lệ
- **WHEN** admin gửi `moneyMultiplier` là 0 hoặc số âm
- **THEN** hệ thống trả lỗi 400 "Hệ số tiền phải > 0"

### Requirement: Đọc BẢNG GIÁ
Hệ thống SHALL đọc BẢNG GIÁ với các cột Món/Tên món, Giá bán/Giá, Lãi/Lãi/ĐVT, Giá vốn, ĐVT, Nhóm, Áp dụng từ ngày, Ngừng bán. Nếu không có dòng tiêu đề hoặc thiếu cột tên món hay giá bán, hệ thống MUST bỏ cả file với cảnh báo dòng 1 "Không thấy cột "Món" và "Giá bán" trong BẢNG GIÁ". Lãi MUST lấy từ cột lãi; nếu trống thì tính bằng giá bán trừ giá vốn. Dòng không đọc được giá MUST vẫn được giữ trong bảng ghép món nhưng sinh cảnh báo và không tạo bản ghi giá.

#### Scenario: Thiếu cột lãi nhưng có giá vốn
- **WHEN** một dòng BẢNG GIÁ có giá bán 25.000đ, cột lãi trống, giá vốn 14.000đ
- **THEN** lãi của mức giá đó là 11.000đ

#### Scenario: Dòng có dữ liệu nhưng thiếu tên món
- **WHEN** một dòng BẢNG GIÁ không trống nhưng ô tên món trống
- **THEN** dòng bị bỏ qua và có cảnh báo "Thiếu tên món" kèm số dòng

### Requirement: Món gốc, mức Sỉ và ngày áp dụng của giá
Hệ thống SHALL tách tên món trên sheet thành món gốc, bậc giá và ngày áp dụng: cụm ngày dạng `[ngày] d/m[/yyyy]` (chỉ dấu `/`, có thể trong ngoặc) MUST được bỏ khỏi tên và dùng làm ngày áp dụng; năm thiếu lấy năm của ngày đơn muộn nhất (mặc định 2026), nếu ra ngày sau hôm nay thì lùi một năm. Từ "Sope" (không phân biệt hoa thường) MUST được bỏ khỏi tên và đánh dấu bậc giá Sỉ (`wholesale`) của món gốc; còn lại là Lẻ (`retail`). Ngày áp dụng MUST được chọn theo thứ tự ưu tiên: ngày trong tên món > cột "Áp dụng từ ngày" của BẢNG GIÁ > ngày đơn sớm nhất trong SỔ ĐƠN > `2026-10-21`. Cùng tên món nhưng khác ngày áp dụng trong BẢNG GIÁ MUST được giữ thành nhiều mức giá; món chỉ có trong SỔ ĐƠN chỉ được bổ sung khi BẢNG GIÁ chưa có tên đó, với giá/lãi lấy từ dòng đơn sớm nhất.

#### Scenario: Ngày trong tên thắng cột áp dụng
- **WHEN** BẢNG GIÁ có dòng "Ngô nếp ngày 20/11" với cột "Áp dụng từ ngày" là 01/10/2026
- **THEN** món gốc là "Ngô nếp", ngày áp dụng là 2026-11-20

#### Scenario: Món Sope
- **WHEN** tên món là "Cánh gà Sope"
- **THEN** món gốc là "Cánh gà" và bậc giá là Sỉ

#### Scenario: Hai mức giá cùng tên
- **WHEN** BẢNG GIÁ có "Cánh gà nướng" 25.000đ từ 01/10/2026 và 22.500đ từ 19/11/2026
- **THEN** bảng ghép món có 2 dòng cho "Cánh gà nướng" với 2 ngày áp dụng và 2 giá tương ứng

#### Scenario: Tên có số không phải ngày
- **WHEN** tên món là "Bánh mì 0.5kg"
- **THEN** tên được giữ nguyên, không có ngày áp dụng từ tên

### Requirement: Đọc SỔ ĐƠN và gom thành đơn
Hệ thống SHALL đọc SỔ ĐƠN theo các cột Ngày, Ca, Khách/Khách hàng, Tòa, Phòng, Món, SL, Đơn giá, Thành tiền, Lãi/ĐVT, Lãi, ± Điều chỉnh, Ghi chú/Giờ giao / Ghi chú, Đã giao, Đã thu tiền, Huỷ. Ô ngày trống MUST lấy ngày của dòng trên; dòng thiếu cả khách, tòa và phòng cùng ngày với dòng trên MUST thuộc cùng đơn với dòng trên. Phòng dạng "2404h2" MUST được tách thành phòng 2404, tòa H2; mã tòa được chuẩn hoá. Các dòng có cùng khoá đơn MUST được gom vào một đơn: ghi chú khác nhau nối bằng " · ", Đã giao/Đã thu/Huỷ là đúng nếu bất kỳ dòng nào đúng (nhận `TRUE`, `x`, `✓`, `✔`, `1`, `có`, `yes`). Số lượng MAY là số lẻ (`0.26`, `1,5`); món có số lượng lẻ MUST được bật cho phép số lẻ khi nhập. Vì cột Thành tiền/Lãi của sheet đã gồm điều chỉnh cùng dòng, thành tiền/lãi của dòng món MUST bằng giá trị cột trừ điều chỉnh của dòng; nếu cột trống thì tính SL × đơn giá (hoặc SL × lãi/ĐVT).

#### Scenario: Thành tiền đã gồm điều chỉnh
- **WHEN** dòng "Giò lụa (theo kg)" có SL 0.26, đơn giá 180.000đ, lãi/ĐVT 60.000đ, điều chỉnh -800đ, Thành tiền 46.000đ, Lãi 14.800đ
- **THEN** dòng món có thành tiền 46.800đ, lãi 15.600đ, đơn có điều chỉnh -800đ, tổng đơn 46.000đ và lãi đơn 14.800đ

#### Scenario: Dòng tiếp theo để trống khách
- **WHEN** một dòng chỉ có món, SL và để trống ngày, khách, tòa, phòng
- **THEN** món đó được thêm vào đơn của dòng ngay trên

### Requirement: Dòng không có số lượng nhưng có điều chỉnh
Hệ thống SHALL xử lý dòng SỔ ĐƠN không có món nhưng có điều chỉnh là dòng chỉ điều chỉnh: cộng điều chỉnh vào đơn và cộng Thành tiền/Lãi (hoặc chính điều chỉnh nếu ô trống) vào tổng sheet để đối chiếu. Dòng có món nhưng số lượng trống, không phải số hoặc ≤ 0 mà có điều chỉnh MUST bị bỏ phần dòng món, vẫn giữ điều chỉnh của dòng trong đơn, và sinh cảnh báo `"<món>": số lượng "<SL>" không hợp lệ — bỏ dòng món, giữ điều chỉnh <n>đ`. Dòng có món, số lượng không hợp lệ và không có điều chỉnh MUST bị bỏ qua cả dòng (không tạo đơn, không đếm vào số dòng sổ đơn) với cảnh báo `"<món>": số lượng "<SL>" không hợp lệ — bỏ qua dòng`. Dòng không có món và không có điều chỉnh MUST bị bỏ qua với cảnh báo.

#### Scenario: SL trống, điều chỉnh +70.000đ
- **WHEN** dòng "Cánh gà nướng" có SL trống và ± Điều chỉnh 70.000đ
- **THEN** đơn không có dòng món đó, điều chỉnh của đơn tăng 70.000đ, và có cảnh báo số lượng không hợp lệ kèm "giữ điều chỉnh 70000đ"

#### Scenario: SL trống, không có điều chỉnh
- **WHEN** dòng duy nhất của khách "Lan" ngày 20/11 có món "Cánh gà", SL trống và ± Điều chỉnh trống
- **THEN** không có đơn nào của "Lan" được tạo và có cảnh báo `"Cánh gà": số lượng "" không hợp lệ — bỏ qua dòng`

#### Scenario: Dòng không có món và không có điều chỉnh
- **WHEN** một dòng không trống nhưng không có món và không có điều chỉnh
- **THEN** dòng bị bỏ qua với cảnh báo "Dòng không có món và không có điều chỉnh — bỏ qua"

### Requirement: Đọc THU NỢ và khớp với đơn
Hệ thống SHALL đọc THU NỢ theo các cột Ngày, Khách/Khách hàng, Tòa, Phòng, Số lần nhắc, Ngày nhắc/Ngày nhắc gần nhất, Đã thu/Đã thu tiền, Ngày thu, Ghi chú và khớp với đơn theo khoá ngày|khách|tòa|phòng (không có ca); một dòng nợ MUST áp cho mọi đơn của khách đó trong ngày. Có ngày nhắc mà số lần nhắc trống MUST được coi là đã nhắc 1 lần. Khi nhập, đơn khớp dòng nợ đã thu MUST được đánh dấu đã thu qua thu nợ (`paidVia = debt`, ngày thu lấy từ Ngày thu, thiếu thì lấy ngày đơn); đơn có Đã thu tiền trên SỔ ĐƠN mà không qua THU NỢ được đánh dấu `paidVia = delivery`. Số lần nhắc MUST tạo đúng chừng ấy bản ghi nhắc nợ (kênh `sheet`), chỉ lần cuối có ngày (ngày nhắc gần nhất), các lần trước để trống ngày.

#### Scenario: Dòng nợ khớp đơn
- **WHEN** THU NỢ có dòng 20/11/2026, "Chị Lan", H2, 2404, số lần nhắc 2, ngày nhắc 25/11, đã thu, ngày thu 26/11
- **THEN** đơn ngày 20/11 của Chị Lan H2/2404 có 2 lần nhắc (lần cuối 2026-11-25), đã thu qua thu nợ ngày 2026-11-26

#### Scenario: Dòng nợ không khớp đơn nào
- **WHEN** một dòng THU NỢ không khớp đơn nào trong SỔ ĐƠN
- **THEN** có cảnh báo "Không khớp đơn nào trong SỔ ĐƠN (<khoá>)" cho dòng đó

### Requirement: Đọc thử trước khi nhập
Hệ thống SHALL cung cấp "Đọc thử" (`POST /import/preview`) chỉ đọc file và DB, không ghi gì, trả về: kiểu ngày đã nhận cho BẢNG GIÁ/SỔ ĐƠN/THU NỢ, hệ số tiền cho BẢNG GIÁ/SỔ ĐƠN, số đếm (dòng giá, dòng sổ đơn, số đơn, số khách theo tên+tòa+phòng sau khi áp mọi gợi ý gộp khách, dòng nợ, số đơn khớp nợ), bảng ghép món (kèm cờ "đã có" nếu món gốc trùng tên món đang có, so không dấu), gợi ý gộp khách, danh sách tòa/điểm giao chưa có và danh sách cảnh báo (gồm cả các đơn sẽ giữ bản app khi nhập lại, xem "Nhập lại không tạo trùng"). Nút "Nhập vào app" MUST chỉ hiện sau khi đọc thử, và trước khi gửi web MUST hỏi xác nhận.

#### Scenario: Đọc thử có tòa mới
- **WHEN** SỔ ĐƠN có mã tòa chưa khai báo trong app
- **THEN** kết quả đọc thử liệt kê mã đó là "Điểm giao mới (20 phút, Xa)" và DB không thay đổi

#### Scenario: Số khách tính sau gộp
- **WHEN** H2/2404 có "Chị Lan" và "Lan" (được gợi ý gộp) và không có khách nào khác
- **THEN** số khách ở đọc thử là 1

### Requirement: Duyệt bảng ghép món
Hệ thống SHALL cho admin sửa từng dòng của bảng ghép món: tên món gốc, mức Lẻ/Sỉ và ngày áp dụng; giá và lãi MUST luôn lấy lại từ file, không sửa được. Khi nhập, chỉnh sửa MUST được áp theo tên trên sheet (so không dấu), các dòng trùng tên khớp lần lượt theo thứ tự trong bảng. Tên món gốc trống, bậc giá khác `retail`/`wholesale` hoặc ngày áp dụng không phải `YYYY-MM-DD` hợp lệ MUST làm request bị từ chối với lỗi 400. Món gốc MUST được dùng lại nếu đã có món cùng tên (so không dấu), nếu chưa có thì tạo mới với ĐVT (mặc định "phần"), nhóm và trạng thái ngừng bán từ BẢNG GIÁ. Giá MUST được upsert theo (món, bậc, ngày áp dụng); khi trùng khoá thì giá từ BẢNG GIÁ thắng giá suy ra từ SỔ ĐƠN; dòng không có giá > 0 không tạo bản ghi giá; mức giá đã có mà giá và lãi không đổi thì không ghi. Khi một tên trên sheet có nhiều dòng trong bảng ghép món (khác ngày áp dụng), dòng đơn có tên đó MUST trỏ tới món gốc của dòng có ngày áp dụng gần nhất ≤ ngày đơn; nếu mọi dòng đều sau ngày đơn thì lấy dòng sớm nhất.

#### Scenario: Ghép món Sope vào món gốc khác
- **WHEN** admin đổi "Món gốc" của dòng "Sope Xả tắc to" thành "Chân gà sả tắc" rồi nhập
- **THEN** giá Sỉ của dòng đó được lưu cho món "Chân gà sả tắc" và các dòng đơn có món "Sope Xả tắc to" trỏ tới món đó

#### Scenario: Cùng tên sheet ghép vào hai món gốc
- **WHEN** "Cánh gà" có dòng giá từ 01/03 ghép vào món gốc "Món A" và dòng giá từ 10/03 ghép vào "Món B", SỔ ĐƠN có "Cánh gà" ngày 05/03 và 12/03
- **THEN** dòng món ngày 05/03 trỏ tới "Món A", dòng món ngày 12/03 trỏ tới "Món B"

#### Scenario: Ngày áp dụng sai
- **WHEN** admin gửi ngày áp dụng "2026-02-30"
- **THEN** hệ thống trả lỗi 400 "ngày áp dụng không hợp lệ" và không ghi gì

### Requirement: Gợi ý và áp dụng gộp khách
Hệ thống SHALL gợi ý gộp khách khi cùng tòa + phòng (phòng khác trống) có từ 2 tên khác nhau (so không dấu), đề xuất giữ tên có nhiều đơn nhất. Admin MUST có thể bỏ chọn từng nhóm và đổi tên giữ lại; chỉ các nhóm được chọn được gửi khi nhập. Khi nhập, tên thuộc nhóm gộp đã duyệt (đúng tòa/phòng) MUST được thay bằng tên giữ lại; khách MUST được khớp với khách đã có theo tên hoặc tên khác (aliases) + tòa + phòng, nếu không có thì tạo mới; tên gốc khác tên khách MUST được thêm vào aliases của khách.

#### Scenario: Gộp "Lan" vào "Chị Lan"
- **WHEN** H2/2404 có "Chị Lan" (2 đơn) và "Lan" (1 đơn), admin giữ nhóm gợi ý và nhập
- **THEN** cả 3 đơn thuộc một khách "Chị Lan" và "Lan" được thêm vào tên khác của khách đó

#### Scenario: Nhóm gộp chỉ áp đúng địa chỉ
- **WHEN** nhóm gộp đã duyệt là H2/2404 và có khách "Lan" ở H1/2404
- **THEN** khách "Lan" ở H1 giữ nguyên tên

### Requirement: Nhập lại không tạo trùng
Hệ thống SHALL gán mỗi đơn khoá nhập `ngày|ca|khách|tòa|phòng` (ca chuẩn hoá thành số phút nếu đọc được, tên khách bỏ dấu, gộp khoảng trắng, chữ thường) và upsert đơn theo khoá này (duy nhất trong DB). Mỗi lần ghi đơn từ sheet MUST tăng `version` và lưu `importedVersion` = `version` mới; mọi thao tác sửa đơn trong app (sửa, đổi trạng thái giao/thu, nhắc nợ, xoá, cập nhật lại giá) đều tăng `version`. Khi nhập lại, đơn đã có cùng khoá MUST được xử lý như sau: đơn đã xoá trong app (`deletedAt`) MUST không được ghi và không được khôi phục, kèm cảnh báo `Đơn <mã> đã xoá trong app — không nhập lại`; đơn có `version` khác `importedVersion` (đã sửa trong app sau lần nhập trước) MUST giữ nguyên bản app (không ghi bất kỳ trường, dòng món hay lần nhắc nợ nào), kèm cảnh báo `Đơn <mã> đã sửa trong app sau lần nhập trước — giữ bản app, không ghi đè từ sheet`; còn lại MUST ghi đè nội dung đơn từ sheet, thay toàn bộ dòng món và thay các lần nhắc nợ kênh `sheet` (lần nhắc ghi trong app không bao giờ bị xoá). Các cảnh báo này MUST hiện ở bước đọc thử và trong kết quả nhập (`kept` = số đơn giữ bản app, `keptOrders` = danh sách). Tòa chưa có MUST được tạo với 20 phút, Xa; khách và món đã có MUST được dùng lại. Toàn bộ lần nhập MUST chạy trong một transaction (tối đa 120 giây) và được ghi audit (tên file, số đếm, quyết định, số cảnh báo).

#### Scenario: Chạy nhập lần hai
- **WHEN** admin nhập lại đúng 3 file đã nhập trước đó
- **THEN** không có đơn, khách, món hay tòa mới nào được tạo; số đơn trong DB giữ nguyên và mỗi đơn vẫn có đúng các dòng món của sheet

#### Scenario: Nhập lại đơn đã sửa trong app
- **WHEN** sau lần nhập đầu, người dùng đánh dấu đã thu và nhắc nợ qua Zalo cho đơn của "An" trong app, rồi admin nhập lại SỔ ĐƠN có ghi chú khác cho đơn đó
- **THEN** đơn của "An" vẫn đã thu, giữ ghi chú cũ và lần nhắc Zalo, và kết quả nhập có cảnh báo "đã sửa trong app sau lần nhập trước — giữ bản app"

#### Scenario: Nhập lại đơn đã xoá trong app
- **WHEN** đơn của "Bình" đã bị xoá trong app và admin nhập lại SỔ ĐƠN vẫn có đơn đó
- **THEN** đơn vẫn ở trạng thái đã xoá và kết quả nhập có cảnh báo "đã xoá trong app — không nhập lại"

#### Scenario: Nhập lại đơn chưa sửa trong app
- **WHEN** đơn của "Chi" không bị sửa trong app và ghi chú trên sheet đổi từ "lần 1" thành "lần 2"
- **THEN** sau khi nhập lại, ghi chú của đơn là "lần 2"

#### Scenario: Khoá ổn định với cách viết khác
- **WHEN** cùng một đơn được ghi ca "6h30", khách "Chị  Lan" ở lần nhập đầu và ca "6:30", khách "chị lan" ở lần sau
- **THEN** cả hai có cùng khoá `2026-11-20|390|chi lan|H2|2404` và chỉ có một đơn

### Requirement: Đối chiếu doanh thu/lãi từng ngày
Sau khi nhập, hệ thống SHALL trả bảng đối chiếu theo từng ngày có trong SỔ ĐƠN: doanh thu/lãi sheet là tổng thô cột Thành tiền/Lãi (đã gồm điều chỉnh, bỏ đơn huỷ), doanh thu/lãi app là tổng `total`/`profit` của các đơn nhập từ sheet (có `importKey`) chưa xoá, chưa huỷ trong ngày đó — đơn nhập tay trong app MUST không được tính — kèm chênh lệch. Nếu admin nhập "Tổng còn nợ trên THU NỢ", hệ thống MUST so với tổng còn nợ hiện tại của các đơn nhập từ sheet (bỏ đơn nhập tay). Kết quả MUST đánh dấu `ok` chỉ khi mọi ngày lệch 0đ cả doanh thu lẫn lãi và tổng nợ (nếu có) khớp; web hiện "Đối chiếu khớp 100%." hoặc tô đỏ các ngày lệch, kèm số món mới, giá mới (`prices`, chỉ mức giá tạo mới), giá cập nhật (`pricesUpdated`, mức giá đã có mà đổi giá/lãi), khách mới, đơn đã ghi, đơn giữ bản app (kèm danh sách), lần nhắc, điểm giao mới.

#### Scenario: Đối chiếu khớp
- **WHEN** nhập xong SỔ ĐƠN mà ngày 09/11/2026 trên sheet có Thành tiền 46.000đ, Lãi 14.800đ và không có đơn nhập tay ngày đó
- **THEN** dòng 09/11 có doanh thu sheet = app = 46.000đ, lãi sheet = app = 14.800đ, chênh lệch 0

#### Scenario: Có đơn nhập tay cùng ngày
- **WHEN** ngày 05/03 có đơn nhập từ sheet khớp sheet và thêm một đơn nhập tay trong app 60.000đ còn nợ
- **THEN** dòng 05/03 lệch 0đ và tổng còn nợ dùng để đối chiếu không gồm 60.000đ của đơn nhập tay

#### Scenario: Nhập lại không đổi giá
- **WHEN** admin nhập lại đúng BẢNG GIÁ đã nhập
- **THEN** kết quả có giá mới 0 và giá cập nhật 0

#### Scenario: Tổng nợ lệch
- **WHEN** admin nhập tổng còn nợ trên sheet khác tổng còn nợ của app sau khi nhập
- **THEN** kết quả đối chiếu có `ok = false` và hiện cả hai con số

### Requirement: Báo lỗi dòng hỏng
Hệ thống SHALL không dừng cả lần nhập vì dòng hỏng mà bỏ qua dòng đó và ghi cảnh báo gồm file, số dòng trên sheet (1 = dòng đầu) và lý do: không đọc được ngày, thiếu tên khách, thiếu tên món, không đọc được giá, không đọc được ca, số lượng không hợp lệ, dòng nợ không khớp đơn. Cảnh báo MUST được hiện ở bước đọc thử dạng "<file> dòng <n>: <lý do>" và trả lại khi nhập. Lỗi ở dữ liệu quyết định (`decisions` không phải JSON, sai kiểu mảng, nhóm gộp thiếu `keep`/`merge`, `expectedTotalOwing` không phải số) MUST làm request bị từ chối với lỗi 400.

#### Scenario: Ngày hỏng ở SỔ ĐƠN
- **WHEN** dòng 6 của SỔ ĐƠN có ô ngày là "oops"
- **THEN** dòng đó bị bỏ qua và cảnh báo là `{ file: "orders", row: 6, message: "Không đọc được ngày \"oops\"" }`

#### Scenario: decisions không hợp lệ
- **WHEN** commit gửi `decisions` không phải JSON hợp lệ
- **THEN** hệ thống trả lỗi 400 "decisions không phải JSON hợp lệ" và không ghi gì

### Requirement: Lấy mã đơn từ cột "Mã đơn" của SỔ ĐƠN
Hệ thống SHALL đọc cột "Mã đơn" của SỔ ĐƠN (cột R khi không có dòng tiêu đề) và gán mã đó cho đơn được gom, kể cả khi nhập lại. Mã hợp lệ có dạng `PTN-YYMMDD-NNNN`. Đơn có mã trống hoặc sai dạng MUST được cấp mã mới theo quy tắc cấp mã đơn kèm cảnh báo. Sau khi nhập, đơn tạo mới trong app MUST nhận số thứ tự lớn hơn mọi mã đã nhập của cùng ngày giao.

#### Scenario: Giữ mã từ sheet
- **WHEN** các dòng SỔ ĐƠN của đơn "Hoài Trần" H2/2601 ngày 11/12/2026 có cột "Mã đơn" là `PTN-261211-0002`
- **THEN** đơn được nhập có mã `PTN-261211-0002` và tìm được bằng mã này trong app

#### Scenario: Mã sai dạng
- **WHEN** dòng 15 của SỔ ĐƠN có cột "Mã đơn" là `PTN-2612-2`
- **THEN** đơn được cấp mã mới và có cảnh báo `orders` dòng 15 "Mã đơn "PTN-2612-2" không hợp lệ — cấp mã mới"

#### Scenario: Tạo đơn sau khi nhập
- **WHEN** ngày 11/12/2026 đã nhập các mã đến `PTN-261211-0009` và người nhập tạo đơn mới cho ngày đó trong app
- **THEN** đơn mới có mã `PTN-261211-0010`

#### Scenario: Các dòng của một đơn ghi mã khác nhau
- **WHEN** hai dòng gom vào cùng một đơn có mã `PTN-261211-0002` và `PTN-261211-0003`
- **THEN** đơn lấy mã của dòng đầu tiên và có cảnh báo cho dòng ghi mã khác

#### Scenario: Mã trên sheet đã thuộc đơn khác trong app
- **WHEN** mã trên sheet đã là mã của một đơn khác trong app (khác khoá nhập)
- **THEN** đơn đang nhập giữ mã hiện có (hoặc được cấp mã mới nếu chưa có) và có cảnh báo trùng mã
