# Spec Delta

## ADDED Requirements

### Requirement: Tồn và cần nấu thêm theo món
Với mỗi món trong `GET /prep/:date`, hệ thống SHALL trả `stock` = tồn dùng được cho ngày D và `toMake` = max(0, tổng cần soạn − `stock`). Tồn dùng được = số còn của các lô có HSD trống hoặc ≥ D, tính từ mọi phiếu kho và lượng ra trước ngày D cộng phiếu nhập, nấu của ngày D, trừ phần thiếu. Món chưa theo dõi kho có `stock = null` và `toMake` = tổng cần soạn.

#### Scenario: Chân gà còn tồn
- **WHEN** ngày 20/12 cần soạn 25 hộp "Chân gà sả tắc" và cuối ngày 19/12 có 8 hộp trong các lô HSD ≥ 20/12
- **THEN** dòng "Chân gà sả tắc" có `stock = 8`, `toMake = 17`

#### Scenario: Ngô hôm qua còn hạn
- **WHEN** ngày 20/12 cần 40 bắp ngô, lô ngô hôm 19/12 HSD 20/12 còn 6 bắp và lô ngô hôm 18/12 HSD 19/12 còn 3 bắp
- **THEN** dòng ngô có `stock = 6`, `toMake = 34`

#### Scenario: Đã nấu đủ trong ngày
- **WHEN** ngày 20/12 cần 40 phần "Bánh đúc" và đã có phiếu nấu 45 phần ngày 20/12
- **THEN** dòng bánh đúc có `stock = 45`, `toMake = 0`

#### Scenario: Món chưa theo dõi kho
- **WHEN** món "Khoai lang" chưa từng có phiếu kho và ngày 20/12 cần 30 củ
- **THEN** dòng khoai có `stock = null`, `toMake = 30`

### Requirement: Cột Tồn và Cần nấu thêm trên màn Soạn hàng
Bảng món ở màn Soạn hàng SHALL có thêm cột "Tồn" và "Cần nấu thêm" sau cột tổng. Món chưa theo dõi kho hiện "—" ở cột Tồn. Tồn âm hiện màu đỏ. "Cần nấu thêm" bằng 0 hiện mờ.

#### Scenario: Món đủ hàng
- **WHEN** món "Ngô nếp" cần 40 và tồn 45
- **THEN** cột Cần nấu thêm hiện 0 màu mờ
