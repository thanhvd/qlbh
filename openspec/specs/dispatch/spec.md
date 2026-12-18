# dispatch Specification

## Purpose
Tự động xếp người ship cho các đơn giao trong một ngày theo đúng công thức sheet XẾP SHIP (ô A16): chia lượt theo ca, gán người ship theo ca của từng đơn và trần phút mỗi lượt, sắp thứ tự giao và tính phút lũy kế. Admin xem, sửa tay (ghim), chốt và gửi tuyến; người ship xem tuyến của mình. Thuật toán nằm ở `packages/shared/src/dispatch.ts`, lưu trữ và API ở `apps/api/src/dispatch/`.

## Requirements

### Requirement: Đơn được đưa vào xếp ship
Hệ thống SHALL chỉ xếp ship các đơn của ngày đó chưa bị xoá (`deletedAt` rỗng), không ở trạng thái giao `cancelled` và không phải đơn "Tự lấy" (`pickup = false`). Khi xem phương án, hệ thống MUST trả về danh sách `unplanned` gồm các đơn đủ điều kiện nhưng chưa có trong phương án đã lưu.

#### Scenario: Khách tự lấy không vào tuyến
- **WHEN** ngày có một đơn `pickup = true` và một đơn giao bình thường
- **THEN** chỉ đơn giao bình thường được xếp người ship
- **AND** đơn tự lấy không xuất hiện trong `stops` lẫn `unplanned`

#### Scenario: Đơn mới thêm sau khi đã xếp
- **WHEN** admin thêm một đơn giao cho ngày đã có phương án
- **THEN** `GET /dispatch/:date` trả về id đơn đó trong `unplanned`
- **AND** màn hình Xếp ship hiện thông báo "N đơn mới/đã sửa chưa có trong tuyến — bấm Xếp lại"

### Requirement: Người ship tham gia và điều kiện nhận đơn theo ca
Hệ thống SHALL chỉ dùng người ship đang `active`, bỏ những người được đánh dấu nghỉ (`off`) trong ngày, và sắp họ theo `priority` tăng dần (số nhỏ ưu tiên trước). Nếu ngày đó có khung giờ riêng (`acceptBefore` hoặc `acceptFrom` của ngày khác rỗng) thì khung giờ riêng MUST thay khung giờ mặc định của người ship. Một người ship nhận một ca khi: không có giới hạn giờ nào (cả hai rỗng) → nhận mọi ca kể cả đơn chưa có ca; ngược lại chỉ nhận đơn có ca thỏa `ca < acceptBefore` hoặc `ca ≥ acceptFrom`, và MUST NOT nhận đơn chưa có ca.

#### Scenario: Khung giờ của người ship
- **WHEN** Lâm có `acceptBefore = 6h30`, `acceptFrom = 19h30` và Phượng có `acceptFrom = 6h30`
- **THEN** Lâm nhận ca 6h15 và 19h30 nhưng không nhận ca 6h30
- **AND** Phượng không nhận ca 6h15 nhưng nhận ca 7h

#### Scenario: Đơn chưa có ca
- **WHEN** đơn không có ca và chỉ Thành không giới hạn giờ
- **THEN** chỉ Thành là người có thể nhận đơn đó

#### Scenario: Cho nghỉ trong ngày
- **WHEN** admin bấm chip tên người ship trên màn hình Xếp ship để cho nghỉ hôm nay rồi bấm "Xếp lại"
- **THEN** người đó không được gán đơn nào ở lần xếp mới

### Requirement: Chia lượt theo ca
Hệ thống SHALL lấy các ca khác nhau có trong đơn, sắp tăng dần, và gộp ca vào lượt hiện tại nếu ca đó cách ca mở lượt không quá `mergeWindow` phút (mặc định 15); ngược lại mở lượt mới. Các đơn chưa có ca MUST thành một lượt riêng đặt cuối cùng (ca mở lượt rỗng). Với mỗi lượt, hệ thống MUST ghi `available` là người ship nhận được ca mở lượt và `active` là tối đa `maxConcurrent` người đầu tiên trong số đó (chỉ để hiển thị; khi gán thì xét theo ca của từng đơn).

#### Scenario: Gộp ca trong 15 phút
- **WHEN** ngày có đơn ca 6h, 6h15, 7h và một đơn chưa có ca
- **THEN** các lượt là `[6h, 6h15]`, `[7h]`, `[chưa xếp ca]`

#### Scenario: Người có mặt theo lượt
- **WHEN** người ship là Thành (ưu tiên 1, không giới hạn), Lâm (ưu tiên 2, trước 6h30) và Phượng (ưu tiên 3, từ 6h30) với `maxConcurrent = 2`
- **THEN** lượt 6h có `active = [Thành, Lâm]` và lượt 7h có `active = [Thành, Phượng]`

### Requirement: Số phút mỗi điểm giao
Hệ thống SHALL lấy số phút và cờ Xa/Gần của tòa từ bảng tòa. Tòa chưa khai báo (kể cả đơn không có tòa) MUST được tính `defaultMinutes` phút (mặc định 20) và coi là Xa. Điểm giao cùng tòa với điểm ngay trước nó trong cùng tuyến MUST được tính `max(phút tòa − sameBuildingDiscount, minMinutes)` (mặc định bớt 5, tối thiểu 2).

#### Scenario: Tòa chưa khai báo
- **WHEN** một đơn ca 6h giao tới tòa `SA01` không có trong bảng tòa
- **THEN** điểm giao đó được tính 20 phút và được xếp như tòa Xa

#### Scenario: Cùng tòa liên tiếp
- **WHEN** Thành giao hai đơn liên tiếp ở tòa H1 (20 phút)
- **THEN** đơn thứ nhất tính 20 phút, đơn thứ hai tính 15 phút, lũy kế 35

#### Scenario: Không bớt dưới mức tối thiểu
- **WHEN** hai đơn liên tiếp cùng tòa H32 (5 phút)
- **THEN** đơn thứ hai tính 2 phút

### Requirement: Thứ tự xét gán đơn
Hệ thống SHALL đưa các đơn vào thuật toán theo thứ tự tạo (id tăng dần, tương ứng thứ tự trong SỔ ĐƠN). Trong mỗi lượt, hệ thống SHALL xét gán các đơn chưa ghim theo thứ tự: tòa Xa trước tòa Gần; rồi chi phí nhóm tòa giảm dần (chi phí nhóm = phút tòa + (số đơn cùng tòa trong lượt − 1) × phút đã bớt); rồi mã tòa; rồi ca (đơn chưa có ca sau cùng); rồi số phòng. Như công thức XẾP SHIP, số phòng MUST là số nguyên đầu tiên trong chuỗi phòng ("28A06" → 28, "1204A" → 1204, phòng không có chữ số hoặc trống → 0), và các đơn bằng nhau ở mọi tiêu chí MUST giữ thứ tự tạo.

#### Scenario: Tòa xa được xét trước
- **WHEN** lượt có đơn ở H32 (Gần) và H1 (Xa)
- **THEN** đơn ở H1 được gán người ship trước đơn ở H32

#### Scenario: Nhóm tòa nhiều phút hơn được xét trước
- **WHEN** lượt có hai tòa Xa: H1 (20 phút, 2 đơn → chi phí nhóm 35) và H2 (10 phút, 1 đơn → chi phí nhóm 10)
- **THEN** hai đơn H1 được xét trước đơn H2

#### Scenario: Phòng cùng số đầu giữ thứ tự tạo (ngày 18/11)
- **WHEN** Phượng nhận hai đơn ca 6h30 ở H32: đơn tạo trước phòng "11B21", đơn tạo sau phòng "11A07"
- **THEN** "11B21" là `Phượng (1.1)` và "11A07" là `Phượng (1.2)` (cả hai có số phòng 11)

### Requirement: Chọn người ship cho từng đơn
Với mỗi đơn, hệ thống SHALL xác định người có mặt là người ship nhận được ca của chính đơn đó, và người đang hoạt động là tối đa `maxConcurrent` người đầu tiên theo ưu tiên. Một người "vừa" một lượng phút khi `tải hiện tại + phút + returnHome ≤ maxPerTrip` (mặc định quay về 5, trần 50). Hệ thống MUST chọn theo thứ tự: (1) người đang hoạt động đã có tòa này trong lượt và vừa số phút đã bớt; (2) nếu không có, trong số người đang hoạt động vừa số phút đầy đủ: tòa Xa → người ưu tiên cao nhất; tòa Gần → người có tải nhỏ nhất (bằng nhau thì người ưu tiên cao hơn). Phút cộng vào tải là phút đã bớt nếu người đó đã có tòa này, ngược lại là phút đầy đủ.

#### Scenario: Tòa xa cho người ưu tiên đầu, tòa gần cho người ít tải (ngày 20/11)
- **WHEN** lượt 6h–6h15 có Hoài Trần (H2, 6h), Ngọc CanDy (H1, 6h), Nguyễn Ninh (H1, 6h15), Hana Hannie (H32, 6h), Thảo Phương (H32, 6h15), Quang Hợp (H31, 6h15) và người hoạt động là Thành, Lâm
- **THEN** ba đơn tòa Xa thuộc Thành với lũy kế 45 phút
- **AND** ba đơn tòa Gần thuộc Lâm

#### Scenario: Gom cùng tòa cho cùng người
- **WHEN** hai đơn cùng lượt ở tòa H1 và người đã nhận đơn H1 đầu tiên vẫn còn vừa trần với phút đã bớt
- **THEN** đơn H1 thứ hai được gán cho cùng người đó

### Requirement: Quá trần và người dự phòng
Khi không người đang hoạt động nào vừa trần, hệ thống SHALL gắn cờ `overCap` cho đơn và gán cho người có `tải + phút` nhỏ nhất trong số mọi người có mặt nhận được ca của đơn (bằng nhau thì người ưu tiên cao hơn). Nếu không ai nhận được ca của đơn, hệ thống MUST gán cho người ship có ưu tiên cao nhất (số ưu tiên nhỏ nhất) trong số người ship của ngày, vẫn gắn cờ `overCap`. Màn hình Xếp ship MUST hiện biểu tượng ⚠ cho đơn `overCap`.

#### Scenario: Vượt trần chuyển sang người khác
- **WHEN** lượt 6h có 5 đơn ở H1 (20 phút, Xa), người hoạt động là Thành và Lâm, trần 50
- **THEN** đơn 1–2 cho Thành, đơn 3–4 cho Lâm
- **AND** đơn 5 cho Thành với cờ `overCap`

#### Scenario: Không ai nhận được đơn chưa có ca
- **WHEN** Thành nghỉ và chỉ còn Lâm (ưu tiên 2) và Phượng (ưu tiên 3), cả hai đều có giới hạn giờ, và có một đơn chưa có ca
- **THEN** đơn đó được gán cho Lâm với cờ `overCap`

### Requirement: Thứ tự giao, đánh số và phút lũy kế
Trong mỗi lượt, với từng người ship (sắp theo ưu tiên), hệ thống SHALL sắp các đơn theo: số phút của tòa tăng dần → mã tòa → ca (chưa có ca sau cùng) → số phòng (số nguyên đầu tiên trong chuỗi, như ở thứ tự xét gán; bằng nhau giữ thứ tự tạo); sau đó chèn các đơn được ghim vị trí vào đúng vị trí `pinnedSeq` (vượt quá cuối danh sách thì đặt cuối). Hệ thống MUST đánh số lượt riêng của người ship (1, 2, …) và thứ tự trong lượt, tạo nhãn dạng `Tên (lượt.thứ tự)` (ví dụ `Thành (1.2)`), tính phút và lũy kế, giờ dự kiến tới = ca mở lượt + lũy kế (rỗng với lượt chưa có ca), và đánh dấu điểm cuối lượt `returnAfter`.

#### Scenario: Tòa ít phút giao trước (ngày 20/11)
- **WHEN** Lâm nhận Hana Hannie (H32, 6h, 1711A), Thảo Phương (H32, 6h15, 2417) và Quang Hợp (H31, 6h15, 3312)
- **THEN** nhãn lần lượt là `Lâm (1.1)`, `Lâm (1.2)`, `Lâm (1.3)` với phút 5, 2, 10 và lũy kế 5, 7, 17

#### Scenario: Giờ dự kiến tới
- **WHEN** đơn thứ hai của Thành trong lượt mở lúc 6h có lũy kế 35 phút
- **THEN** giờ dự kiến tới là 6h35 và đơn đó là điểm cuối lượt nếu là đơn cuối của Thành

#### Scenario: Lượt chưa xếp ca
- **WHEN** Thành giao các đơn chưa có ca
- **THEN** các đơn đó có giờ dự kiến tới rỗng và thuộc lượt cuối cùng của Thành

#### Scenario: Phòng không có số (ngày 10/12)
- **WHEN** Thành nhận hai đơn ca 9h ở H2: đơn tạo trước phòng "2304", đơn tạo sau phòng "KidsViet"
- **THEN** "KidsViet" (số phòng 0) là `Thành (5.1)` và "2304" là `Thành (5.2)`

### Requirement: Tóm tắt và cảnh báo theo người ship
Hệ thống SHALL tính cho mỗi người ship có đơn: số lượt, số đơn, tổng phút (mỗi lượt cộng thêm `returnHome`), lượt dài nhất (đã gồm quay về). Hệ thống MUST thêm cảnh báo "Lượt i dài X phút, vượt trần" khi một lượt (gồm quay về) vượt `maxPerTrip`, và cảnh báo "Lượt i dự kiến về trễ N phút so với lượt i+1" khi ca mở lượt + tổng phút lượt đó vượt ca mở lượt kế tiếp của cùng người.

#### Scenario: Tóm tắt ngày 20/11
- **WHEN** xếp ship 23 điểm giao ngày 20/11
- **THEN** Thành có 5 lượt, 15 đơn, lượt dài nhất 77 phút và có cảnh báo lượt 5 vượt trần
- **AND** Lâm có 1 lượt, 3 đơn, tổng 22 phút

### Requirement: Tham số xếp ship và ghi đè theo ngày
Hệ thống SHALL dùng tham số mặc định `mergeWindow = 15`, `sameBuildingDiscount = 5`, `minMinutes = 2`, `returnHome = 5`, `defaultMinutes = 20`, `maxPerTrip = 50`, `maxConcurrent = 2`, bị ghi đè bởi cấu hình chung do admin lưu (`PUT /config/dispatch`). Phương án MUST lưu riêng phần ghi đè của ngày (`overrides`, chỉ các tham số admin nhập cho ngày đó) bên cạnh bộ tham số đã dùng. Mỗi lần xếp (kể cả kéo-thả), tham số MUST là cấu hình chung hiện tại cộng ghi đè của ngày: `overrides` gửi kèm "Xếp lại" thay ghi đè đã lưu (`{}` = bỏ hết ghi đè); không gửi `overrides` thì dùng ghi đè đã lưu ở phương án trước của ngày. Hộp thoại "Xếp lại" trên web cho sửa "Số người ship cùng lúc" và "Trần 1 lượt (phút, gồm quay về)", điền sẵn giá trị của phương án hiện có, và chỉ gửi làm ghi đè các giá trị khác cấu hình chung.

#### Scenario: Ngày đông đơn dùng 3 người
- **WHEN** admin bấm "Xếp lại", nhập số người ship cùng lúc là 3 và bấm "Xếp"
- **THEN** phương án của ngày đó được xếp với `maxConcurrent = 3` và lưu ghi đè này
- **AND** cấu hình chung các ngày khác không đổi

#### Scenario: Kéo-thả giữ tham số ngày
- **WHEN** ngày đã xếp với `maxConcurrent = 3` và admin chuyển một đơn sang người khác
- **THEN** lần xếp lại sau kéo-thả vẫn dùng `maxConcurrent = 3`

#### Scenario: Đổi cấu hình chung sau khi đã xếp
- **WHEN** ngày đã xếp với ghi đè `maxConcurrent = 3`, admin đổi cấu hình chung `maxPerTrip` thành 60, rồi gọi `POST /dispatch/:date/run` không kèm `overrides`
- **THEN** phương án mới dùng `maxConcurrent = 3` và `maxPerTrip = 60`

### Requirement: Một phương án mỗi ngày, phiên bản và chốt gửi
Hệ thống SHALL lưu đúng một phương án xếp ship cho mỗi ngày; mỗi lần lưu lại (xếp lại hoặc kéo-thả) MUST tăng số phiên bản thêm 1 và thay toàn bộ các điểm giao. "Xếp lại" (`POST /dispatch/:date/run`) MUST đưa phương án về trạng thái nháp (`draft`) và MUST ghi nhật ký `dispatch` `run` (kèm phiên bản và bộ tham số đã dùng) trong cùng transaction với việc lưu phương án; "Chốt & gửi" (`POST /dispatch/:date/finalize`) MUST đặt trạng thái `final`. Chuyển, bỏ ghim hoặc chốt khi ngày chưa có phương án MUST trả 400 "Chưa xếp ship ngày này". Các thao tác xếp, chuyển, bỏ ghim, chốt chỉ admin được gọi; xem phương án (`GET /dispatch/:date`) cho admin và nhân viên nhập đơn. Mỗi lần thay đổi MUST phát sự kiện realtime để các màn hình đang mở cập nhật.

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

#### Scenario: Chốt khi chưa xếp
- **WHEN** admin gọi `POST /dispatch/2026-12-25/finalize` khi ngày đó chưa có phương án
- **THEN** hệ thống trả 400 "Chưa xếp ship ngày này"

### Requirement: Sửa tay bằng kéo-thả và ghim đơn
Admin SHALL đổi người ship hoặc vị trí của một đơn bằng kéo-thả hoặc menu ("Chuyển cho …", "Giao sớm hơn ↑", "Giao muộn hơn ↓") qua `POST /dispatch/:date/move`. Hệ thống MUST đánh dấu đơn đó là sửa tay (📌) kèm vị trí ghim nếu có, giữ nguyên người ship hiện tại của mọi đơn khác, xếp lại các tuyến và giữ nguyên trạng thái nháp/đã chốt để người ship thấy ngay. Nếu người ship đích và vị trí đích (vượt cuối tuyến thì tính là cuối) trùng hiện tại, hệ thống MUST không làm gì và không tăng phiên bản; màn hình MUST vô hiệu "Giao sớm hơn ↑" ở vị trí đầu và "Giao muộn hơn ↓" ở vị trí cuối. Chuyển cho người ship nghỉ trong ngày hoặc không nhận ca của đơn MUST bị từ chối với lỗi 400. Khi "Xếp lại", các đơn đã ghim MUST giữ người ship (và vị trí nếu có), được tính vào tải trước khi gán đơn khác và không bị gắn cờ quá trần; riêng đơn ghim cho người ship nay đã nghỉ hoặc không nhận ca của đơn MUST được bỏ ghim và xếp tự động như đơn thường. "Bỏ ghim" (`POST /dispatch/:date/unpin`) MUST bỏ cờ sửa tay và vị trí ghim mà không xếp lại; lần "Xếp lại" sau đơn đó được xếp tự động.

#### Scenario: Ghim giữ người ship khi xếp lại
- **WHEN** đơn H4 ca 7h (thuật toán vốn giao cho Thành) đã được ghim cho Phượng và admin bấm "Xếp lại"
- **THEN** đơn đó vẫn thuộc Phượng và có cờ sửa tay 📌

#### Scenario: Kéo-thả trên tuyến đã chốt
- **WHEN** phương án đang `final` và admin kéo một đơn sang cột người ship khác
- **THEN** đơn được thêm vào cuối tuyến người đó, phiên bản tăng 1 và trạng thái vẫn `final`

#### Scenario: Bỏ ghim
- **WHEN** admin chọn "Bỏ ghim" ở một đơn 📌
- **THEN** đơn đó không còn cờ sửa tay nhưng người ship hiện tại chưa đổi cho tới lần "Xếp lại" kế tiếp

#### Scenario: Người được ghim nghỉ đột xuất
- **WHEN** đơn ca 6h đã được ghim cho Phượng, admin cho Phượng nghỉ hôm nay rồi bấm "Xếp lại"
- **THEN** đơn đó không còn cờ sửa tay và được gán cho người ship khác theo thuật toán

#### Scenario: Giao muộn hơn ở vị trí cuối
- **WHEN** đơn là điểm giao cuối của tuyến và admin gọi `move` cùng người ship với `seq` lớn hơn số đơn của tuyến
- **THEN** phương án giữ nguyên, phiên bản không đổi
- **AND** trên màn hình mục "Giao muộn hơn ↓" của đơn đó bị vô hiệu

### Requirement: Tỉ lệ giữ nguyên kết quả tự động
Hệ thống SHALL lưu cho mỗi điểm giao người ship do thuật toán chọn (`autoShipperId`) và nhãn do thuật toán gán (`autoLabel`, dạng "Tên (lượt.đơn)"): đơn được xếp tự động lấy người và nhãn vừa được tính; đơn sửa tay, và mọi đơn đã có trong phương án trước khi lưu qua kéo-thả, MUST giữ `autoShipperId` và `autoLabel` của lần trước. Hệ thống MUST trả về `matchRate` = số điểm giao có người ship hiện tại trùng `autoShipperId` / số điểm giao có `autoShipperId` (rỗng nếu không có), và màn hình hiện "giữ nguyên kết quả tự động X%".

#### Scenario: Chuyển tay một trong bốn đơn
- **WHEN** phương án có 4 đơn xếp tự động và admin chuyển 1 đơn sang người khác
- **THEN** màn hình hiện "giữ nguyên kết quả tự động 75%"

#### Scenario: Nhãn tự động được giữ sau kéo-thả
- **WHEN** thuật toán xếp đơn A là "Thành (1.2)" và admin kéo đơn A lên đầu tuyến của Thành
- **THEN** đơn A có nhãn "Thành (1.1)" và `autoLabel` vẫn là "Thành (1.2)"

### Requirement: Tuyến của người ship
Hệ thống SHALL cho tài khoản gắn với người ship xem tuyến của mình qua `GET /dispatch/:date/mine`, gồm các điểm giao của người đó kèm thông tin đơn và các lượt. Người không phải admin MUST chỉ thấy điểm giao khi phương án đã `final`; khi phương án còn nháp, API MUST trả trạng thái rỗng (`null`) như chưa có phương án, không cho biết có bản nháp. Admin thấy tuyến của mình cả khi đang nháp, kèm trạng thái `draft`. Tài khoản chưa gắn người ship MUST nhận lỗi 403. Màn hình "Tuyến của tôi" nhóm theo lượt, hiện nhãn, giờ dự kiến, nút gọi/nhắn khách, số đơn còn phải giao và tiền cần thu (tổng đơn chưa thu, không huỷ).

#### Scenario: Tuyến còn nháp
- **WHEN** người ship (không phải admin) mở "Tuyến của tôi" khi phương án ngày đó đang nháp
- **THEN** API trả trạng thái `null` với danh sách điểm giao rỗng
- **AND** màn hình chỉ báo "Chưa có tuyến được gửi cho bạn ngày này", không có thông báo nháp

#### Scenario: Admin xem tuyến nháp của mình
- **WHEN** admin gắn với người ship Thành mở "Tuyến của tôi" khi phương án đang nháp
- **THEN** admin thấy các điểm giao của Thành và thông báo "Tuyến đang là nháp (chỉ admin thấy)"

#### Scenario: Tuyến đã chốt
- **WHEN** admin đã "Chốt & gửi" và người ship Phượng mở "Tuyến của tôi"
- **THEN** Phượng thấy chỉ các đơn của mình, nhóm theo lượt và theo thứ tự giao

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
Với đơn, tòa, người ship và tham số của bất kỳ ngày nào đã có dữ liệu (từ 21/10/2026), thuật toán xếp ship SHALL cho cùng người ship, nhãn "Tên (lượt.đơn)", số phút và phút lũy kế của từng điểm giao như kết quả công thức sheet XẾP SHIP cho ngày đó, khi đơn được đưa vào theo thứ tự xuất hiện trong SỔ ĐƠN. Bộ kiểm thử tự động MUST chạy so sánh này cho mọi ngày có dữ liệu mẫu (`packages/shared/src/fixtures/xep-ship/`, tên khách đã đổi thành mã); ngày chính công thức sheet không ra kết quả (04/12/2026: 1 điểm giao, sheet báo "Chưa có đơn cho ngày này") được bỏ và ghi lý do trong `fixtures/xep-ship/README.md`. Ngày 20/11 với cấu hình 3 người ship vẫn là ca kiểm thử chuẩn.

#### Scenario: Ngày 20/11
- **WHEN** chạy thuật toán với 23 điểm giao ngày 20/11
- **THEN** nhãn, phút, lũy kế trùng kết quả công thức ở mọi điểm giao

#### Scenario: Ngày bất kỳ có dữ liệu
- **WHEN** chạy thuật toán với dữ liệu ngày D xuất từ sheet (D từ 21/10/2026 tới ngày chuyển hẳn)
- **THEN** mọi điểm giao của ngày D có nhãn, phút, lũy kế trùng kết quả công thức XẾP SHIP của ngày D
