## ADDED Requirements

### Requirement: Giới hạn đăng nhập sai theo IP
Hệ thống SHALL đếm số lần đăng nhập thất bại (SĐT không tồn tại, tài khoản bị tắt hoặc PIN sai) theo địa chỉ IP của client, trong cửa sổ 15 phút tính từ lần sai đầu tiên. Khi một IP đạt 20 lần sai trong cửa sổ, mọi lần gọi `POST /api/auth/login` từ IP đó MUST bị từ chối với 429 "Đăng nhập sai nhiều lần, thử lại sau N phút" (N làm tròn lên) cho tới hết cửa sổ, không tra cứu người dùng, không kiểm tra PIN và không tăng bộ đếm của tài khoản. Giới hạn này áp dụng thêm, không thay thế khoá theo tài khoản. Địa chỉ IP MUST là IP client thật phía sau reverse proxy.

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
