## ADDED Requirements

### Requirement: Chọn địa chỉ của khách trên form đơn
Khi chọn khách trên form đơn, form SHALL tự điền tòa, phòng theo địa chỉ mặc định của khách. Nếu khách có địa chỉ phụ, form SHALL hiện mọi địa chỉ của khách (mặc định đứng đầu) dạng nút "tòa/phòng"; bấm một nút SHALL điền tòa, phòng của địa chỉ đó và đánh dấu nút đang chọn. Tòa, phòng vẫn sửa tay được và đơn chỉ lưu một tòa/phòng. Khi mở sửa đơn đã lưu, form MUST giữ tòa/phòng đã lưu trên đơn.

#### Scenario: Khách có hai địa chỉ
- **WHEN** người nhập chọn "C Mi" (mặc định H2/707, địa chỉ phụ H31/1203) trên form đơn mới
- **THEN** tòa H2, phòng 707 được điền và form hiện hai nút "H2/707" (đang chọn) và "H31/1203"

#### Scenario: Chọn địa chỉ phụ
- **WHEN** người nhập bấm nút "H31/1203" rồi lưu đơn
- **THEN** đơn được lưu với tòa H31, phòng 1203 và địa chỉ của khách không đổi

#### Scenario: Khách chỉ có địa chỉ mặc định
- **WHEN** người nhập chọn khách không có địa chỉ phụ
- **THEN** form điền địa chỉ mặc định và không hiện nút chọn địa chỉ

#### Scenario: Sửa đơn đã lưu
- **WHEN** người nhập mở sửa đơn của "C Mi" đã lưu với H31/1203
- **THEN** form hiện tòa H31, phòng 1203 và nút "H31/1203" đang chọn
