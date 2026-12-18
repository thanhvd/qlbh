# Spec Delta

## ADDED Requirements

### Requirement: IP client thật qua chuỗi reverse proxy
IP dùng cho giới hạn đăng nhập sai theo IP MUST là IP của client kết nối tới reverse proxy dùng chung của VPS, được giữ nguyên qua cả chuỗi reverse proxy dùng chung → proxy web của app → API. Proxy web của app SHALL chỉ tin `X-Forwarded-For` từ mạng của reverse proxy dùng chung và chuyển sang API đúng một IP client. Giá trị `X-Forwarded-For` do client tự gửi MUST NOT làm đổi IP được đếm.

#### Scenario: Hai người dùng sau cùng reverse proxy
- **WHEN** IP A bị chặn vì sai 20 lần và người dùng ở IP B đăng nhập qua `https://qlbh.thanhvu.work`
- **THEN** người dùng ở IP B không bị chặn, dù mọi request đều đi qua cùng reverse proxy dùng chung

#### Scenario: Client giả X-Forwarded-For
- **WHEN** client ở IP A đang bị chặn gửi đăng nhập kèm header `X-Forwarded-For: 9.9.9.9`
- **THEN** request vẫn được đếm cho IP A và nhận 429
