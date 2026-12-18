## MODIFIED Requirements

### Requirement: Tỉ lệ giữ nguyên kết quả tự động
Hệ thống SHALL lưu cho mỗi điểm giao người ship do thuật toán chọn (`autoShipperId`) và nhãn do thuật toán gán (`autoLabel`, dạng "Tên (lượt.đơn)"): đơn được xếp tự động lấy người và nhãn vừa được tính; đơn sửa tay, và mọi đơn đã có trong phương án trước khi lưu qua kéo-thả, MUST giữ `autoShipperId` và `autoLabel` của lần trước. Hệ thống MUST trả về `matchRate` = số điểm giao có người ship hiện tại trùng `autoShipperId` / số điểm giao có `autoShipperId` (rỗng nếu không có), và màn hình hiện "giữ nguyên kết quả tự động X%".

#### Scenario: Chuyển tay một trong bốn đơn
- **WHEN** phương án có 4 đơn xếp tự động và admin chuyển 1 đơn sang người khác
- **THEN** màn hình hiện "giữ nguyên kết quả tự động 75%"

#### Scenario: Nhãn tự động được giữ sau kéo-thả
- **WHEN** thuật toán xếp đơn A là "Thành (1.2)" và admin kéo đơn A lên đầu tuyến của Thành
- **THEN** đơn A có nhãn "Thành (1.1)" và `autoLabel` vẫn là "Thành (1.2)"

## ADDED Requirements

### Requirement: Lịch sử phiên bản phương án
Mỗi lần phương án được lưu (xếp tự động hoặc sửa tay, tức mỗi lần tăng phiên bản) và mỗi lần "Chốt & gửi", hệ thống SHALL lưu một bản chụp gồm ngày, phiên bản, loại (`auto` = "Xếp lại", `manual` = kéo-thả/chuyển, `final` = "Chốt & gửi"), thời điểm, người thao tác và danh sách điểm giao (đơn, người ship, nhãn, `autoShipperId`, `autoLabel`, cờ sửa tay). Bản chụp MUST không bị sửa hay xoá khi phương án thay đổi sau đó. Admin SHALL xem qua `GET /dispatch/:date/history`, mới nhất trước; vai trò khác MUST nhận 403.

#### Scenario: Xếp, sửa tay rồi chốt
- **WHEN** admin "Xếp lại" (phiên bản 1), kéo một đơn sang người khác (phiên bản 2) rồi "Chốt & gửi"
- **THEN** `GET /dispatch/:date/history` trả 3 bản chụp theo thứ tự `final` (phiên bản 2), `manual` (phiên bản 2), `auto` (phiên bản 1)

#### Scenario: Xếp lại không xoá lịch sử
- **WHEN** phương án đã chốt ở phiên bản 2 và admin "Xếp lại" thành phiên bản 3
- **THEN** bản chụp `final` của phiên bản 2 vẫn còn nguyên các điểm giao lúc chốt

#### Scenario: Người nhập đơn xem lịch sử
- **WHEN** người dùng vai trò `entry` gọi `GET /dispatch/2026-11-20/history`
- **THEN** hệ thống trả 403

### Requirement: Thống kê tỉ lệ trùng kết quả tự động
Admin SHALL gọi `GET /dispatch/match-stats?from=&to=` để nhận, cho mỗi ngày trong khoảng có bản chụp `final`, dựa trên bản chụp `final` mới nhất của ngày: số điểm giao có `autoShipperId`, số điểm giao trùng người ship (`shipperId` = `autoShipperId`) và số điểm giao trùng nhãn (`label` = `autoLabel`), kèm tổng của cả khoảng. Ngày chưa từng chốt MUST không có trong kết quả. Vai trò khác MUST nhận 403.

#### Scenario: Đổi thứ tự hai đơn rồi chốt
- **WHEN** ngày 20/11 có 4 điểm giao xếp tự động, admin đổi chỗ hai đơn "Thành (1.1)" và "Thành (1.2)" (không đổi người ship) rồi "Chốt & gửi"
- **THEN** kết quả ngày 20/11 có 4 điểm giao, 4 trùng người ship và 2 trùng nhãn

#### Scenario: Ngày chưa chốt
- **WHEN** ngày 21/11 đã xếp nhưng chưa "Chốt & gửi"
- **THEN** kết quả không có dòng ngày 21/11

### Requirement: Khớp công thức XẾP SHIP trên dữ liệu thật
Với đơn, tòa, người ship và tham số của bất kỳ ngày nào đã có dữ liệu (từ 21/10/2026), thuật toán xếp ship SHALL cho cùng người ship, nhãn "Tên (lượt.đơn)", số phút và phút lũy kế của từng điểm giao như kết quả công thức sheet XẾP SHIP cho ngày đó. Bộ kiểm thử tự động MUST chạy so sánh này cho mọi ngày có dữ liệu mẫu xuất từ sheet; ngày 20/11 vẫn là ca kiểm thử chuẩn.

#### Scenario: Ngày 20/11
- **WHEN** chạy thuật toán với 23 điểm giao ngày 20/11
- **THEN** nhãn, phút, lũy kế trùng kết quả công thức ở mọi điểm giao

#### Scenario: Ngày bất kỳ có dữ liệu
- **WHEN** chạy thuật toán với dữ liệu ngày D xuất từ sheet (D từ 21/10/2026 tới ngày chuyển hẳn)
- **THEN** mọi điểm giao của ngày D có nhãn, phút, lũy kế trùng kết quả công thức XẾP SHIP của ngày D
