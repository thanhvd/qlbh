# Spec Delta

## MODIFIED Requirements

### Requirement: Sự kiện changed
Hệ thống SHALL phát sự kiện `changed` tới mọi client đang kết nối với payload `{ topic, date }`, trong đó `topic` thuộc `orders`, `debts`, `dispatch`, `catalog`, `config`, `inventory` và `date` là ngày bị ảnh hưởng (YYYY-MM-DD) hoặc `null`. Payload MUST NOT chứa dữ liệu nghiệp vụ.

#### Scenario: Payload không có ngày
- **WHEN** một thay đổi không gắn với ngày cụ thể được phát
- **THEN** payload có `date` là `null`

### Requirement: Nguồn phát theo chủ đề
Sau khi ghi thành công, hệ thống SHALL phát:
- `orders` + `debts` (kèm ngày đơn) khi tạo, sửa, đổi trạng thái/thu tiền, xoá đơn; khi sửa đơn đổi ngày MUST phát cho cả ngày cũ và ngày mới;
- `debts` + `orders` (không ngày) khi tăng/giảm số lần nhắc nợ hoặc tạo tin đòi tiền;
- `orders` (kèm ngày) khi tick soạn hàng, chốt sổ hoặc mở lại ngày;
- `dispatch` + `orders` (kèm ngày) khi xếp ship hoặc kéo-thả; `dispatch` (kèm ngày) khi bỏ ghim hoặc "Chốt & gửi";
- `catalog` khi tạo/sửa món, thêm/xoá giá, ghép món, tạo/sửa/xoá nguyên liệu, thêm/xoá giá nguyên liệu, lưu/bỏ công thức; thêm `orders` khi thêm giá có áp lại cho đơn cũ hoặc ghép món; thêm `inventory` khi ghép món;
- `inventory` (không ngày) khi ghi, sửa, xoá phiếu kho;
- `config` khi lưu/xoá tòa, lưu ca, lưu người ship, lưu tham số xếp ship, tạo/sửa người dùng, tạo/sửa khách; `config` kèm ngày khi đặt lịch nghỉ người ship; `config` + `orders` khi ghép khách;
- `orders`, `catalog`, `debts` (và `config` nếu có tạo tòa mới) khi nhập dữ liệu Google Sheet.

#### Scenario: Sửa đơn sang ngày khác
- **WHEN** người dùng sửa đơn ngày 2026-11-20 sang ngày 2026-11-21
- **THEN** server phát `orders` và `debts` cho cả 2026-11-20 và 2026-11-21

#### Scenario: Chốt & gửi tuyến
- **WHEN** admin chốt xếp ship ngày 2026-11-20
- **THEN** server phát `changed` với `topic` `dispatch` và `date` "2026-11-20"

#### Scenario: Lưu người dùng
- **WHEN** admin lưu người dùng qua `POST /api/config/users`
- **THEN** server phát `changed` với `topic` `config` và `date` `null`

#### Scenario: Lưu công thức
- **WHEN** admin lưu công thức món "Chân gà sả tắc"
- **THEN** server phát `changed` với `topic` `catalog` và `date` `null`

#### Scenario: Ghi phiếu nấu
- **WHEN** người dùng ghi phiếu nấu 30 hộp "Chân gà sả tắc"
- **THEN** server phát `changed` với `topic` `inventory` và `date` `null`

### Requirement: Web làm mới dữ liệu khi nhận sự kiện
Khi nhận `changed`, web SHALL làm mất hiệu lực (invalidate) các truy vấn TanStack Query theo chủ đề: `orders` → orders, summary, prep, debts, reports, dispatch, mine, order, stock; `debts` → debts, orders, summary, reports, mine; `dispatch` → dispatch, mine, orders; `catalog` → products, product, ingredients, ingredient, recipe, prep, stock; `inventory` → stock, prep; `config` → config, customers, dispatch, users. Chủ đề không biết MUST bị bỏ qua. Khi kết nối (hoặc kết nối lại) thành công, web SHALL làm mất hiệu lực mọi truy vấn.

#### Scenario: Máy khác tạo đơn
- **WHEN** máy A tạo đơn và máy B đang mở Sổ đơn
- **THEN** máy B tải lại danh sách đơn và tổng ngày

#### Scenario: Mất mạng rồi có lại
- **WHEN** socket kết nối lại sau khi mất mạng
- **THEN** web tải lại toàn bộ dữ liệu đang hiển thị

#### Scenario: Máy khác thêm người dùng
- **WHEN** admin ở máy A thêm người dùng và máy B đang mở màn Cài đặt
- **THEN** máy B tải lại danh sách người dùng

#### Scenario: Máy khác đổi giá nguyên liệu
- **WHEN** admin ở máy A thêm giá mới cho "Chân gà" và máy B đang mở phần Đi chợ ở màn Soạn hàng
- **THEN** máy B tải lại danh sách đi chợ với tiền theo giá mới

#### Scenario: Máy khác ghi phiếu nấu
- **WHEN** máy A ghi phiếu nấu 30 hộp "Chân gà sả tắc" và máy B đang mở màn Soạn hàng
- **THEN** máy B tải lại Soạn hàng với cột Tồn mới
