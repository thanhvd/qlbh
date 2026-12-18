## ADDED Requirements

### Requirement: Giới hạn đăng nhập sai theo IP
Hệ thống SHALL đếm số lần đăng nhập thất bại (SĐT không tồn tại, tài khoản bị tắt, tài khoản đang bị khoá hoặc PIN sai) theo địa chỉ IP của client, trong cửa sổ cố định 15 phút tính từ lần sai đầu tiên. Khi một IP đạt 20 lần sai trong cửa sổ, mọi lần gọi `POST /api/auth/login` từ IP đó MUST bị từ chối với 429 "Đăng nhập sai nhiều lần, thử lại sau N phút" (N làm tròn lên) cho tới hết cửa sổ, không tra cứu người dùng, không kiểm tra PIN và không tăng bộ đếm của tài khoản. Đăng nhập đúng MUST NOT đặt lại bộ đếm IP. Giới hạn này áp dụng thêm, không thay thế khoá theo tài khoản. Địa chỉ IP MUST là IP client thật phía sau reverse proxy (tin đúng 1 hop `X-Forwarded-For`). Bộ đếm nằm trong bộ nhớ của process API và mất khi khởi động lại.

#### Scenario: Dò nhiều SĐT từ một máy
- **WHEN** một IP gửi 20 lần đăng nhập sai với 20 SĐT khác nhau trong 10 phút
- **THEN** lần gửi thứ 21 từ IP đó nhận 429 "Đăng nhập sai nhiều lần, thử lại sau 5 phút"
- **AND** không tài khoản nào bị tăng `failedLogins` bởi lần gửi thứ 21

#### Scenario: IP khác không bị ảnh hưởng
- **WHEN** IP A đang bị chặn và người dùng ở IP B đăng nhập đúng SĐT và PIN
- **THEN** người dùng ở IP B đăng nhập thành công

#### Scenario: Hết cửa sổ
- **WHEN** IP bị chặn đã qua 15 phút kể từ lần sai đầu tiên của cửa sổ
- **THEN** IP đó được thử đăng nhập lại và bộ đếm bắt đầu từ 0

## MODIFIED Requirements

### Requirement: Khoá tài khoản khi sai PIN nhiều lần
Mỗi lần sai PIN hệ thống SHALL tăng nguyên tử bộ đếm `failedLogins`. Khi bộ đếm chia hết cho 5, tài khoản MUST bị khoá trong `15 × (failedLogins / 5)` phút (15′, 30′, 45′…). Bộ đếm và thời điểm khoá chỉ được đặt lại khi đăng nhập đúng hoặc khi admin đặt PIN mới cho người dùng (mở khoá). Trong thời gian khoá, mọi lần đăng nhập MUST bị từ chối với cùng lỗi 401 "Sai số điện thoại hoặc PIN" như SĐT không tồn tại hay PIN sai (không để lộ SĐT có trong hệ thống), mà không kiểm tra PIN và không tăng bộ đếm.

#### Scenario: Sai lần thứ 5
- **WHEN** người dùng nhập sai PIN lần thứ 5 liên tiếp
- **THEN** tài khoản bị khoá 15 phút

#### Scenario: Sai thêm sau khi hết khoá
- **WHEN** hết thời gian khoá và người dùng tiếp tục nhập sai đến lần thứ 10
- **THEN** tài khoản bị khoá 30 phút

#### Scenario: Đăng nhập khi đang bị khoá
- **WHEN** tài khoản còn bị khoá 7 phút và người dùng gửi đúng PIN
- **THEN** hệ thống trả 401 "Sai số điện thoại hoặc PIN", giống hệt thông báo cho SĐT không tồn tại

#### Scenario: Admin mở khoá bằng PIN mới
- **WHEN** tài khoản đang bị khoá và admin đặt PIN mới cho người dùng đó ở màn Cài đặt
- **THEN** `failedLogins` về 0, thời điểm khoá bị xoá và người dùng đăng nhập ngay được bằng PIN mới
