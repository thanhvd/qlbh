## MODIFIED Requirements

### Requirement: Cập nhật lại giá các đơn đã tạo
Khi thêm giá với `repriceOrders = true`, hệ thống SHALL áp giá mới cho các dòng đơn chưa xoá của món đó có ngày giao từ ngày áp dụng đến trước ngày áp dụng kế tiếp cùng loại (nếu có), trong cùng transaction với việc tạo giá. Tập dòng bị đổi MUST là mọi dòng mà giá hiệu lực theo mức của khách tại ngày đơn là mức giá vừa thêm: với giá Sỉ chỉ xét đơn của khách mức Sỉ; với giá Lẻ xét đơn của khách không phải Sỉ, và đơn của khách Sỉ có ngày giao trước mức giá Sỉ đầu tiên của món (khi đó khách Sỉ dùng giá Lẻ). Mỗi dòng bị đổi MUST được tính lại thành tiền/lãi, và tổng tiền/lãi của đơn MUST được tính lại (cộng điều chỉnh ±) kèm tăng `version`. `GET /products/:id/reprice-impact?tier=&from=` SHALL trả số dòng sẽ bị đổi. Màn hình món SHALL chỉ hỏi xác nhận khi ngày áp dụng trước hôm nay và có ít nhất một dòng bị ảnh hưởng, bằng hộp thoại "Cập nhật lại N dòng đơn từ ngày dd/mm/yyyy theo giá mới?" có hai nút "Giữ giá cũ" và "Cập nhật N dòng"; lựa chọn mặc định MUST là "Giữ giá cũ" (nút được focus sẵn; Enter, Esc hoặc bấm ra ngoài đều là không cập nhật). Không cập nhật thì giá mới vẫn được lưu và đơn cũ giữ giá đã chốt.

#### Scenario: Áp giá mới về quá khứ
- **WHEN** admin thêm giá Lẻ 15.000đ áp dụng từ 10/11, món có giá kế tiếp từ 20/11, và chọn cập nhật lại đơn
- **THEN** các dòng đơn của món đó ngày 10/11–19/11 của khách dùng giá Lẻ tại ngày đơn được đổi sang đơn giá 15.000đ và tổng đơn được tính lại

#### Scenario: Khách Sỉ chưa có giá Sỉ tại ngày đơn
- **WHEN** món có giá Sỉ từ 15/11, khách Sỉ có đơn ngày 12/11 và 16/11, admin thêm giá Lẻ 15.000đ từ 10/11 và chọn cập nhật lại đơn
- **THEN** dòng ngày 12/11 của khách Sỉ (đang dùng giá Lẻ) được đổi sang 15.000đ và được đếm trong `reprice-impact`, dòng ngày 16/11 giữ giá Sỉ

#### Scenario: Không cập nhật đơn cũ
- **WHEN** admin thêm giá áp dụng về quá khứ và chọn giữ giá cũ
- **THEN** các đơn đã tạo giữ nguyên đơn giá và lãi đã chốt

#### Scenario: Nhấn Enter ở hộp thoại
- **WHEN** admin thêm giá Lẻ áp dụng từ 10/11 ảnh hưởng 12 dòng đơn, hộp thoại "Cập nhật lại 12 dòng đơn từ ngày 10/11/2026 theo giá mới?" hiện ra và admin nhấn Enter
- **THEN** giá mới được lưu với `repriceOrders = false` và 12 dòng đơn giữ giá đã chốt

#### Scenario: Đóng hộp thoại
- **WHEN** hộp thoại hỏi cập nhật lại đơn đang mở và admin bấm ra ngoài hoặc nhấn Esc
- **THEN** giá mới được lưu và không dòng đơn nào bị đổi
