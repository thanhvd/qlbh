## MODIFIED Requirements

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

## ADDED Requirements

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
