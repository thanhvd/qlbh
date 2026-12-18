# branding Specification

## Purpose
Định nghĩa nhận diện thương hiệu Phượng Tiểu Nhị trên webapp: logo hiện ở đâu, icon khi cài app, bảng màu, và quy tắc giữ màu nghiệp vụ (nợ, đã thu, lỗi) tách biệt khỏi màu thương hiệu.

## Requirements

### Requirement: Bảng màu thương hiệu
Webapp SHALL dùng bảng màu lấy từ logo của shop: màu chính đỏ đậm `#9F0503`, màu phụ cam `#F78708`, nền trang kem `#FBF4E8`. Chữ trên mọi nền màu thương hiệu MUST đạt tương phản tối thiểu 4.5:1.

#### Scenario: Nút chính
- **WHEN** người dùng xem một nút hành động chính (ví dụ "Đăng nhập", nút thêm đơn)
- **THEN** nút có nền đỏ đậm `#9F0503` và chữ trắng

#### Scenario: Thành phần màu phụ
- **WHEN** một thành phần dùng màu phụ cam được hiển thị
- **THEN** chữ trên nền cam có màu tối, không phải chữ trắng

#### Scenario: Nền trang
- **WHEN** người dùng mở bất kỳ màn hình nào sau khi đăng nhập
- **THEN** nền trang là màu kem `#FBF4E8`

### Requirement: Thanh tiêu đề mang nhận diện thương hiệu
Thanh tiêu đề (AppBar) SHALL có nền sáng (kem hoặc trắng), logo thu nhỏ của shop và chữ tiêu đề màu đỏ đậm. Thanh tiêu đề MUST NOT dùng nền đặc màu đỏ.

#### Scenario: Xem thanh tiêu đề trên điện thoại
- **WHEN** người dùng đã đăng nhập mở app trên điện thoại
- **THEN** thanh tiêu đề có nền sáng, có logo và tên màn hình hiện tại bằng chữ đỏ đậm

### Requirement: Logo đầy đủ ở màn đăng nhập và menu
Màn đăng nhập và đầu menu điều hướng (Drawer) SHALL hiển thị logo đầy đủ của shop (linh vật gà kèm chữ "Phượng Tiểu Nhị"). Ảnh logo MUST có văn bản thay thế "Phượng Tiểu Nhị".

#### Scenario: Mở màn đăng nhập
- **WHEN** người dùng chưa đăng nhập mở app
- **THEN** logo đầy đủ hiện phía trên ô nhập số điện thoại

#### Scenario: Mở menu
- **WHEN** người dùng mở menu điều hướng
- **THEN** logo đầy đủ hiện ở đầu menu

### Requirement: Icon app dùng linh vật
Favicon và icon cài app (PWA) SHALL chỉ dùng phần linh vật gà trong vòng tròn, không có chữ. Manifest SHALL khai báo icon PNG cỡ 192×192 và 512×512. Màu thanh trạng thái (`theme-color`) và màu nền khi khởi động app SHALL lấy từ bảng màu thương hiệu.

#### Scenario: Cài app lên màn hình chính
- **WHEN** người dùng thêm app vào màn hình chính điện thoại
- **THEN** icon là linh vật gà của shop, không phải ô chữ "PTN"

#### Scenario: Tab trình duyệt
- **WHEN** người dùng mở app trên trình duyệt máy tính
- **THEN** favicon trên tab là linh vật gà

### Requirement: Màu nghiệp vụ tách biệt màu thương hiệu
Màu báo trạng thái nghiệp vụ SHALL giữ nguyên ý nghĩa và không bị thay bằng màu thương hiệu: xanh lá cho "đã thu", hồng/đỏ nhạt cho mức nhắc nợ, màu lỗi cho thông báo lỗi. Màu thương hiệu MUST NOT được dùng làm nền dòng đơn hoặc dòng nợ.

#### Scenario: Dòng đơn nhắc nợ nhiều lần
- **WHEN** một đơn đã nhắc nợ từ 3 lần trở lên hiện trong danh sách
- **THEN** nền dòng vẫn là màu đỏ nhạt nhắc nợ như trước, không phải đỏ đậm thương hiệu

#### Scenario: Nút thu tiền
- **WHEN** người dùng xem nút thu tiền trên màn hình Công nợ
- **THEN** nút vẫn màu xanh lá

### Requirement: Biểu đồ báo cáo theo màu thương hiệu
Biểu đồ doanh thu/lãi trên trang Báo cáo SHALL dùng màu từ bảng màu thương hiệu, và chú thích biểu đồ MUST gọi đúng tên màu đang dùng.

#### Scenario: Xem biểu đồ theo ngày
- **WHEN** người dùng mở trang Báo cáo có dữ liệu
- **THEN** cột doanh thu và đường lãi dùng màu thương hiệu, và chú thích khớp với màu hiển thị
