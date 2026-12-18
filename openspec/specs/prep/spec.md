# prep Specification

## Purpose
Màn hình Soạn hàng cho biết trong một ngày cần chuẩn bị bao nhiêu mỗi món (tổng và theo từng ca), tóm tắt ngày, cho đánh dấu món đã soạn, in danh sách giao và nhãn dán túi. API ở `apps/api/src/prep/`, giao diện ở `apps/web/src/pages/Prep.tsx`.

## Requirements

### Requirement: Tổng theo món trong ngày
Hệ thống SHALL tổng hợp qua `GET /prep/:date` mọi đơn của ngày chưa xoá và không ở trạng thái `cancelled` (kể cả đơn "Tự lấy"). Với mỗi món, hệ thống MUST trả về tổng số lượng, số đơn khác nhau có món đó, doanh thu (tổng thành tiền các dòng món), số lượng theo từng ca (khoá là số phút của ca, đơn chưa có ca dùng khoá `none`) và trạng thái đã soạn; danh sách món MUST được sắp theo tên theo thứ tự tiếng Việt. Chỉ admin và nhân viên nhập đơn được gọi các endpoint soạn hàng.

#### Scenario: Cùng món ở hai ca
- **WHEN** ngày có đơn A ca 6h đặt 2 hộp chân gà và đơn B ca 7h đặt 3 hộp chân gà
- **THEN** dòng "chân gà" có tổng 5, số đơn 2, cột 6h là 2 và cột 7h là 3

#### Scenario: Đơn huỷ không cần soạn
- **WHEN** một đơn trong ngày có trạng thái giao `cancelled`
- **THEN** các món của đơn đó không được cộng vào tổng soạn hàng

### Requirement: Cột ca và gộp theo lượt ship
Hệ thống SHALL trả về danh sách các ca thực tế có đơn trong ngày, sắp tăng dần với "Chưa xếp ca" ở cuối, cùng `mergeWindow` của tham số xếp ship. Khi bật công tắc "Gộp theo lượt ship", màn hình MUST gộp các cột ca cách ca mở lượt không quá `mergeWindow` phút thành một cột (nhãn dạng "6h–6h15") giống cách chia lượt khi xếp ship; cột "Chưa xếp ca" luôn đứng riêng.

#### Scenario: Gộp cột 6h và 6h15
- **WHEN** ngày có ca 6h, 6h15, 7h, `mergeWindow = 15` và người dùng bật "Gộp theo lượt ship"
- **THEN** bảng có cột "6h–6h15" bằng tổng hai ca và cột "7h"

### Requirement: Tóm tắt ngày
Hệ thống SHALL trả về số đơn, doanh thu dự kiến (tổng tiền đơn), lãi dự kiến, số đơn theo tòa (đơn không có tòa tính vào "—") và số đơn chưa xếp ca. Lãi MUST bị loại khỏi response với người dùng không phải admin và chỉ hiện trên màn hình cho admin.

#### Scenario: Nhân viên nhập đơn không thấy lãi
- **WHEN** người dùng vai trò `entry` mở màn hình Soạn hàng
- **THEN** họ thấy số đơn, doanh thu dự kiến, chưa xếp ca, theo tòa nhưng không thấy "Lãi dự kiến"

### Requirement: Đánh dấu món đã soạn
Hệ thống SHALL cho đánh dấu hoặc bỏ đánh dấu một món đã soạn trong một ngày qua `POST /prep/:date/check` (`productId`, `checked`); trạng thái được lưu theo cặp (ngày, món) và MUST phát sự kiện realtime để màn hình khác cập nhật. Món đã soạn hiện mờ và gạch ngang.

#### Scenario: Tích món đã soạn
- **WHEN** người dùng tích ô "Soạn" của một món
- **THEN** lần tải lại trang Soạn hàng của ngày đó món vẫn ở trạng thái đã soạn
- **AND** ngày khác không bị ảnh hưởng

### Requirement: Danh sách giao theo tuyến
Màn hình Soạn hàng SHALL liệt kê các đơn không huỷ của ngày, nhóm theo phương án xếp ship nếu có: theo lượt ship của ngày (thứ tự lượt), trong mỗi lượt theo người ship theo thứ tự ưu tiên với tiêu đề gồm tên và lượt riêng của người đó, trong mỗi người theo thứ tự giao; đơn "Tự lấy" vào nhóm "Tự lấy"; đơn chưa có trong phương án vào nhóm "Chưa xếp ship" (sắp theo ca, mã tòa, phòng). Mỗi dòng MUST hiện nhãn tuyến đầy đủ dạng "Thành (1.2)", mã đơn, ca, tòa/phòng, khách, tóm tắt món, ghi chú, tổng tiền và "Đã thu" hoặc "Thu tiền".

#### Scenario: Ngày chưa xếp ship
- **WHEN** ngày chưa có phương án xếp ship
- **THEN** mọi đơn giao nằm trong nhóm "Chưa xếp ship" và đơn tự lấy nằm trong nhóm "Tự lấy"

#### Scenario: Người ship theo ưu tiên và lượt riêng
- **WHEN** lượt ship 6h–6h15 có Lâm (ưu tiên 2, lượt riêng 1) và Thành (ưu tiên 1, lượt riêng 1), lượt 7h chỉ có Thành (lượt riêng 2)
- **THEN** lượt 6h–6h15 hiện nhóm Thành · lượt 1 trước nhóm Lâm · lượt 1, lượt 7h hiện nhóm Thành · lượt 2
- **AND** các dòng của Thành ở lượt 7h có nhãn "Thành (2.1)", "Thành (2.2)", …

### Requirement: In A4 và bill giao hàng
Màn hình Soạn hàng SHALL có nút "In A4" in trang hiện tại, nút "In bill" mở PDF bill giao hàng của cả ngày và nút "In bill mới/đã sửa" mở PDF chỉ gồm đơn mới hoặc đã sửa từ lần in trước (capability `delivery-bill`). Nút "In nhãn túi" không còn. Hai nút in bill MUST bị vô hiệu khi ngày không có đơn không huỷ.

#### Scenario: In bill cho 12 đơn
- **WHEN** ngày có 12 đơn không huỷ và người dùng bấm "In bill"
- **THEN** trình duyệt mở PDF 2 trang A4 gồm 12 bill và 8 bill trống

#### Scenario: Ngày không có đơn
- **WHEN** ngày đang xem không có đơn không huỷ
- **THEN** nút "In bill" và "In bill mới/đã sửa" bị vô hiệu
