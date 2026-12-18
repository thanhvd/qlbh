## MODIFIED Requirements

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
