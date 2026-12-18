# Lỗi đã biết (nghi vấn)

29 điểm phát hiện khi đọc code để viết spec trong `openspec/specs/` (12/2026). Đây là nghi vấn từ việc đọc code, chưa chạy thử để xác nhận. Spec ghi đúng hành vi hiện tại, kể cả các hành vi này; khi sửa lỗi, cập nhật spec tương ứng. Ngày 18/12/2026 đã soát lại theo [doc yêu cầu](https://claude.ai/artifact/PCoGbEfXjqVPR3ysxPbiCr): 10 issue được cập nhật mục "Theo doc yêu cầu", 3 issue đóng (#2, #15, #27). Tính năng còn thiếu so với doc nằm ở issue #31–#40 và `openspec/changes/`.

## Nghiêm trọng nhất

| # | Lỗi | File | Issue |
|---|---|---|---|
| 1 | ~~**Nhập lại từ Google Sheet ghi đè các sửa đổi trong app**. Nhập lại upsert toàn bộ dữ liệu đơn: trạng thái giao/thu, ghi chú, điều chỉnh đã sửa trong app bị thay bằng giá trị trên sheet; dòng món và lần nhắc nợ bị xoá rồi tạo lại. Đơn đã xoá trong app (`deletedAt`) không được đặt lại nên vẫn bị ẩn dù được cập nhật.~~ _Đã sửa: nhập lại chỉ ghi đè đơn chưa sửa trong app kể từ lần nhập trước (`importedVersion` = `version`); đơn đã sửa hoặc đã xoá trong app giữ nguyên bản app và được liệt kê cho admin ở bước đọc thử và kết quả nhập; chỉ thay lần nhắc kênh `sheet` (test `apps/api/src/import/import.spec.ts`)_ | `apps/api/src/import/import.controller.ts` | [#1](https://github.com/thanhvd/qlbh/issues/1) |
| 2 | ~~**Nhập THU NỢ không xét ca: một dòng nợ đánh dấu mọi đơn cùng ngày của khách là đã thu**. Ghép dòng THU NỢ với đơn bỏ qua ca. Một dòng nợ đánh dấu đã thu cho mọi đơn của khách trong ngày đó và chép lần nhắc nợ sang từng đơn, nên số `reminders` bị nhân lên.~~ _Đã đóng: §10 khoá THU NỢ = ngày|khách|tòa|phòng (không có ca), code làm đúng_ | `apps/api/src/import/parse.ts`<br>`apps/api/src/import/import.controller.ts` | [#2](https://github.com/thanhvd/qlbh/issues/2) |
| 3 | **POST /debts/pay không chạy trong transaction**. Gọi `setStatus` lần lượt cho từng đơn mà không bọc transaction. Một đơn lỗi thì lô thu nợ bị thu dở dang. | `apps/api/src/orders/orders.controller.ts`<br>`apps/api/src/orders/orders.service.ts` | [#3](https://github.com/thanhvd/qlbh/issues/3) |
| 4 | **POST /debts/message tính cả đơn đã thu**. Chỉ loại đơn đã huỷ, nên đơn đã thu vẫn bị +1 lần nhắc và vẫn cộng vào tổng tiền trong tin nhắn. `/debts/remind` cũng không kiểm tra đơn còn nợ hay không. | `apps/api/src/orders/orders.controller.ts`<br>`apps/api/src/orders/orders.service.ts` | [#4](https://github.com/thanhvd/qlbh/issues/4) |
| 5 | ~~**Admin không mở khoá được tài khoản bị khoá; đặt PIN mới không đăng xuất phiên cũ**. `POST /config/users` đặt PIN mới nhưng không reset `failedLogins`/`lockedUntil` và không xoá các phiên đang có của người dùng đó. Admin không có cách nào mở khoá tài khoản.~~ _Đã sửa: admin đặt PIN mới (Cài đặt → Người dùng) thì đặt lại `failedLogins`/`lockedUntil` và xoá mọi phiên của người đó (test `apps/api/src/config/harden.spec.ts`)_ | `apps/api/src/config/config.controller.ts`<br>`apps/api/src/auth/auth.controller.ts` | [#5](https://github.com/thanhvd/qlbh/issues/5) |

## Nhập dữ liệu (Google Sheet)

| # | Lỗi | File | Issue |
|---|---|---|---|
| 6 | ~~**Dòng SỔ ĐƠN có SL không hợp lệ và không có điều chỉnh vẫn tạo đơn 0đ**. Trong `parseLedger`, dòng có món nhưng số lượng không hợp lệ và không có điều chỉnh vẫn tạo đơn. Nếu đó là dòng duy nhất của khoá đơn thì app nhập vào một đơn rỗng 0đ.~~ _Đã sửa: dòng có món mà SL không hợp lệ và không có điều chỉnh bị bỏ qua kèm cảnh báo, không tạo đơn (test `apps/api/src/import/parse.spec.ts`)_ | `apps/api/src/import/parse.ts` | [#6](https://github.com/thanhvd/qlbh/issues/6) |
| 7 | ~~**Cùng tên món trên nhiều dòng giá: ánh xạ món gốc bị ghi đè**. Một tên trên sheet xuất hiện ở nhiều dòng giá (khác ngày). Nếu admin ghép chúng vào các món gốc khác nhau thì `productOf` bị ghi đè và mọi dòng đơn trỏ vào món cuối cùng.~~ _Đã sửa: dòng đơn lấy món gốc của dòng giá cùng tên có ngày áp dụng gần nhất ≤ ngày đơn (test `apps/api/src/import/import.spec.ts`)_ | `apps/api/src/import/import.controller.ts` | [#7](https://github.com/thanhvd/qlbh/issues/7) |
| 8 | ~~**Tuỳ chọn "Kiểu ngày" không áp dụng cho BẢNG GIÁ**. Ghi đè kiểu ngày chỉ áp dụng cho SỔ ĐƠN và THU NỢ. BẢNG GIÁ luôn tự nhận diện, dù giao diện gợi ý tuỳ chọn áp dụng cho mọi file.~~ _Đã sửa: "Kiểu ngày" áp cho cả BẢNG GIÁ; đọc thử trả kiểu ngày của cả 3 file (test `apps/api/src/import/parse.spec.ts`)_ | `apps/api/src/import/import.controller.ts`<br>`apps/web/src/pages/Import.tsx` | [#8](https://github.com/thanhvd/qlbh/issues/8) |
| 9 | ~~**Bảng đối chiếu doanh thu/lãi có thể báo lệch giả**. Tổng phía app cộng cả đơn nhập tay trong cùng ngày, nên một ngày có thể báo lệch dù dữ liệu nhập đúng. README ghi bảng này "phải lệch 0đ".~~ _Đã sửa: đối chiếu ngày và tổng còn nợ chỉ tính đơn nhập từ sheet (có `importKey`), bỏ đơn nhập tay (test `apps/api/src/import/import.spec.ts`)_ | `apps/api/src/import/import.controller.ts` | [#9](https://github.com/thanhvd/qlbh/issues/9) |
| 10 | ~~**Số liệu kết quả nhập gây hiểu nhầm (prices, customers)**. `prices` đếm mọi lần upsert, kể cả cập nhật, nhưng giao diện hiện là "giá" cạnh "món mới". Số `customers` khi đọc thử được đếm trước khi áp dụng gộp khách.~~ _Đã sửa: kết quả nhập tách `prices` (giá mới) và `pricesUpdated` (giá đổi), giá không đổi không đếm; số khách ở đọc thử tính sau khi áp các gợi ý gộp_ | `apps/api/src/import/import.controller.ts` | [#10](https://github.com/thanhvd/qlbh/issues/10) |

## Đơn hàng và giá

| # | Lỗi | File | Issue |
|---|---|---|---|
| 11 | **Sửa đơn sang khách khác bậc giá (Lẻ/Sỉ) vẫn giữ đơn giá cũ**. Trong `update`, map `keep` giữ đơn giá của các món đã có trong đơn khi ngày giao không đổi, kể cả khi đổi sang khách có bậc giá khác. | `apps/api/src/orders/orders.service.ts` | [#11](https://github.com/thanhvd/qlbh/issues/11) |
| 12 | ~~**Cập nhật lại giá Lẻ bỏ sót mọi khách Sỉ nếu món có giá Sỉ**. `affectedItems` bỏ qua toàn bộ khách Sỉ nếu món có bất kỳ giá Sỉ nào, kể cả ngày trước khi giá Sỉ đó bắt đầu. Đã được đánh dấu bằng comment `ponytail:`.~~ _Đã sửa: giá Lẻ gồm cả dòng của khách Sỉ có ngày đơn trước giá Sỉ đầu tiên (test `apps/api/src/catalog/reprice.spec.ts`)_ | `apps/api/src/catalog/catalog.service.ts` | [#12](https://github.com/thanhvd/qlbh/issues/12) |
| 13 | **Tham số :date của /config/closed-days không được kiểm tra định dạng**. `POST`/`DELETE /config/closed-days/:date` không kiểm tra `:date` theo định dạng YYYY-MM-DD. | `apps/api/src/config/config.controller.ts` | [#13](https://github.com/thanhvd/qlbh/issues/13) |

## Đăng nhập và phân quyền

| # | Lỗi | File | Issue |
|---|---|---|---|
| 14 | ~~**Thông báo khi tài khoản bị khoá làm lộ SĐT có tồn tại**. Tài khoản bị khoá nhận thông báo "thử lại sau N phút", khác với thông báo sai PIN, nên người ngoài biết được SĐT đó có trong hệ thống.~~ _Đã sửa: tài khoản đang khoá nhận cùng 401 "Sai số điện thoại hoặc PIN" như SĐT không có/PIN sai; thêm giới hạn 20 lần sai/15 phút theo IP (test `apps/api/src/config/harden.spec.ts`, `apps/api/src/auth/ip-limit.spec.ts`)_ | `apps/api/src/auth/auth.controller.ts` | [#14](https://github.com/thanhvd/qlbh/issues/14) |
| 15 | ~~**Người ship gọi được GET /products, /config, /config/closed-days**. Các endpoint này không có `@Roles`, nên người ship đọc được danh mục và cấu hình (lãi vẫn bị ẩn). README chỉ nhắc `GET /config`.~~ _Đã đóng: §2 chỉ cấm ship xem đơn người khác và lãi; lãi đã bị ẩn_ | `apps/api/src/catalog/catalog.controller.ts`<br>`apps/api/src/config/config.controller.ts` | [#15](https://github.com/thanhvd/qlbh/issues/15) |
| 16 | ~~**Socket chỉ xác thực lúc bắt tay: kết nối vẫn nhận sự kiện sau khi phiên hết hạn hoặc người dùng bị vô hiệu hoá**. Kết nối vẫn mở sau khi phiên hết hạn hoặc người dùng bị vô hiệu hoá. Mọi sự kiện gửi tới mọi client, kể cả người ship (payload không chứa dữ liệu).~~ _Đã sửa: gateway kiểm tra lại phiên của mọi socket mỗi 60 giây và ngắt kết nối có phiên hết hạn/bị xoá hoặc người dùng bị tắt (test `apps/api/src/common/events.gateway.spec.ts`)_ | `apps/api/src/common/events.gateway.ts` | [#16](https://github.com/thanhvd/qlbh/issues/16) |

## Xếp ship

| # | Lỗi | File | Issue |
|---|---|---|---|
| 17 | **POST /dispatch/:date/finalize trả 500 khi ngày chưa có phương án**. Gọi Prisma `update` mà không kiểm tra phương án có tồn tại, nên có khả năng trả 500 thay vì 400. Web ẩn nút này trong trường hợp đó. | `apps/api/src/dispatch/dispatch.controller.ts` | [#17](https://github.com/thanhvd/qlbh/issues/17) |
| 18 | **POST /dispatch/:date/run không có overrides dùng lại tham số cũ**. Khi gọi không kèm `overrides` (chỉ qua API, web luôn gửi), hệ thống dùng lại toàn bộ tham số của phương án trước và bỏ qua thay đổi cấu hình chung sau đó. | `apps/api/src/dispatch/dispatch.controller.ts` | [#18](https://github.com/thanhvd/qlbh/issues/18) |
| 19 | **/mine: người ship thấy thông báo nháp dành cho admin**. Khi phương án còn nháp, `/mine` vẫn trả `status: 'draft'` cho người ship. MyRoute hiện cả "Tuyến đang là nháp (chỉ admin thấy)" và "Chưa có tuyến…". | `apps/api/src/dispatch/dispatch.controller.ts`<br>`apps/web/src/pages/MyRoute.tsx` | [#19](https://github.com/thanhvd/qlbh/issues/19) |
| 20 | **Đơn ghim không kiểm tra khung giờ hoặc ngày nghỉ của người ship**. Đơn ghim (📌) vẫn ở với người ship đã bị đánh dấu nghỉ. Nhãn khi đó thành `#id` và người ship đó bị xếp cuối. | `apps/api/src/dispatch/dispatch.controller.ts`<br>`packages/shared/src/dispatch.ts` | [#20](https://github.com/thanhvd/qlbh/issues/20) |
| 21 | **"Giao muộn hơn ↓" không bị vô hiệu ở vị trí cuối**. Bấm ở vị trí cuối thì server giữ nguyên thứ tự nhưng số phiên bản phương án vẫn tăng 1. | `apps/web/src/pages/Dispatch.tsx` | [#21](https://github.com/thanhvd/qlbh/issues/21) |

## Cấu hình, khách hàng, audit

| # | Lỗi | File | Issue |
|---|---|---|---|
| 22 | ~~**DELETE /config/locations/:code không ghi audit và không chuẩn hoá code**. Xoá tòa không ghi audit và dùng `code` thô, trong khi PUT có chuẩn hoá.~~ _Đã sửa: xoá tòa chuẩn hoá mã như PUT và ghi nhật ký `location`/`delete` (test `apps/api/src/config/harden.spec.ts`)_ | `apps/api/src/config/config.controller.ts` | [#22](https://github.com/thanhvd/qlbh/issues/22) |
| 23 | ~~**"Xếp lại" không được ghi audit**. `POST /dispatch/:date/run` không ghi audit; chỉ move, unpin và finalize được ghi.~~ _Đã sửa: "Xếp lại" ghi nhật ký `dispatch`/`run` trong transaction lưu phương án (test `apps/api/src/config/harden.spec.ts`)_ | `apps/api/src/dispatch/dispatch.controller.ts` | [#23](https://github.com/thanhvd/qlbh/issues/23) |
| 24 | ~~**POST /config/users không phát sự kiện realtime**. Mọi thao tác ghi cấu hình khác đều phát sự kiện `config`, riêng tạo/sửa người dùng thì không.~~ _Đã sửa: tạo/sửa người dùng phát `config`; web làm mới danh sách người dùng khi nhận `config` (test `apps/api/src/config/harden.spec.ts`)_ | `apps/api/src/config/config.controller.ts` | [#24](https://github.com/thanhvd/qlbh/issues/24) |
| 25 | ~~**POST /customers không trim tên khách**. Tạo khách từ màn Khách hàng không trim `name`, trong khi tạo khách mới từ form đơn thì có.~~ _Đã sửa: POST/PATCH trim `name`, tên toàn khoảng trắng bị từ chối (test `apps/api/src/customers/customers.spec.ts`)_ | `apps/api/src/customers/customers.controller.ts` | [#25](https://github.com/thanhvd/qlbh/issues/25) |
| 26 | ~~**Gộp khách bỏ mất tòa, phòng, ghi chú của khách bị gộp**. Gộp khách chỉ giữ tòa, phòng, ghi chú của khách được giữ lại; chỉ SĐT được lấy từ khách bị gộp nếu khách giữ lại chưa có.~~ _Đã sửa: địa chỉ mặc định và địa chỉ phụ của khách bị gộp thành địa chỉ phụ của khách giữ lại (bỏ trùng; khách giữ lại chưa có địa chỉ thì lấy làm địa chỉ mặc định), ghi chú khác thì nối thêm (test `apps/api/src/customers/customers.spec.ts`)_ | `apps/api/src/customers/customers.controller.ts` | [#26](https://github.com/thanhvd/qlbh/issues/26) |
| 27 | ~~**Web chưa có màn hình xem nhật ký audit**. Nhật ký chỉ xem được qua `GET /api/config/audit`, không có màn hình trên web.~~ _Đã đóng: §2/§4/§11 chỉ yêu cầu ghi lịch sử, không có màn xem audit_ | `apps/web/src/pages/Settings.tsx` | [#27](https://github.com/thanhvd/qlbh/issues/27) |

## Chuẩn bị và báo cáo

| # | Lỗi | File | Issue |
|---|---|---|---|
| 28 | **Màn Chuẩn bị: bill in xếp theo lượt chung thay vì theo người ship; trong lượt sắp người ship theo id**. Trong một lượt, người ship được sắp theo `shipperId` (màn Xếp ship sắp theo ưu tiên). "Lượt N" dùng số lượt của cả ngày, không phải lượt của riêng người ship. | `apps/api/src/prep/prep.controller.ts`<br>`apps/web/src/pages/Prep.tsx` | [#28](https://github.com/thanhvd/qlbh/issues/28) |
| 29 | **Báo cáo: "Đặt gần nhất" tính cả đơn huỷ; số liệu theo người ship có thể cũ**. "Đặt gần nhất" tính cả đơn đã huỷ. Số đơn và số phút theo người ship lấy từ tóm tắt phương án lưu lúc xếp ship, nên bị cũ nếu đơn thay đổi sau lần xếp cuối. | `apps/api/src/reports/reports.controller.ts` | [#29](https://github.com/thanhvd/qlbh/issues/29) |
