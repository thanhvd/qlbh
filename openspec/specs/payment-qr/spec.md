# payment-qr Specification

## Purpose
Tạo mã QR chuyển khoản VietQR ngay trong app để in lên bill giao hàng: khách quét là app ngân hàng điền sẵn số tiền và nội dung có mã đơn, giúp chủ shop đối soát sao kê theo mã đơn.

## Requirements

### Requirement: Tạo chuỗi VietQR trong app
Hệ thống SHALL tạo chuỗi QR theo chuẩn VietQR (EMVCo) ngay trong app, không gọi dịch vụ ngoài: tag 00 = `01`; tag 01 = `12` (QR động) hoặc `11` (QR tĩnh); tag 38 gồm GUID `A000000727`, BIN + số TK từ cài đặt và mã dịch vụ `QRIBFTTA`; tag 53 = `704`; tag 54 = số tiền (chỉ QR động); tag 58 = `VN`; tag 62 mục 08 = nội dung (chỉ QR động); tag 63 = CRC16-CCITT (khởi tạo `FFFF`) của toàn chuỗi.

#### Scenario: QR động cho đơn mẫu
- **WHEN** cài đặt là BIN 970423, số TK 00120987001, tạo QR động số tiền 50.000đ, nội dung `PTN-261211-0002 Hoai Tran 2601 H2`
- **THEN** chuỗi QR là `00020101021238550010A000000727012500069704230111001209870010208QRIBFTTA53037045405500005802VN62370833PTN-261211-0002 Hoai Tran 2601 H26304F93B`

#### Scenario: QR tĩnh
- **WHEN** tạo QR tĩnh với cùng tài khoản
- **THEN** chuỗi QR là `00020101021138550010A000000727012500069704230111001209870010208QRIBFTTA53037045802VN63042876`, không có tag 54 và tag 62

### Requirement: Nội dung chuyển khoản theo đơn
Nội dung chuyển khoản của đơn SHALL là mã đơn, tên khách, phòng, tòa nối bằng một dấu cách, bỏ dấu tiếng Việt ("đ" → "d"), chỉ giữ chữ, số, dấu cách và "-", tối đa 50 ký tự. Phần trống được bỏ qua; điểm ngoài chung cư không có phòng chỉ ghi mã điểm. Khi quá 50 ký tự, hệ thống MUST rút ngắn tên khách trước, giữ nguyên mã đơn, phòng và tòa.

#### Scenario: Đơn mẫu
- **WHEN** đơn `PTN-261211-0002` của "Hoài Trần" phòng 2601 tòa H2
- **THEN** nội dung là `PTN-261211-0002 Hoai Tran 2601 H2`

#### Scenario: Tên khách dài
- **WHEN** tên khách có 45 ký tự và đơn ở phòng 2601 tòa H2
- **THEN** nội dung không quá 50 ký tự, bắt đầu bằng mã đơn và kết thúc bằng `2601 H2`

### Requirement: QR động trên bill
Mỗi bill có nội dung SHALL in QR động ở vùng phải thân bill với số tiền = tổng tiền đơn và nội dung chuyển khoản của đơn, khi đã cấu hình tài khoản nhận tiền. Dưới QR MUST in hai dòng "<tên ngân hàng>: <số TK>" và tên chủ TK.

#### Scenario: Bill đơn mẫu
- **WHEN** in bill cho đơn `PTN-261211-0002` tổng 50.000đ với tài khoản TPBank 00120987001 – LAI THI PHUONG
- **THEN** vùng phải có QR động và dưới QR là "TPBank: 00120987001" và "LAI THI PHUONG"

#### Scenario: Quét bản in
- **WHEN** quét QR trên bản in của bill đó bằng app ngân hàng
- **THEN** app điền sẵn tài khoản 00120987001, số tiền 50.000đ và nội dung `PTN-261211-0002 Hoai Tran 2601 H2`

### Requirement: QR tĩnh trên bill trống
Bill trống SHALL in QR tĩnh không có số tiền và không có nội dung ở vùng QR, cùng hai dòng tên ngân hàng/số TK và tên chủ TK như bill có nội dung.

#### Scenario: Bill trống
- **WHEN** trang cuối có ô dư in bill trống
- **THEN** mỗi bill trống có QR tĩnh; quét ra đúng tài khoản nhận và để khách tự nhập số tiền

### Requirement: Chưa cấu hình tài khoản nhận tiền
Khi chưa lưu tài khoản nhận tiền, hệ thống SHALL vẫn tạo PDF bill nhưng để trống vùng QR và hai dòng ngân hàng.

#### Scenario: In bill khi chưa cấu hình
- **WHEN** admin chưa lưu tài khoản nhận tiền và in bill
- **THEN** PDF được tạo, các bill không có QR và không có dòng ngân hàng

### Requirement: Đối soát chuyển khoản tay theo mã đơn
Vì nội dung chuyển khoản chứa mã đơn, người dùng SHALL đối soát sao kê bằng cách tìm mã đơn ở Thu nợ hoặc ở Sổ đơn của ngày giao rồi đánh dấu đơn đã thu với hình thức chuyển khoản. Tự khớp sao kê không thuộc phạm vi này.

#### Scenario: Khớp một dòng sao kê
- **WHEN** sao kê có khoản 50.000đ nội dung `PTN-261211-0002 Hoai Tran 2601 H2` và người dùng gõ `PTN-261211-0002` ở ô tìm của Thu nợ rồi chọn đã thu bằng Chuyển khoản
- **THEN** đơn `PTN-261211-0002` có `paid = true`, `paymentMethod = transfer`
