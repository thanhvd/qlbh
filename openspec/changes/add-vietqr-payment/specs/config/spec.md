## ADDED Requirements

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
