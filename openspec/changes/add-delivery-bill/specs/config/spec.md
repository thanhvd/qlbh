## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Tên shop in trên bill
Admin SHALL xem và lưu tên shop in ở dòng "FB Shop: …" của bill qua `GET`/`PUT /api/config/shop` (`name`, chuỗi đã trim, tối đa 60 ký tự), lưu vào `Setting` khoá `shop`. Chưa lưu thì tên shop là chuỗi rỗng. Màn Cài đặt SHALL có ô sửa tên shop.

#### Scenario: Lưu tên shop
- **WHEN** admin lưu tên shop "Lại Thị Phượng"
- **THEN** bill in sau đó có dòng "FB Shop: Lại Thị Phượng"

#### Scenario: Nhân viên nhập đơn sửa tên shop
- **WHEN** người dùng vai trò `entry` gọi `PUT /api/config/shop`
- **THEN** hệ thống từ chối với lỗi 403
