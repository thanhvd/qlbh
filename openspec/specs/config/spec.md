# config Specification

## Purpose
Quản lý cấu hình vận hành: tòa/điểm giao, ca giao, người ship và lịch nghỉ theo ngày, tham số xếp ship, người dùng, và chốt sổ ngày. Cấu hình được đọc gộp một lần cho màn nhập đơn/xếp ship và chỉ admin được sửa.

## Requirements

### Requirement: Đọc cấu hình gộp
Hệ thống SHALL trả về trong `GET /api/config?date=YYYY-MM-DD` (mọi người đã đăng nhập) gồm: `locations` sắp theo `sortOrder` rồi `code`; `slots` sắp theo phút tăng dần; `shippers` sắp theo `priority` tăng dần, mỗi người có cờ `offToday` (nghỉ trong ngày được hỏi); `availability` của ngày đó; và `dispatch` (tham số xếp ship). Khi không truyền `date`, hệ thống MUST dùng ngày hôm nay theo giờ Asia/Ho_Chi_Minh.

#### Scenario: Người ship nghỉ trong ngày
- **WHEN** người ship có bản ghi nghỉ (`off = true`) ngày 2026-11-20 và client gọi `GET /api/config?date=2026-11-20`
- **THEN** người ship đó có `offToday = true`

#### Scenario: Không truyền ngày
- **WHEN** client gọi `GET /api/config` không có `date`
- **THEN** `offToday` và `availability` tính theo ngày hôm nay giờ Việt Nam

### Requirement: Quản lý tòa / điểm giao
Admin SHALL lưu danh sách tòa qua `PUT /api/config/locations` với `items` gồm `code` (bắt buộc), `name` (mặc định rỗng), `minutes` (số nguyên ≥ 1, phút giao tính từ nhà), `far` (Xa/Gần), `sortOrder` (mặc định 0). Mã tòa MUST được chuẩn hoá (ví dụ "h3.1" → "H31") rồi upsert theo mã; tòa không có trong danh sách gửi lên không bị xoá. Xoá qua `DELETE /api/config/locations/:code` MUST chuẩn hoá `:code` theo cùng quy tắc với PUT, MUST bị từ chối với 400 "Tòa X đã có N đơn, không xoá được" khi tòa đã có đơn, trả 404 khi không có tòa đó, và khi xoá được MUST ghi nhật ký `location` `delete`. Web gửi `sortOrder` theo thứ tự dòng trên màn hình.

#### Scenario: Thêm tòa với mã viết thường
- **WHEN** admin lưu tòa có `code` "h 2", `minutes` 10, `far` true
- **THEN** tòa được lưu với mã "H2"

#### Scenario: Xoá tòa đã có đơn
- **WHEN** admin xoá tòa "H1" đang được 3 đơn dùng
- **THEN** hệ thống trả 400 "Tòa H1 đã có 3 đơn, không xoá được" và tòa vẫn còn

#### Scenario: Xoá tòa với mã viết lệch
- **WHEN** tòa "H31" chưa có đơn và admin gọi `DELETE /api/config/locations/h3.1`
- **THEN** tòa "H31" bị xoá và có bản ghi nhật ký `location`/`H31`/`delete`

### Requirement: Quản lý ca giao
Ca giao SHALL được biểu diễn bằng số phút trong ngày (390 = 6h30). Admin SHALL thay toàn bộ danh sách ca qua `PUT /api/config/slots` trong một transaction: ca không có trong danh sách MUST bị xoá, ca có trong danh sách được upsert. `evening` mặc định là `minutes >= 900` (từ 15h), `active` mặc định `true`. Web cho bấm vào ca để bật/tắt `active`, × để xoá, và thêm ca bằng ô chọn giờ.

#### Scenario: Thêm ca tối
- **WHEN** admin thêm ca 19:30 (1170 phút) không truyền `evening`
- **THEN** ca được lưu với `evening = true`, `active = true`

#### Scenario: Bỏ một ca khỏi danh sách
- **WHEN** admin lưu danh sách không còn ca 360
- **THEN** ca 360 bị xoá khỏi DB

### Requirement: Quản lý người ship
Admin SHALL tạo hoặc sửa người ship qua `POST /api/config/shippers` (có `id` → sửa, không có → tạo) với `name`, `priority` (nhỏ = được giao trước), `acceptBefore`/`acceptFrom` (phút trong ngày; để trống cả hai = nhận mọi ca), `active` (mặc định `true` khi tạo), `color`, `shortLabel` (nhãn viết tắt in bill, ví dụ T, P, L; để trống = chữ cái đầu của tên viết hoa) và `userId` để gắn với một tài khoản đăng nhập (mỗi tài khoản gắn tối đa một người ship). Hai người ship đang hoạt động MUST không có cùng nhãn viết tắt (sau khi áp mặc định); trùng thì hệ thống trả 400 yêu cầu khai báo nhãn riêng.

#### Scenario: Tạo người ship giới hạn giờ
- **WHEN** admin tạo người ship "Lâm" với `acceptBefore` 390 và `acceptFrom` 1170
- **THEN** người ship được tạo, `active = true`, chỉ nhận ca trước 06:30 hoặc từ 19:30

#### Scenario: Gắn tài khoản
- **WHEN** admin chọn tài khoản cho người ship và lưu
- **THEN** `GET /api/auth/me` của tài khoản đó trả `shipperId` của người ship

#### Scenario: Nhãn viết tắt mặc định
- **WHEN** người ship "Thành" để trống `shortLabel`
- **THEN** nhãn viết tắt in bill của Thành là "T"

#### Scenario: Trùng chữ cái đầu
- **WHEN** đã có người ship đang hoạt động "Thành" (nhãn T) và admin tạo người ship "Tâm" để trống `shortLabel`
- **THEN** hệ thống trả 400 yêu cầu khai báo nhãn viết tắt riêng và không lưu
- **AND** khi admin nhập `shortLabel` "Tm" thì lưu được

### Requirement: Lịch nghỉ và khung giờ riêng theo ngày
Admin SHALL đặt trạng thái của một người ship cho một ngày qua `PUT /api/config/shippers/:id/availability/:date` với `off`, `acceptBefore`, `acceptFrom`. Khi `off = false` và không có giờ nào, hệ thống MUST xoá bản ghi của ngày đó; ngược lại SHALL upsert bản ghi theo (người ship, ngày).

#### Scenario: Báo nghỉ đột xuất
- **WHEN** admin gửi `off = true` cho người ship ngày 2026-11-20
- **THEN** người ship có `offToday = true` khi đọc cấu hình ngày đó

#### Scenario: Huỷ nghỉ
- **WHEN** admin gửi `off = false` không kèm giờ
- **THEN** bản ghi lịch của ngày đó bị xoá

### Requirement: Tham số xếp ship
Admin SHALL lưu tham số xếp ship qua `PUT /api/config/dispatch` gồm 7 số nguyên: `mergeWindow`, `sameBuildingDiscount`, `minMinutes`, `returnHome` (≥ 0) và `defaultMinutes`, `maxPerTrip`, `maxConcurrent` (≥ 1), lưu vào `Setting` khoá `dispatch`. Khi đọc, hệ thống MUST trộn giá trị đã lưu lên giá trị mặc định (15, 5, 2, 5, 20, 50, 2 theo thứ tự trên).

#### Scenario: Chưa lưu tham số
- **WHEN** chưa có bản ghi `Setting` `dispatch`
- **THEN** `GET /api/config` trả `dispatch` bằng giá trị mặc định

#### Scenario: Giá trị không hợp lệ
- **WHEN** admin gửi `maxPerTrip` = 0
- **THEN** hệ thống trả 400 và không lưu

### Requirement: Quản lý người dùng
Admin SHALL xem danh sách qua `GET /api/config/users` (chỉ `id`, `name`, `phone`, `roles`, `active`, không trả PIN) và tạo/sửa qua `POST /api/config/users`. `phone` MUST gồm 9–11 chữ số; `roles` MUST là danh sách không rỗng trong `admin`, `entry`, `shipper`; `pin` (4–6 số) MUST có khi tạo mới ("Cần PIN cho người dùng mới"), khi sửa để trống thì giữ PIN cũ. Khi sửa có PIN mới, hệ thống SHALL đặt lại `failedLogins` về 0, xoá thời điểm khoá (mở khoá tài khoản) và xoá mọi phiên của người đó. Khi người dùng bị đặt `active = false`, hệ thống SHALL xoá mọi phiên của người đó. SĐT trùng MUST trả 409. Mỗi lần tạo/sửa thành công SHALL phát sự kiện realtime `config`.

#### Scenario: Tạo người dùng không có PIN
- **WHEN** admin tạo người dùng mới không có `pin`
- **THEN** hệ thống trả 400 "Cần PIN cho người dùng mới"

#### Scenario: Tắt người dùng
- **WHEN** admin bỏ chọn "Hoạt động" của một người dùng và lưu
- **THEN** mọi phiên của người dùng đó bị xoá và họ không đăng nhập lại được

#### Scenario: Đặt PIN mới cho tài khoản bị khoá
- **WHEN** tài khoản đang bị khoá, đang đăng nhập trên 2 máy, và admin lưu người dùng đó với PIN mới
- **THEN** tài khoản hết bị khoá, cả 2 máy bị đăng xuất và người dùng đăng nhập được bằng PIN mới

#### Scenario: Sửa người dùng không đổi PIN
- **WHEN** admin đổi tên một người dùng đang hoạt động và để trống PIN
- **THEN** PIN và các phiên đang có của người đó được giữ nguyên

### Requirement: Chốt sổ ngày
Hệ thống SHALL cho mọi người đã đăng nhập xem 60 ngày đã chốt gần nhất qua `GET /api/config/closed-days` (mới nhất trước). Admin SHALL chốt sổ qua `POST /api/config/closed-days/:date` (ghi người chốt, gọi lại không lỗi) và mở lại qua `DELETE /api/config/closed-days/:date`. `:date` MUST là ngày có thật dạng `YYYY-MM-DD`, nếu không (ví dụ `2026-02-30`, `20261120`) trả lỗi 400 "Ngày không hợp lệ" và không ghi gì. Sau khi chốt, chỉ admin MUST được tạo/sửa đơn của ngày đó.

#### Scenario: Chốt sổ
- **WHEN** admin chốt ngày 2026-11-20
- **THEN** ngày đó có trong `GET /api/config/closed-days` và người nhập đơn sửa đơn ngày đó nhận 403 "Ngày đã chốt sổ, chỉ admin sửa được"

#### Scenario: Mở lại
- **WHEN** admin gọi `DELETE /api/config/closed-days/2026-11-20`
- **THEN** ngày đó không còn trong danh sách đã chốt

#### Scenario: Ngày không có thật
- **WHEN** admin gọi `POST /api/config/closed-days/2026-02-30`
- **THEN** hệ thống trả lỗi 400 `Ngày không hợp lệ: "2026-02-30" (cần YYYY-MM-DD)` và không chốt ngày nào

### Requirement: Dữ liệu khởi tạo
Script seed (`prisma/seed.ts`) SHALL tạo bằng upsert, không ghi đè dữ liệu đã có: tòa H1 (20′, Xa), H2 (10′, Xa), H31 (10′, Gần), H32 "Nhà" (5′, Gần), H4 (15′, Xa), CTY K (20′, Xa); ca 360, 375, 390, 420, 450, 480, 510, 540, 1110, 1140, 1170, 1200; tham số xếp ship mặc định; admin "Thành" với SĐT `ADMIN_PHONE` (mặc định `0900000000`), PIN `ADMIN_PIN` (mặc định `1234`), vai trò `admin` + `shipper`; người ship Thành (ưu tiên 1, gắn admin, không giới hạn giờ), Lâm (ưu tiên 2, trước 390 / từ 1170), Phượng (ưu tiên 3, từ 390), chỉ tạo khi chưa có người ship cùng tên.

#### Scenario: Seed lần đầu
- **WHEN** chạy seed trên DB rỗng không đặt biến môi trường
- **THEN** đăng nhập được bằng SĐT `0900000000`, PIN `1234`

#### Scenario: Seed lại
- **WHEN** chạy seed lần hai sau khi admin đã sửa phút của tòa H1
- **THEN** giá trị đã sửa được giữ nguyên

### Requirement: Tên shop in trên bill
Admin SHALL xem và lưu tên shop in ở dòng "FB Shop: …" của bill qua `GET`/`PUT /api/config/shop` (`name`, chuỗi đã trim, tối đa 60 ký tự), lưu vào `Setting` khoá `shop`. Chưa lưu thì tên shop là chuỗi rỗng. Màn Cài đặt SHALL có ô sửa tên shop.

#### Scenario: Lưu tên shop
- **WHEN** admin lưu tên shop "Lại Thị Phượng"
- **THEN** bill in sau đó có dòng "FB Shop: Lại Thị Phượng"

#### Scenario: Nhân viên nhập đơn sửa tên shop
- **WHEN** người dùng vai trò `entry` gọi `PUT /api/config/shop`
- **THEN** hệ thống từ chối với lỗi 403

### Requirement: Tài khoản nhận chuyển khoản
Admin SHALL xem và lưu tài khoản nhận tiền qua `GET`/`PUT /api/config/bank` gồm `bin` (6 chữ số, mã BIN ngân hàng), `bankName` (tên ngân hàng in trên bill, ví dụ "TPBank"), `accountNo` (1–19 chữ số) và `accountName` (tên chủ TK), lưu vào `Setting` khoá `bank`. Thiếu trường hoặc sai định dạng MUST trả 400 và không lưu. Chưa lưu thì `GET` trả `null`. Màn Cài đặt SHALL có mục sửa tài khoản nhận tiền.

#### Scenario: Lưu tài khoản TPBank
- **WHEN** admin lưu `bin` 970423, `bankName` "TPBank", `accountNo` 00120987001, `accountName` "LAI THI PHUONG"
- **THEN** `GET /api/config/bank` trả đúng các giá trị đó và bill in sau đó dùng tài khoản này

#### Scenario: BIN sai
- **WHEN** admin lưu `bin` là "97042"
- **THEN** hệ thống trả 400 và không lưu

#### Scenario: Nhân viên nhập đơn sửa tài khoản
- **WHEN** người dùng vai trò `entry` gọi `PUT /api/config/bank`
- **THEN** hệ thống từ chối với lỗi 403
