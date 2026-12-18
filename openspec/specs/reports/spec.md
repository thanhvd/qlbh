# reports Specification

## Purpose
Báo cáo doanh thu, lãi, số đơn theo kỳ (theo ngày, món, khách, tòa, ca, người ship), so với kỳ trước, công nợ theo khách, và xuất Excel. Báo cáo được tính trong bộ nhớ trên các đơn của kỳ, không dùng SQL riêng. API ở `apps/api/src/reports/`, giao diện ở `apps/web/src/pages/Reports.tsx`.

## Requirements

### Requirement: Quyền và kỳ báo cáo
Chỉ admin SHALL được gọi `GET /reports`, `GET /reports/export/orders.xlsx`, `GET /reports/export/report.xlsx` và `GET /reports/export/data.xlsx`. Kỳ báo cáo là khoảng ngày `from`–`to` (gồm cả hai đầu); thiếu tham số thì hệ thống MUST mặc định từ ngày 1 của tháng hiện tại tới hôm nay theo giờ Việt Nam. Màn hình có chọn ngày "Từ"/"Đến" và các mốc nhanh "Tháng này", "Tháng trước", "7 ngày", "Hôm nay".

#### Scenario: Không truyền kỳ
- **WHEN** admin gọi `GET /reports` không có `from`, `to` vào ngày 18/12/2026
- **THEN** báo cáo tính cho kỳ 01/12/2026 – 18/12/2026

#### Scenario: Người không phải admin
- **WHEN** người dùng vai trò `entry` gọi `GET /reports`
- **THEN** hệ thống từ chối với lỗi 403

### Requirement: Chỉ số tổng của kỳ
Hệ thống SHALL tính chỉ số trên các đơn trong kỳ chưa xoá và không ở trạng thái `cancelled`: doanh thu (tổng tiền đơn), lãi, % lãi (làm tròn 1 chữ số thập phân, 0 nếu không có doanh thu), số đơn, giá trị đơn trung bình (làm tròn), số ngày có đơn, tiền chưa thu trong kỳ (tổng tiền các đơn chưa thu) và tiền đã thu chia theo hình thức tiền mặt / chuyển khoản / không rõ. Doanh thu và lãi MUST đã gồm phần điều chỉnh ± của đơn (vì dùng tổng tiền và lãi đã lưu của đơn).

#### Scenario: Đơn huỷ không vào doanh thu
- **WHEN** kỳ có đơn 100.000đ đã giao và đơn 50.000đ đã huỷ
- **THEN** doanh thu kỳ là 100.000đ và số đơn là 1

### Requirement: So sánh với kỳ trước
Hệ thống SHALL tính cùng bộ chỉ số cho kỳ trước liền kề có cùng số ngày (kết thúc ngay trước `from`). Màn hình MUST hiện mỗi chỉ số doanh thu, lãi, % lãi, số đơn, giá trị đơn trung bình, số ngày bán, tiền chưa thu thành một thẻ riêng, và mỗi thẻ đó MUST hiện so sánh với kỳ trước. % lãi so bằng điểm phần trăm: "▲/▼ X điểm % so với kỳ trước" (X một chữ số thập phân); các thẻ còn lại so bằng phần trăm thay đổi: "▲/▼ X% so với kỳ trước" (X làm tròn số nguyên). Không hiện so sánh khi chỉ số kỳ trước bằng 0.

#### Scenario: Kỳ 7 ngày
- **WHEN** admin xem kỳ 11/12 – 17/12
- **THEN** kỳ trước dùng để so sánh là 04/12 – 10/12

#### Scenario: So sánh số ngày bán và tiền chưa thu
- **WHEN** kỳ này có 20 ngày bán, chưa thu 500.000đ và kỳ trước có 16 ngày bán, chưa thu 400.000đ
- **THEN** thẻ "Số ngày bán" hiện "▲ 25% so với kỳ trước" và thẻ tiền chưa thu hiện "▲ 25% so với kỳ trước"

#### Scenario: So sánh % lãi bằng điểm phần trăm
- **WHEN** % lãi kỳ này là 42,9% và kỳ trước là 40,0%
- **THEN** thẻ "% lãi" hiện "▲ 2,9 điểm % so với kỳ trước"

#### Scenario: Kỳ trước không có đơn
- **WHEN** kỳ trước không có đơn nào
- **THEN** không thẻ nào hiện dòng so sánh

### Requirement: Báo cáo theo chiều
Hệ thống SHALL trả về các bảng theo ngày, theo món, theo khách, theo tòa và theo ca; mỗi dòng có số đơn, doanh thu, lãi, % lãi (1 chữ số thập phân, rỗng nếu doanh thu bằng 0) và tỉ trọng doanh thu trong kỳ (%). Thứ tự MUST là: theo ngày tăng dần; theo món giảm dần theo lãi (số đơn = số đơn khác nhau có món, kèm tổng số lượng); theo khách giảm dần theo doanh thu, kèm ngày đặt gần nhất và nợ hiện tại của khách; theo tòa giảm dần theo doanh thu (đơn không có tòa là "—"); theo ca tăng dần với "Chưa xếp ca" cuối cùng. Màn hình hiện biểu đồ cột doanh thu và đường lãi theo ngày.

#### Scenario: Doanh thu theo món tính theo dòng món
- **WHEN** một đơn có 2 dòng món A và B
- **THEN** doanh thu của A và B trong bảng theo món là thành tiền của từng dòng
- **AND** mỗi món được tính 1 đơn

#### Scenario: Ca chưa xếp đứng cuối
- **WHEN** kỳ có đơn ca 6h, 7h và đơn chưa có ca
- **THEN** bảng theo ca có thứ tự 6h, 7h, "Chưa xếp ca"

### Requirement: Báo cáo theo người ship
Hệ thống SHALL tổng hợp theo người ship trực tiếp từ các đơn trong kỳ còn hiệu lực (chưa xoá, không huỷ) và điểm giao hiện tại của từng đơn trong phương án xếp ship, không dùng phần tóm tắt lưu lúc xếp (tóm tắt sẽ cũ nếu đơn đổi sau lần xếp cuối): số đơn, số lượt (số lượt khác nhau của người đó trong các phương án có đơn), tổng phút giao các điểm (chưa gồm thời gian quay về); doanh thu là tổng tiền các đơn đó; tiền mặt thu hộ MUST chỉ gồm đơn đã thu bằng tiền mặt khi giao (`paidVia = delivery`). Đơn chưa có trong phương án hoặc chưa có người ship không được tính.

#### Scenario: Thu tiền mặt khi giao
- **WHEN** Thành giao đơn 80.000đ thu tiền mặt khi giao và đơn 60.000đ khách chuyển khoản
- **THEN** cột "Tiền mặt thu hộ" của Thành là 80.000đ

#### Scenario: Đơn huỷ sau khi đã xếp
- **WHEN** ngày đã xếp ship và Thành có 3 đơn, sau đó một đơn bị huỷ mà chưa "Xếp lại"
- **THEN** báo cáo theo người ship tính Thành 2 đơn và chỉ cộng phút, doanh thu của 2 đơn còn lại

### Requirement: Công nợ theo khách
Hệ thống SHALL liệt kê công nợ hiện tại theo khách trên toàn bộ đơn còn nợ (không giới hạn theo kỳ). Đơn còn nợ là đơn chưa xoá, không huỷ, chưa thu và đã giao hoặc ngày giao đã qua. Mỗi khách MUST có số đơn nợ, tổng tiền chưa thu, ngày nợ sớm nhất, số lần nhắc lớn nhất và tiền nợ chia theo tuổi nợ 0–3 ngày, 4–7 ngày, > 7 ngày (tính từ ngày giao tới hôm nay); danh sách sắp giảm dần theo tiền nợ. Màn hình hiện tổng chưa thu và tổng tiền của khách đã được nhắc.

#### Scenario: Tuổi nợ
- **WHEN** hôm nay là 18/12 và khách có đơn 50.000đ ngày 16/12 và đơn 30.000đ ngày 05/12 chưa thu
- **THEN** khách đó nợ 80.000đ, nợ từ 05/12, nhóm 0–3 ngày 50.000đ và nhóm > 7 ngày 30.000đ

### Requirement: Xuất Excel sổ đơn
Hệ thống SHALL xuất file `so-don_<from>_<to>.xlsx` có một sheet "SỔ ĐƠN" theo đúng thứ tự cột của SỔ ĐƠN trên Google Sheet (Ngày, Ca, Khách hàng, Tòa, Phòng, Món, SL, ĐVT, Đơn giá, Lãi/ĐVT, ± Điều chỉnh, Thành tiền, Lãi, Giờ giao / Ghi chú, Đã giao, Đã thu tiền, Thu nợ) cộng thêm cột "Người ship" và "Huỷ". Mỗi dòng món là một dòng Excel; điều chỉnh ± của đơn MUST chỉ cộng vào dòng đầu tiên; đơn không có món nhưng có điều chỉnh vẫn có một dòng. Đơn huỷ vẫn được xuất (cột Huỷ), đơn đã xoá thì không. Cột "Thu nợ" là "✔ Thu nợ" khi đơn được thu qua thu nợ, "Còn nợ" khi đơn đang nợ, còn lại để trống. Dòng tiêu đề in đậm và cố định.

#### Scenario: Điều chỉnh chỉ ở dòng đầu
- **WHEN** đơn có 2 món (50.000đ và 30.000đ) và điều chỉnh +10.000đ
- **THEN** file có 2 dòng cho đơn đó với Thành tiền 60.000đ và 30.000đ

### Requirement: Xuất Excel báo cáo
Hệ thống SHALL xuất file `bao-cao_<from>_<to>.xlsx` gồm các sheet "Theo ngày", "Theo món", "Theo khách" (thêm ngày đặt gần nhất, nợ), "Theo tòa", "Theo ca", "Theo người ship" (thêm số lượt, tổng phút, tiền mặt) với cột Mục, Số đơn, SL, Doanh thu, Lãi, % lãi, Tỉ trọng %, và sheet "Công nợ" (Khách, Số đơn nợ, Tiền chưa thu, Nợ từ ngày, Nhắc, 0–3 ngày, 4–7 ngày, > 7 ngày). Số liệu MUST trùng với `GET /reports` cùng kỳ.

#### Scenario: Tải báo cáo Excel
- **WHEN** admin bấm "Báo cáo Excel" khi đang xem kỳ 01/12 – 18/12
- **THEN** trình duyệt tải `bao-cao_2026-12-01_2026-12-18.xlsx` với số liệu như trên màn hình

### Requirement: Xuất Excel danh mục
Chỉ admin SHALL tải được `GET /reports/export/data.xlsx`, trả file `du-lieu_<YYYY-MM-DD>.xlsx` (ngày hôm nay giờ Việt Nam) gồm 3 sheet "Khách hàng", "Món", "Bảng giá", gồm cả khách đã lưu trữ và món ngừng bán; khách, món và mức giá đã xoá mềm (`deletedAt`) MUST bị bỏ. Dòng tiêu đề MUST in đậm và cố định. Màn Báo cáo SHALL có nút "Danh mục Excel" để tải file này.

#### Scenario: Tải danh mục
- **WHEN** admin bấm "Danh mục Excel" ngày 18/12/2026
- **THEN** trình duyệt tải `du-lieu_2026-12-18.xlsx` có 3 sheet "Khách hàng", "Món", "Bảng giá"

#### Scenario: Người không phải admin
- **WHEN** người dùng vai trò `entry` gọi `GET /reports/export/data.xlsx`
- **THEN** hệ thống trả 403

### Requirement: Cột của file danh mục
File danh mục SHALL ghi tiền là số nguyên đồng, ngày dạng dd/mm/yyyy, ca dạng "6h30", và có các cột:
- "Khách hàng": Tên, Tên gọi khác (ngăn bởi ", "), SĐT, Loại (Cư dân/Công ty/Shop/Ngoài), Tòa, Phòng, Địa chỉ khác ("<tòa> <phòng>" ngăn bởi ", "), Mức giá (Lẻ/Sỉ), Ca hay dùng (tính như danh sách khách), Tự lấy, Ghi chú, Lưu trữ.
- "Món": Tên món, Nhóm, ĐVT, Cho SL lẻ, Đơn vị phụ, Hệ số đơn vị phụ, Ngừng bán, Ghi chú.
- "Bảng giá": các cột của sheet BẢNG GIÁ (Tên món, Nhóm, ĐVT, Giá bán (đ), Lãi / ĐVT (đ), Giá vốn (đ), % Lãi, Áp dụng từ ngày, Ngừng bán, Ghi chú) thêm cột "Mức giá" (Lẻ/Sỉ); mỗi mức giá một dòng; Giá vốn = Giá bán − Lãi; % Lãi = Lãi / Giá bán làm tròn 2 chữ số thập phân, hiển thị dạng phần trăm.

#### Scenario: Món có lịch sử giá
- **WHEN** món "Cánh gà nướng" có giá Lẻ 25.000đ từ 01/10/2026 và 22.500đ (lãi 11.000đ) từ 19/11/2026
- **THEN** sheet "Bảng giá" có 2 dòng "Cánh gà nướng", trong đó một dòng có Giá bán 22500, Lãi / ĐVT 11000, Giá vốn 11500, Áp dụng từ ngày "19/11/2026", Mức giá "Lẻ"

#### Scenario: Khách có tên gọi khác
- **WHEN** khách "Chị Mi" có tên gọi khác "C Mi" và "Mi 2404", ca hay dùng 390
- **THEN** dòng của "Chị Mi" trong sheet "Khách hàng" có Tên gọi khác "C Mi, Mi 2404" và Ca hay dùng "6h30"
