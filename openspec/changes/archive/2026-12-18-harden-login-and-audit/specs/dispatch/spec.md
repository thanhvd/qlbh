## MODIFIED Requirements

### Requirement: Một phương án mỗi ngày, phiên bản và chốt gửi
Hệ thống SHALL lưu đúng một phương án xếp ship cho mỗi ngày; mỗi lần lưu lại (xếp lại hoặc kéo-thả) MUST tăng số phiên bản thêm 1 và thay toàn bộ các điểm giao. "Xếp lại" (`POST /dispatch/:date/run`) MUST đưa phương án về trạng thái nháp (`draft`) và MUST ghi nhật ký `dispatch` `run` (kèm phiên bản và bộ tham số đã dùng) trong cùng transaction với việc lưu phương án; "Chốt & gửi" (`POST /dispatch/:date/finalize`) MUST đặt trạng thái `final`. Các thao tác xếp, chuyển, bỏ ghim, chốt chỉ admin được gọi; xem phương án (`GET /dispatch/:date`) cho admin và nhân viên nhập đơn. Mỗi lần thay đổi MUST phát sự kiện realtime để các màn hình đang mở cập nhật.

#### Scenario: Xếp lại sau khi đã chốt
- **WHEN** phương án đang `final` ở phiên bản 2 và admin bấm "Xếp lại"
- **THEN** phương án thành phiên bản 3, trạng thái nháp
- **AND** người ship không còn thấy tuyến cho tới khi admin bấm "Chốt & gửi" lại

#### Scenario: Nhân viên nhập đơn xem phương án
- **WHEN** người dùng vai trò `entry` mở màn hình Xếp ship
- **THEN** họ thấy các lượt và tuyến nhưng không có nút "Xếp lại", "Chốt & gửi" và không kéo-thả được

#### Scenario: Xếp lại được ghi nhật ký
- **WHEN** admin bấm "Xếp lại" ngày 2026-11-20 với số người ship cùng lúc là 3
- **THEN** có bản ghi nhật ký `dispatch`/`2026-11-20`/`run` với `after` chứa phiên bản mới và `settings.maxConcurrent` = 3
