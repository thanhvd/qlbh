# auth Specification

## Purpose
Xác thực người dùng bằng số điện thoại + mã PIN với phiên lưu trong cookie, khoá tài khoản khi đoán sai, phân quyền theo vai trò (admin, entry, shipper) và ẩn số liệu lãi/giá vốn với người không phải admin.

## Requirements

### Requirement: Đăng nhập bằng SĐT và PIN
Hệ thống SHALL cho đăng nhập qua `POST /api/auth/login` (route công khai) với `phone` và `pin`. PIN MUST gồm 4–6 chữ số (sai định dạng → 400 "PIN gồm 4–6 số"). Số điện thoại SHALL được bỏ mọi ký tự không phải số trước khi tra cứu. Người dùng không tồn tại, đã bị tắt (`active = false`) hoặc PIN sai MUST nhận cùng lỗi 401 "Sai số điện thoại hoặc PIN". PIN được so với `pinHash` (bcrypt, cost 10).

#### Scenario: Đăng nhập đúng
- **WHEN** người dùng đang hoạt động gửi đúng SĐT và PIN
- **THEN** hệ thống trả `{ ok: true }`, đặt lại số lần sai về 0, xoá thời điểm khoá
- **AND** tạo phiên mới và đặt cookie phiên

#### Scenario: SĐT có ký tự phân cách
- **WHEN** người dùng nhập SĐT "0900 000 000"
- **THEN** hệ thống tra cứu với "0900000000"

#### Scenario: Tài khoản bị tắt
- **WHEN** người dùng có `active = false` đăng nhập đúng PIN
- **THEN** hệ thống trả 401 "Sai số điện thoại hoặc PIN"

### Requirement: Khoá tài khoản khi sai PIN nhiều lần
Mỗi lần sai PIN hệ thống SHALL tăng nguyên tử bộ đếm `failedLogins`. Khi bộ đếm chia hết cho 5, tài khoản MUST bị khoá trong `15 × (failedLogins / 5)` phút (15′, 30′, 45′…). Bộ đếm chỉ được đặt lại khi đăng nhập đúng. Trong thời gian khoá, mọi lần đăng nhập MUST bị từ chối với 401 "Đăng nhập sai nhiều lần, thử lại sau N phút" (N làm tròn lên) mà không kiểm tra PIN và không tăng bộ đếm.

#### Scenario: Sai lần thứ 5
- **WHEN** người dùng nhập sai PIN lần thứ 5 liên tiếp
- **THEN** tài khoản bị khoá 15 phút

#### Scenario: Sai thêm sau khi hết khoá
- **WHEN** hết thời gian khoá và người dùng tiếp tục nhập sai đến lần thứ 10
- **THEN** tài khoản bị khoá 30 phút

#### Scenario: Đăng nhập khi đang bị khoá
- **WHEN** tài khoản còn bị khoá 7 phút và người dùng gửi đúng PIN
- **THEN** hệ thống trả 401 "Đăng nhập sai nhiều lần, thử lại sau 7 phút"

### Requirement: Phiên đăng nhập qua cookie
Khi đăng nhập thành công hệ thống SHALL sinh token ngẫu nhiên 32 byte (base64url), chỉ lưu `sha256(token)` trong bảng `Session`, hạn 30 ngày, và đặt cookie `sid` với `httpOnly`, `sameSite=lax`, `path=/`, `secure` khi biến môi trường `COOKIE_SECURE=true`. Phiên MUST bị coi là không hợp lệ khi không tìm thấy, đã hết hạn, cookie không giải mã được, hoặc người dùng đã bị tắt. `POST /api/auth/logout` (công khai) SHALL xoá phiên hiện tại và xoá cookie. Hệ thống SHALL xoá các phiên hết hạn lúc 03:00 mỗi ngày (giờ Asia/Ho_Chi_Minh).

#### Scenario: Đăng xuất
- **WHEN** người dùng gọi `POST /api/auth/logout`
- **THEN** phiên tương ứng với cookie bị xoá khỏi DB và cookie `sid` bị xoá

#### Scenario: Phiên hết hạn
- **WHEN** request mang cookie của phiên đã quá 30 ngày
- **THEN** hệ thống trả 401 "Chưa đăng nhập"

### Requirement: Thông tin người dùng hiện tại
Hệ thống SHALL trả về `GET /api/auth/me` gồm `id`, `name`, `phone`, `roles` và `shipperId` (id người ship gắn với tài khoản, hoặc `null`). Web MUST dùng endpoint này để quyết định hiển thị màn hình đăng nhập (401 → chưa đăng nhập).

#### Scenario: Tài khoản gắn người ship
- **WHEN** tài khoản admin đã gắn với người ship "Thành" gọi `/api/auth/me`
- **THEN** response có `roles` chứa `admin` và `shipperId` là id của người ship đó

#### Scenario: Chưa đăng nhập trên web
- **WHEN** `/api/auth/me` trả 401
- **THEN** web hiển thị màn hình đăng nhập

### Requirement: Phân quyền theo vai trò
Mọi route API SHALL yêu cầu đăng nhập trừ route đánh dấu công khai (`/auth/login`, `/auth/logout`). Vai trò hợp lệ là `admin`, `entry` (nhập đơn), `shipper`. Route có giới hạn vai trò MUST trả 403 "Không có quyền" khi người dùng không có vai trò nào trong danh sách; `admin` MUST luôn được qua. Cụ thể: báo cáo, nhập Google Sheet, mọi thao tác ghi cấu hình, ghi món/giá, xếp/chốt ship, xoá đơn và ghép khách chỉ admin; sổ đơn, soạn hàng, thu nợ, khách hàng, xem xếp ship cho admin và entry; `PATCH /orders/:id/status`, `GET /dispatch/:date/mine`, `GET /config`, `GET /config/closed-days` và `GET /products` cho mọi người đã đăng nhập. Web SHALL chỉ hiện menu theo vai trò (admin thấy tất cả).

#### Scenario: Người nhập đơn gọi báo cáo
- **WHEN** người dùng chỉ có vai trò `entry` gọi `GET /api/reports`
- **THEN** hệ thống trả 403 "Không có quyền"

#### Scenario: Admin gọi route của entry
- **WHEN** admin không có vai trò `entry` gọi `GET /api/orders`
- **THEN** request được phép

#### Scenario: Menu của người ship
- **WHEN** người dùng chỉ có vai trò `shipper` đăng nhập web
- **THEN** menu chỉ có "Tuyến của tôi" và "Đăng xuất"

### Requirement: Đổi PIN của chính mình
Người dùng đã đăng nhập SHALL đổi PIN qua `POST /api/auth/pin` với `oldPin` và `newPin` (4–6 chữ số). PIN cũ sai MUST trả 401 "PIN cũ không đúng". Khi đổi thành công hệ thống SHALL lưu hash PIN mới và xoá mọi phiên khác của người dùng, giữ phiên hiện tại. Web có mục "Đổi PIN của tôi" trong màn Cấu hình.

#### Scenario: Đổi PIN thành công
- **WHEN** người dùng gửi đúng PIN cũ và PIN mới hợp lệ
- **THEN** PIN mới có hiệu lực và các thiết bị khác bị đăng xuất, thiết bị hiện tại vẫn đăng nhập

#### Scenario: Sai PIN cũ
- **WHEN** người dùng gửi PIN cũ sai
- **THEN** hệ thống trả 401 "PIN cũ không đúng" và PIN không đổi

### Requirement: Ẩn lãi và giá vốn với người không phải admin
Với mọi response HTTP gửi cho người dùng đã đăng nhập không có vai trò `admin`, hệ thống SHALL xoá đệ quy mọi khoá có tên chứa "profit" hoặc "cost" (không phân biệt hoa thường), ví dụ `profit`, `unitProfit`, `profitPct`. Response dạng file (`StreamableFile`) và các giá trị có `toJSON` (ví dụ ngày) MUST được giữ nguyên. Admin MUST nhận đủ dữ liệu.

#### Scenario: Người nhập đơn xem đơn
- **WHEN** người dùng vai trò `entry` gọi `GET /api/orders?date=...`
- **THEN** response không có trường `profit` của đơn và `unitProfit`/`profit` của từng dòng món

#### Scenario: Admin xem đơn
- **WHEN** admin gọi cùng endpoint
- **THEN** response có đủ các trường lãi

### Requirement: Màn hình đăng nhập
Web SHALL hiển thị form gồm "Số điện thoại" và "Mã PIN"; ô PIN chỉ nhận chữ số, tối đa 6 ký tự, nút "Đăng nhập" bị vô hiệu khi PIN dưới 4 số. Sau khi đăng nhập thành công web SHALL lưu SĐT vào localStorage (`lastPhone`) để điền sẵn lần sau và hiển thị lỗi từ API khi thất bại.

#### Scenario: Điền sẵn SĐT
- **WHEN** người dùng mở lại trang đăng nhập sau lần đăng nhập thành công trước đó
- **THEN** ô SĐT được điền sẵn số đã dùng

#### Scenario: PIN quá ngắn
- **WHEN** người dùng mới nhập 3 số PIN
- **THEN** nút "Đăng nhập" bị vô hiệu
