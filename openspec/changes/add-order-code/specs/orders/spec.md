## ADDED Requirements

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
