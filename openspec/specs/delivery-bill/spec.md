# delivery-bill Specification

## Purpose
In bill giao hàng A4 cho các đơn của một ngày theo kết quả xếp ship, để cắt ra dán lên túi hàng và chia ngay cho từng người ship, thay việc ghi tay lên túi.

## Requirements

### Requirement: Tạo PDF bill trên server
Hệ thống SHALL tạo file PDF bill giao hàng của một ngày qua `GET /prep/:date/bills.pdf`, gồm mọi đơn chưa xoá, không huỷ của ngày đó. Chỉ admin và nhân viên nhập đơn được gọi. PDF MUST được tạo ngay trên server của app, không gọi dịch vụ ngoài, dùng font đóng gói sẵn có đủ dấu tiếng Việt. Ngày không có đơn nào MUST trả lỗi 400 "Ngày này chưa có đơn".

#### Scenario: Tải bill cả ngày
- **WHEN** nhân viên nhập đơn gọi `GET /prep/2026-12-11/bills.pdf` cho ngày có 12 đơn không huỷ
- **THEN** hệ thống trả file PDF có 12 bill có nội dung trên 2 trang

#### Scenario: Người ship gọi in bill
- **WHEN** người dùng chỉ có vai trò `shipper` gọi `GET /prep/2026-12-11/bills.pdf`
- **THEN** hệ thống từ chối với lỗi 403

#### Scenario: Không cần mạng ngoài
- **WHEN** server không truy cập được Internet và admin tải bill
- **THEN** PDF vẫn được tạo đầy đủ chữ có dấu tiếng Việt

### Requirement: Bố cục trang bill
Mỗi trang PDF SHALL là khổ A4 dọc chứa 10 bill xếp 2 cột × 5 hàng, mỗi bill có viền nét đứt để cắt. Ô còn dư ở trang cuối MUST in bill trống. Bill MUST không có nền đặc: chữ đen trên nền trắng.

#### Scenario: 12 đơn
- **WHEN** in bill cho ngày có 12 đơn
- **THEN** trang 1 có 10 bill, trang 2 có 2 bill có nội dung và 8 bill trống

#### Scenario: Đúng 10 đơn
- **WHEN** in bill cho ngày có 10 đơn
- **THEN** PDF có đúng 1 trang và không có bill trống

### Requirement: Thứ tự bill
Bill SHALL được xếp theo người ship (theo thứ tự ưu tiên), trong mỗi người theo lượt rồi đơn thứ của người đó trong phương án xếp ship hiện có của ngày, để cắt xong chia ngay cho từng người. Đơn chưa có trong phương án MUST đứng sau, sắp theo ca (chưa có ca sau cùng), mã tòa, phòng; đơn "Tự lấy" đứng cuối cùng.

#### Scenario: Hai người ship
- **WHEN** Thành có các đơn nhãn `Thành (1.1)`, `Thành (1.2)`, `Thành (2.1)` và Phượng có `Phượng (1.1)`, Thành ưu tiên trước Phượng
- **THEN** thứ tự bill là T1.1, T1.2, T2.1, P1.1

#### Scenario: Ngày chưa xếp ship
- **WHEN** ngày chưa có phương án xếp ship
- **THEN** bill sắp theo ca, mã tòa, phòng và đơn "Tự lấy" ở cuối

### Requirement: Đầu bill
Đầu bill SHALL là một dòng chữ khoảng 15pt, đậm, có gạch dưới đậm: bên trái là ca dạng "Ca 6h15" (đơn chưa có ca ghi "Chưa xếp ca"), bên phải là nhãn ship viết tắt = nhãn viết tắt của người ship + lượt.đơn, ví dụ `Thành (1.1)` → `T1.1`, `Phượng (2.3)` → `P2.3`. Đơn chưa có trong phương án để trống phần nhãn; đơn "Tự lấy" ghi "Tự lấy".

#### Scenario: Đơn của Phượng
- **WHEN** đơn ca 7h có nhãn xếp ship `Phượng (2.3)` và nhãn viết tắt của Phượng là `P`
- **THEN** đầu bill ghi "Ca 7h" bên trái và "P2.3" bên phải

### Requirement: Dòng FB Shop và mã đơn
Dòng thứ hai của bill SHALL ghi "FB Shop: <tên shop>" bên trái (tên shop lấy từ cài đặt) và "Mã: <mã đơn>" in đậm bên phải.

#### Scenario: Dòng 2
- **WHEN** tên shop trong cài đặt là "Lại Thị Phượng" và đơn có mã `PTN-261211-0002`
- **THEN** dòng 2 ghi "FB Shop: Lại Thị Phượng" bên trái và "Mã: PTN-261211-0002" in đậm bên phải

### Requirement: Thân bill
Phần trái thân bill SHALL gồm: Mặt hàng (mỗi món một dòng dạng "Bánh đúc ×2"); FB đặt (tên khách); Căn/Tòa dạng "2601 – H2", điểm ngoài chung cư như SA01 chỉ ghi mã một lần; Số tiền in to, đậm dạng "50.000đ" (tổng tiền đơn); Ghi chú là ghi chú của đơn, giữ nguyên xuống dòng. Phần phải thân bill MUST dành cho QR thanh toán (capability `payment-qr`).

#### Scenario: Đơn hai món
- **WHEN** đơn của "Hoài Trần" H2/2601 có Bánh đúc ×2 và Chả cốm ×1, tổng 50.000đ, ghi chú "Giao 6h20\nĐể cửa"
- **THEN** thân bill có hai dòng mặt hàng "Bánh đúc ×2", "Chả cốm ×1", FB đặt "Hoài Trần", Căn/Tòa "2601 – H2", Số tiền "50.000đ" và ghi chú hai dòng "Giao 6h20" / "Để cửa"

#### Scenario: Điểm ngoài chung cư
- **WHEN** đơn giao tới điểm SA01 không có phòng riêng
- **THEN** Căn/Tòa chỉ ghi "SA01"

### Requirement: Chân bill
Chân mọi bill (kể cả bill trống) SHALL có dòng "CK ghi giúp em số căn nhé ^-^" in đậm nghiêng và dòng "Em cảm ơn các bác đã tin tưởng ủng hộ ạ!".

#### Scenario: Chân bill
- **WHEN** in bill cho một đơn bất kỳ
- **THEN** cuối bill có hai dòng chân bill đúng chữ như trên

### Requirement: Bill trống
Bill trống SHALL giữ nguyên khung bill (đầu bill, dòng FB Shop, thân, chân) nhưng thay giá trị bằng dòng chấm để ghi tay ca, ship, mã đơn và các mục Mặt hàng, FB đặt, Căn/Tòa, Số tiền, Ghi chú. Vùng QR của bill trống MUST dùng QR tĩnh không có số tiền (capability `payment-qr`).

#### Scenario: Ô dư cuối trang
- **WHEN** trang cuối chỉ có 3 bill có nội dung
- **THEN** 7 ô còn lại là bill trống có dòng chấm cho ca, ship, mã đơn và các mục

### Requirement: In lại chỉ đơn mới hoặc đã sửa
Mỗi lần tạo PDF, hệ thống SHALL ghi lại nội dung bill đã in của từng đơn. Với tham số `only=changed`, PDF MUST chỉ gồm đơn chưa từng in hoặc có nội dung bill khác lần in gần nhất (mặt hàng, số lượng, số tiền, ca, khách, căn/tòa, ghi chú, nhãn ship); đổi trạng thái giao hay thu tiền không làm đơn thành "đã sửa". Không có đơn nào như vậy MUST trả lỗi 400 "Không có đơn mới hoặc đã sửa từ lần in trước". Không có tham số thì in cả ngày.

#### Scenario: Đơn thêm sau khi in
- **WHEN** đã in bill cả ngày, sau đó người nhập thêm 2 đơn mới và sửa số lượng một đơn cũ, rồi bấm in đơn mới/đã sửa
- **THEN** PDF gồm đúng 3 bill đó, các ô dư là bill trống

#### Scenario: Chỉ đánh dấu đã giao
- **WHEN** sau lần in, một đơn chỉ được đánh dấu đã giao và không có đơn nào khác thay đổi
- **THEN** in đơn mới/đã sửa trả lỗi 400 "Không có đơn mới hoặc đã sửa từ lần in trước"

#### Scenario: Xếp lại làm đổi nhãn
- **WHEN** sau lần in, admin xếp ship lại và một đơn đổi từ `T1.2` sang `P1.1`
- **THEN** đơn đó có trong lần in đơn mới/đã sửa tiếp theo
