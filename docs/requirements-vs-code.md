# So sánh doc yêu cầu với code hiện tại

Đối chiếu ngày 18/12/2026 giữa [doc yêu cầu "Yêu cầu web app quản lý đơn hàng – Đơn Phượng Tiểu Nhị"](https://claude.ai/artifact/PCoGbEfXjqVPR3ysxPbiCr) và code trên `main` (commit `926aa5b`). Mỗi yêu cầu được kiểm tra trực tiếp trong code; cột Spec trỏ tới `openspec/specs/<capability>/spec.md`, số `#N` là issue trong [docs/known-issues.md](known-issues.md).

170/240 yêu cầu (71%) đã làm đúng như doc. Khoảng trống lớn nhất là mã đơn `PTN-YYMMDD-NNNN` và bill giao hàng có QR, cả hai chưa có trong code.

## Tóm tắt theo mục

| § | Mục | Đúng | Khác | Một phần | Chưa làm | Ngoài MVP | Tổng |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Tổng quan | 4 |  | 1 |  |  | 5 |
| 2 | Người dùng và phân quyền | 7 | 2 | 1 |  |  | 10 |
| 3 | Phạm vi | 9 |  |  | 1 | 7 | 17 |
| 4 | Mô hình dữ liệu | 16 | 1 | 1 | 3 |  | 21 |
| 5 | Danh mục món và bảng giá | 11 | 1 |  | 1 |  | 13 |
| 6 | Nhập và quản lý đơn, thu nợ | 26 |  | 2 | 5 |  | 33 |
| 7 | Soạn hàng | 9 | 1 | 1 |  |  | 11 |
| 8 | Xếp ship, in bill, QR | 19 | 5 | 5 | 8 | 1 | 38 |
| 9 | Báo cáo | 16 |  | 1 |  |  | 17 |
| 10 | Chuyển dữ liệu từ Google Sheet | 20 |  | 1 |  |  | 21 |
| 11 | Yêu cầu phi chức năng | 12 | 1 | 5 |  | 1 | 19 |
| 12 | Đề xuất kỹ thuật, triển khai | 10 | 5 | 4 | 3 |  | 22 |
| 13 | Câu hỏi mở | 11 |  |  | 1 | 1 | 13 |
| | **Tổng** | **170** | **16** | **22** | **22** | **10** | **240** |

Trạng thái: **Đúng** = làm như doc · **Khác** = làm nhưng khác doc · **Một phần** = còn thiếu một phần · **Chưa làm** = không có trong code · **Ngoài MVP** = doc xếp vào Giai đoạn 2 hoặc ngoài phạm vi.

## Khoảng trống cần quyết định hoặc làm tiếp

| # | Khoảng trống | Mục doc | Ghi chú |
|---|---|---|---|
| 1 | **Mã đơn `PTN-YYMMDD-NNNN` chưa có.** Bảng `Order` chỉ có `id` tự tăng; không hiển thị, không tìm được theo mã; khi nhập dữ liệu cũ bỏ qua cột R "Mã đơn" của SỔ ĐƠN. | §3, §4, §6, §10 | Bill, nội dung chuyển khoản và đối soát ngân hàng đều cần mã này. |
| 2 | **Bill giao hàng và VietQR theo đơn chưa có.** Chỉ có "In A4" (danh sách) và "In nhãn túi" in từ trình duyệt; chưa có mẫu bill, PDF phía server, tài khoản ngân hàng trong Cấu hình. | §8, §13 (Q8) | **Mâu thuẫn:** doc Q8 ghi "đã chốt đưa vào MVP", README xếp VietQR vào Giai đoạn 2. Cần chốt lại. |
| 3 | **Người ship chưa có nhãn ngắn (T/P/L) và bill chưa sắp theo người ship → lượt.thứ tự.** Nhãn tuyến dùng tên đầy đủ; danh sách giao ở Chuẩn bị sắp theo id người ship (#28). | §4, §8 | Cần cho việc cắt bill giao thẳng từng người. |
| 4 | **Bảo mật mới làm một phần.** Khoá đăng nhập theo tài khoản, chưa theo IP; admin không mở khoá được (#5); thông báo khoá lộ SĐT (#14); người ship gọi được API danh mục và cấu hình (#15); socket gửi sự kiện cho mọi client (#16). | §2, §11 | Đã làm trong #37 (giới hạn theo IP, #5, #14, #16); #15 đóng theo doc |
| 5 | **Audit và xoá mềm mới làm một phần.** "Xếp lại" và xoá tòa không ghi audit (#22, #23); cập nhật lại giá không lưu giá cũ; xoá mức giá, gộp món, gộp khách là xoá cứng. | §11 | Đã làm trong #37 |
| 6 | **Chạy song song với sheet bị ảnh hưởng bởi #1.** Nhập lại ghi đè trạng thái và ghi chú đã sửa trong app. | §10 | Đã sửa (#1): đơn đã sửa/xoá trong app được giữ bản app khi nhập lại và liệt kê cho admin. |

## Kế hoạch đóng khoảng trống

Doc yêu cầu là đích; khi doc và README mâu thuẫn thì theo doc (VietQR và bill thuộc MVP theo Q8).

| Issue | OpenSpec change | Mục doc | Phụ thuộc |
|---|---|---|---|
| [#31](https://github.com/thanhvd/qlbh/issues/31) | `add-order-code` | §3, §4, §6 | — |
| [#32](https://github.com/thanhvd/qlbh/issues/32) | `add-delivery-bill` | §7 ②, §8, §12 | #31 |
| [#33](https://github.com/thanhvd/qlbh/issues/33) | `add-vietqr-payment` | §8, §13 Q8 | #31, #32 |
| [#34](https://github.com/thanhvd/qlbh/issues/34) | `improve-order-and-debt-screens` | §5, §6 | — |
| [#35](https://github.com/thanhvd/qlbh/issues/35) | `add-sub-units` | §5 | — |
| [#36](https://github.com/thanhvd/qlbh/issues/36) | `add-customer-addresses` | §4, §6 | — |
| [#37](https://github.com/thanhvd/qlbh/issues/37) | `harden-login-and-audit` | §2, §11 | — |
| [#38](https://github.com/thanhvd/qlbh/issues/38) | `improve-reports-and-export` | §9, §11 | — |
| [#39](https://github.com/thanhvd/qlbh/issues/39) | `improve-dispatch-tracking` | §8 | dữ liệu sheet các ngày |
| [#40](https://github.com/thanhvd/qlbh/issues/40) | — (việc tay: chạy song song, đo hiệu năng, quét QR) | §1, §10, §11, §12 | #33 |

Không tạo change cho các điểm **Khác** là lựa chọn kỹ thuật trong §12 "Đề xuất" hoặc đã chốt có lý do: đăng nhập Google (doc ghi "hoặc"), client sinh từ OpenAPI, tên sự kiện WebSocket, nén brotli, xoay log theo dung lượng, xếp ship theo ca của từng đơn.

Các điểm **Khác** đã được chốt trong README (không cần sửa): đăng nhập chỉ SĐT + PIN, không Google; dùng chung kiểu dữ liệu qua `packages/shared` thay vì sinh client từ OpenAPI; xét người ship theo ca của từng đơn và thêm mã tòa vào khoá sắp xếp.

## §1. Tổng quan

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 1 | Nhập đơn khách cũ ≤ 20 giây trên điện thoại | Một phần | `orders`, `customers` | Có hỗ trợ (tìm không dấu, đơn gần nhất, ca hay dùng, dán tin Zalo) nhưng chưa đo thời gian; không có test/đo đạc |
| 1 | 100% dòng đơn có giá, lãi đúng bảng giá tại ngày đơn | Đúng | `catalog`, `orders` | `resolvePrice` + snapshot đơn giá trong OrderItem (`packages/shared/src/money.ts`). Ngoại lệ: #11 (đổi khách khác bậc giá), #12 (cập nhật lại giá bỏ sót khách Sỉ) |
| 1 | Xếp ship tự động trùng ≥ 90% cách chủ shop (20/11: 16/16) | Đúng | `dispatch` | Test `dispatch-20-11.test.ts` khớp 23/23 điểm giao; màn Xếp ship hiện tỉ lệ "giữ nguyên kết quả tự động" |
| 1 | Biết ngay danh sách đơn chưa thu theo khách | Đúng | `debts` | Màn Thu nợ, công nợ theo khách, xem nợ theo khách (`orders.controller.ts`, `Debts.tsx`) |
| 1 | Báo cáo doanh thu, lãi theo ngày/tháng/món/khách trong 1 chạm | Đúng | `reports` | `Reports.tsx` + `GET /reports` theo chiều; admin only |

## §2. Người dùng và phân quyền

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 2 | Nhóm nhỏ 2–5 người, khách không tự đăng nhập | Đúng | `auth` | Chỉ có User nội bộ, không có tài khoản khách |
| 2 | Admin làm mọi thứ (giá, món, ship, người dùng, lãi, sửa/xoá đơn mọi ngày) | Đúng | `auth`, `config` | AuthGuard: admin luôn qua `@Roles`; xoá đơn chỉ admin (`orders.service.ts`) |
| 2 | Nhập đơn: tạo/sửa đơn hôm nay + ngày mai, xem soạn hàng, đánh dấu đã thu | Khác | `orders`, `prep`, `debts` | Đúng phần tạo/sửa; khác: entry đổi trạng thái giao/thu mọi ngày (đã chốt trong README) |
| 2 | Nhập đơn không xem giá vốn/lãi, không sửa bảng giá, không sửa đơn đã khoá | Đúng | `auth`, `catalog`, `orders` | `HideProfitInterceptor` xoá khoá profit/cost; giá `@Roles('admin')`; ngày chốt sổ chỉ admin sửa |
| 2 | Người ship: xem tuyến của mình theo ngày, gọi/nhắn khách, đánh dấu Đã giao/Đã thu | Đúng | `dispatch`, `orders` | `/dispatch/:date/mine` (chỉ sau "Chốt & gửi"), nút tel:/sms: ở `MyRoute.tsx`; nút bấm hoặc vuốt thẻ |
| 2 | Người ship không xem đơn người khác, không xem lãi | Một phần | `auth`, `dispatch` | Tuyến lọc theo shipperId, lãi bị ẩn; nhưng ship đọc được GET /products, /config, /config/closed-days (#15), socket nhận mọi sự kiện (#16) |
| 2 | Một người nhiều vai trò | Đúng | `auth` | `User.roles String[]`; seed Thành = admin + shipper |
| 2 | Đăng nhập SĐT + PIN 4–6 số hoặc Google; phiên 30 ngày | Khác | `auth` | Chỉ SĐT + PIN, không Google (đã chốt trong README); cookie httpOnly 30 ngày |
| 2 | Ngày chốt sổ chỉ admin sửa; mọi thay đổi sau chốt ghi lịch sử | Đúng | `config`, `orders`, `audit` | `ClosedDay` + `assertCanEdit`; audit ghi mọi tạo/sửa/trạng thái/xoá đơn (một số ghi ngoài transaction — README) |
| 2 | Danh sách người ship và thứ tự ưu tiên do admin cấu hình | Đúng | `config` | Bảng `Shipper.priority`, sửa ở Cấu hình |

## §3. Phạm vi

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 3 | Danh mục món và bảng giá có lịch sử theo ngày áp dụng | Đúng | `catalog` | `Product`, `Price(effectiveFrom, tier)` |
| 3 | Danh bạ khách (tên, tòa, phòng, SĐT) tìm nhanh | Đúng | `customers` | Tìm không dấu theo tên/alias (`packages/shared/src/text.ts`) |
| 3 | Đơn nhiều món, tự tính thành tiền và lãi, điều chỉnh ± | Đúng | `orders` | `orderTotals` trong shared |
| 3 | Màn Soạn hàng: tổng theo món, theo ca, danh sách giao theo khách | Đúng | `prep` | `Prep.tsx`; thứ tự người ship trong lượt lệch (#28) |
| 3 | Xếp ship tự động đúng quy tắc hiện tại, kéo-thả sửa tay | Đúng | `dispatch` | `packages/shared/src/dispatch.ts`, kéo-thả HTML5 ở `Dispatch.tsx`, ghim 📌 |
| 3 | Màn người ship: tuyến của tôi, đánh dấu đã giao/đã thu | Đúng | `dispatch` | `MyRoute.tsx`; nút 44px hoặc vuốt thẻ |
| 3 | Màn Thu nợ: đơn còn nợ, đếm lần nhắc, tick đã thu thì biến khỏi danh sách | Đúng | `debts` | `Debts.tsx`; lỗi #3 (thu lô không transaction), #4 (nhắc tính cả đơn đã thu) |
| 3 | Báo cáo doanh thu & lãi theo ngày/tháng/món/khách; công nợ theo khách | Đúng | `reports` | Tính trong bộ nhớ (đã chốt trong README); #29 |
| 3 | Nhập dữ liệu từ SỔ ĐƠN, BẢNG GIÁ, THU NỢ | Đúng | `import` | CSV → đọc thử → nhập → đối chiếu; lỗi #1, #2, #6–#10 |
| 3 | Mã đơn tự cấp, in bill A4 theo lịch ship có QR chuyển khoản điền sẵn | Chưa làm | `prep` | Không có mã đơn PTN, không bill/QR; chỉ có "In A4" danh sách và "In nhãn túi" in trình duyệt |
| 3 | GĐ2: khách tự đặt qua link, chủ shop duyệt | Ngoài MVP | — | Không có |
| 3 | GĐ2: thực đơn theo ngày, số suất tối đa, chốt đơn trước giờ X | Ngoài MVP | — | Không có |
| 3 | GĐ2: gửi tin Zalo xác nhận/nhắc nợ kèm VietQR | Ngoài MVP | `debts` | Có nút sao chép "Tin đòi tiền" (đối soát tay), không Zalo OA, không VietQR |
| 3 | GĐ2: đối soát chuyển khoản tự động | Ngoài MVP | — | Không có |
| 3 | GĐ2: quản lý nhập hàng/chi phí thực tế, lãi thật | Ngoài MVP | — | Chỉ lãi/ĐVT định mức (có thể nhập giá vốn để quy ra lãi) |
| 3 | GĐ2: PWA cài được và chạy offline | Ngoài MVP | — | Có manifest (cài được), chưa service worker/offline (đã chốt trong README) |
| 3 | Ngoài phạm vi: thanh toán online, GPS/bản đồ, kho/kế toán/hoá đơn điện tử, nhiều chi nhánh | Ngoài MVP | — | Không có trong code |

## §4. Mô hình dữ liệu

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 4 | Tách đơn và dòng đơn; tiền lưu số nguyên đồng | Đúng | `orders` | `Order` / `OrderItem`, các trường tiền `Int` (schema.prisma) |
| 4 | products: tên, nhóm, ĐVT, loại giá lẻ/sỉ, SL lẻ, đang bán, ghi chú | Khác | `catalog` | Không có loại giá trên món: bậc giá nằm ở `Price.tier` và `Customer.priceTier`; thêm `sortOrder` |
| 4 | prices: món, ngày áp dụng, giá bán, lãi (hoặc giá vốn), người tạo; giá hiệu lực = ngày lớn nhất ≤ ngày đơn | Đúng | `catalog` | `Price` + `resolvePrice`; thêm `tier`, unique (món, tier, ngày) |
| 4 | customers: tên, alias, SĐT, loại, địa chỉ mặc định, ghi chú | Đúng | `customers` | Thêm priceTier, defaultSlot, pickup, archived |
| 4 | Một khách có nhiều địa chỉ | Đúng | `customers`, `orders` | Địa chỉ mặc định + danh sách địa chỉ phụ; form đơn có nút chọn địa chỉ; tìm khách khớp mọi địa chỉ |
| 4 | locations: mã, tên, phút/đơn, Xa/Gần, thứ tự | Đúng | `config` | `Location` |
| 4 | delivery_slots: mã, giờ thật, buổi sáng/tối, đang dùng; hiển thị "6h30" | Đúng | `config` | `DeliverySlot.minutes` là khoá (không có mã riêng); `slotLabel` |
| 4 | orders: mã đơn PTN-YYMMDD-NNNN duy nhất, không đổi | Chưa làm | `orders` | `Order` chỉ có `id` tự tăng, không có mã đơn |
| 4 | orders: ngày, ca nullable, khách, tòa/phòng sao chép, ghi chú, ±, trạng thái giao/thu, hình thức, người tạo | Đúng | `orders` | Thêm adjustmentReason, pickup, version, deletedAt, importKey |
| 4 | order_items: SL thập phân, đơn giá, lãi/ĐVT snapshot, thành tiền, lãi | Đúng | `orders` | `qty Decimal(10,3)` |
| 4 | shippers: user, tên, nhãn viết tắt in bill (T, P, L), ưu tiên, nhận trước/từ giờ, hoạt động | Một phần | `config` | Thiếu nhãn viết tắt; nhãn tuyến dùng tên đầy đủ "Thành (1.2)"; thêm `color` |
| 4 | shipper_availability: nghỉ cả ngày / khung giờ riêng theo ngày | Đúng | `config` | `ShipperAvailability` |
| 4 | dispatch_plans/stops: ngày, phiên bản, nháp/chốt; stop: đơn, ship, lượt, thứ tự, phút, lũy kế, cờ sửa tay | Đúng | `dispatch` | Một phương án mỗi ngày (`date @unique`), thêm pinnedSeq, autoShipperId |
| 4 | settings: 7 tham số xếp ship | Đúng | `config`, `dispatch` | `Setting key=dispatch`, mặc định 15/5/2/5/20/2/50 |
| 4 | settings: tài khoản nhận tiền (BIN, số TK, chủ TK), tên shop in bill | Chưa làm | `config` | Không có trường/khoá setting nào cho ngân hàng hay tên shop |
| 4 | audit_log: thời điểm, user, bảng, id, trước, sau | Đúng | `audit` | `AuditLog` (+ action); không có màn hình xem (#27) |
| 4 | Thành tiền = Σ(SL×giá)+±; lãi = Σ(SL×lãi)+± | Đúng | `orders` | `orderTotals` |
| 4 | Không xoá cứng món/khách đã có đơn, chỉ ẩn | Đúng | `catalog`, `customers` | `active`/`archived`; ghép món/khách thì xoá mềm (`deletedAt`) bản bị ghép sau khi chuyển đơn |
| 4 | Tách trạng thái giao/thanh toán; lưu ngày thu, hình thức, nơi ghi nhận | Đúng | `orders` | `deliveryStatus`, `paid`, `paidAt`, `paymentMethod`, `paidVia` |
| 4 | Nợ trên đơn (số lần nhắc, ngày nhắc gần nhất, ghi chú) + bảng debt_reminders | Đúng | `debts` | `reminderCount`, `lastRemindedAt`, `debtNote`, `DebtReminder` |
| 4 | Trạng thái nợ tính ra: Đã thu / Còn nợ / Chưa giao | Đúng | `debts` | `debtStatus` trong `packages/shared/src/debt.ts` (+ trạng thái cancelled) |

## §5. Danh mục món và bảng giá

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 5 | Bảng món: tên, nhóm, ĐVT, giá hiện tại, lãi/ĐVT, % lãi, đang bán | Đúng | `catalog` | DataGrid ở `apps/web/src/pages/Products.tsx`; cột lãi và % lãi chỉ hiện với admin; có thêm cột Giá sỉ |
| 5 | Lọc theo nhóm, tìm tên không dấu ("ngo nep" → "Ngô nếp") | Đúng | `catalog` | `matches()`/`fold()` trong `packages/shared/src/text.ts`; lọc nhóm ở Products.tsx |
| 5 | Thêm món: tên, nhóm, ĐVT, giá, lãi hoặc giá vốn, ngày áp dụng mặc định hôm nay | Đúng | `catalog` | NewProductDialog + `POST /products`; chỉ lưu giá bán và lãi, giá vốn dùng để tính lãi |
| 5 | Ngừng bán: ẩn khỏi ô chọn món khi nhập đơn, vẫn giữ trong báo cáo | Đúng | `catalog` | `active=false`; `GET /products` ẩn trừ khi `all=1`; dòng đơn cũ giữ nguyên |
| 5 | Ghép món trùng: chuyển mọi dòng đơn sang món giữ lại | Đúng | `catalog` | `POST /products/merge`, một transaction; audit ghi ngoài transaction (README "Chưa làm") |
| 5 | Nút "Đổi giá": giá mới, lãi mới, ngày áp dụng, cho phép ngày tương lai | Đúng | `catalog` | ProductDialog → `POST /products/:id/prices`; có thể chọn mức Lẻ/Sỉ |
| 5 | Lịch sử giá dạng dòng thời gian | Đúng | `catalog` | Danh sách theo mức giá rồi ngày giảm dần, không vẽ dạng "25.000đ → 22.500đ"; admin xoá được từng mức |
| 5 | Sửa giá về quá khứ: hỏi cập nhật lại N dòng đơn, mặc định không | Đúng | `catalog` | Hộp thoại MUI ở Products.tsx, "Giữ giá cũ" focus sẵn (Enter/Esc/bấm ngoài = không cập nhật); giá Lẻ gồm cả khách Sỉ đang dùng giá Lẻ (#12 đã sửa) |
| 5 | Nhiều mức giá Lẻ/Sỉ; khách gán mức mặc định; dòng đơn lấy giá theo mức khách | Đúng | `catalog`, `customers` | `Customer.priceTier`, `resolvePrice()` (thiếu Sỉ thì dùng Lẻ); sửa đơn đổi khách khác mức giữ giá cũ (#11) |
| 5 | Số lượng thập phân cho món bán theo kg | Đúng | `catalog`, `orders` | `Product.allowDecimal`; server từ chối SL lẻ nếu món không cho; form bước 0,5 hoặc gõ số |
| 5 | Đơn vị phụ (1 lạng = 0,1 kg), nhập "3 lạng" lưu 0,3 kg | Đúng | `catalog`, `orders` | `Product.subUnit`/`subUnitFactor` (khai báo ở Món & bảng giá); form đơn có công tắc "kg \| lạng", `toMainQty` làm tròn 3 chữ số, lưu theo đơn vị chính (#35) |
| 5 | Kiểm tra: giá > 0, lãi ≤ giá, cảnh báo % lãi < 10% hoặc > 80% | Đúng | `catalog` | `validatePrice()` trong `packages/shared/src/money.ts`; cảnh báo chỉ hiện trên form, không chặn |
| 5 | Không cho hai mức giá cùng món, cùng mức, cùng ngày | Đúng | `catalog` | `@@unique([productId, tier, effectiveFrom])` trong schema Prisma, trả lỗi 400 |

## §6. Nhập và quản lý đơn, thu nợ

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 6.1 | Chọn ngày giao: mặc định ngày đang xem, nút Hôm nay / Ngày mai | Đúng | `orders` | `DateBar` trong `apps/web/src/components.tsx` dùng trong OrderForm |
| 6.1 | Gõ tên, phòng hoặc SĐT ra gợi ý khách ("707" → "C Mi – H2/707") | Đúng | `customers` | Autocomplete OrderForm khớp không dấu trên tên, tên gọi khác, tòa, phòng, SĐT |
| 6.1 | Chọn khách tự điền tòa, phòng, ca hay dùng | Đúng | `customers` | Điền tòa, phòng, "Tự lấy"; "ca hay dùng" = ca khách đặt nhiều nhất, tính lúc đọc (`mostUsedSlot`) |
| 6.1 | Tạo khách mới ngay trong form (tên, tòa, phòng, SĐT tuỳ chọn) | Đúng | `orders` | `newCustomer` trong `POST /orders`, tạo cùng transaction |
| 6.1 | Chọn ca bằng nút bấm, có "Chưa xếp ca" | Đúng | `orders` | Chip các ca đang dùng trong cấu hình + chip "Chưa xếp ca" (`slotMinutes = null`) |
| 6.1 | Lưới nút món đang bán, +/−, ô tìm món, hiện đơn giá và thành tiền | Đúng | `orders` | Lưới gồm mọi món đang bán (thực đơn ngày là Giai đoạn 2); tổng đơn ở chân form |
| 6.1 | Ghi chú; điều chỉnh ± bắt buộc lý do | Đúng | `orders` | Kiểm tra ở cả form và server ("Điều chỉnh ± cần ghi lý do") |
| 6.1 | Nút "Lặp lại đơn gần nhất" | Đúng | `customers` | `GET /customers/:id/last-order` chép món, ca, ghi chú; chỉ có khi tạo đơn mới |
| 6.2 | Nhóm theo ca, trong ca sắp theo tòa → phòng | Đúng | `orders` | Orders.tsx; tòa sắp theo mã chữ cái, không theo thứ tự hiển thị của điểm giao |
| 6.2 | Thẻ đơn: khách, tòa/phòng, món tóm tắt, tổng tiền, người ship, biểu tượng Đã giao/Đã thu | Đúng | `orders` | `OrderCard`; người ship hiện qua nhãn xếp ship (`dispatchLabel`) |
| 6.2 | Lọc ca, tòa, người ship, chưa giao, chưa thu; tìm tên/phòng | Đúng | `orders` | Lọc trên máy trong Orders.tsx |
| 6.2 | Vuốt để đánh dấu đã giao/đã thu | Đúng | `orders` | `OrderCard` (Sổ đơn, Tuyến của tôi): vuốt phải = Đã giao, trái = Đã thu TM, có Hoàn tác; nút bấm giữ nguyên |
| 6.2 | Sửa, nhân bản sang ngày khác, huỷ (giữ lại, không tính doanh thu) | Đúng | `orders` | Menu thẻ đơn; nhân bản không chép điều chỉnh ±; admin còn xoá mềm được |
| 6.2 | Thanh tổng: số đơn, doanh thu, số đơn chưa giao, tiền chưa thu | Đúng | `orders` | `GET /orders/summary`, bỏ đơn huỷ; admin thấy thêm lãi |
| 6.3 | Mã đơn PTN-YYMMDD-NNNN tự cấp, đếm lại mỗi ngày giao | Chưa làm | — | `Order` trong schema chỉ có `id` tự tăng; không có trường mã đơn ở API hay web |
| 6.3 | Mã cố định, đơn huỷ giữ mã, không dùng lại | Chưa làm | — | Không có mã đơn; giao diện chỉ hiện `#id` khi sửa đơn |
| 6.3 | Mã hiện ở Sổ đơn, Soạn hàng, Xếp ship, Thu nợ, bill, nội dung CK; tìm theo mã | Chưa làm | — | Ô tìm chỉ khớp tên/tòa/phòng |
| 6.3 | Chuyển dữ liệu cũ lấy mã ở cột R "Mã đơn" của SỔ ĐƠN | Chưa làm | `import` | Import không đọc cột "Mã đơn"; khoá chống trùng là `importKey` |
| 6.4 | Thu nợ: mỗi dòng một đơn với ngày, khách, tòa, phòng, món, tiền, số ngày nợ, lần nhắc, ngày nhắc, ghi chú | Đúng | `debts` | Debts.tsx chế độ "Theo đơn"; ghi chú nợ sửa bằng `prompt()` |
| 6.4 | Mặc định chỉ đơn Còn nợ; lọc xem thêm Đã thu / Chưa giao | Đúng | `debts` | Hai chip bật/tắt "Đã thu", "Chưa giao" (`GET /debts?include=paid,notDelivered`); Đã thu gồm cả đơn thu khi giao |
| 6.4 | Thanh tóm tắt: tổng nợ, số đơn và số khách nợ, số đơn đã nhắc, nhắc ≥ 3 lần | Đúng | `debts` | `GET /debts/summary` |
| 6.4 | "+1 lần nhắc" ghi ngày nhắc, lưu lịch sử, cho giảm khi bấm nhầm | Đúng | `debts` | `POST /debts/remind` delta ±1, bảng `DebtReminder`; không có ô chọn số lần; không kiểm tra đơn còn nợ (#4) |
| 6.4 | Tick đã thu: ghi ngày thu, đơn biến khỏi danh sách, thông báo có Hoàn tác | Đúng | `debts` | `POST /debts/pay`; đơn biến mất sau khi tải lại query; lô thu không chạy trong transaction (#3) |
| 6.4 | Thu tiền ở mọi nơi ghi vào cùng một trạng thái thanh toán | Đúng | `orders`, `debts` | Cùng trường `paid`/`paidAt`/`paidVia` trên `Order`; Sổ đơn, Tuyến ship và Thu nợ đều dùng |
| 6.4 | Gộp theo khách, nút "Thu hết" | Đúng | `debts` | Chế độ "Theo khách" trong Debts.tsx |
| 6.4 | "Sao chép tin đòi tiền", tự +1 lần nhắc các đơn trong tin | Đúng | `debts` | `POST /debts/message` + clipboard; tính cả đơn đã thu (#4) |
| 6.5 | Màu: xanh đã thu, hồng nhắc 1–2, đỏ đậm ≥ 3, không màu chưa nhắc, chữ xám chưa giao | Đúng | `debts` | `debtColor()` trong `packages/shared/src/debt.ts`, `DEBT_BG`; áp dụng cả Sổ đơn và Thu nợ |
| 6.5 | Sổ đơn có cột "Thu nợ" chỉ đọc: Còn nợ / Nhắc N lần / ✔ Thu nợ | Đúng | `debts` | `debtLabel()` trong Orders.tsx, hiện dạng chip trên thẻ đơn |
| 6.6 | Dán tin Zalo → đề xuất khách, tòa, phòng, món, SL để xác nhận | Đúng | `orders` | `parseOrderMessage()` trong `packages/shared/src/parse-message.ts`; chỉ có khi tạo đơn mới |
| 6.7 | Tòa phải nằm trong danh sách; chuẩn hoá H3.1 → H31, HH4 → H4 | Đúng | `customers` | `normalizeLocation()`, `cleanAddress` dùng cho cả khách và đơn |
| 6.7 | Phòng không chứa tên tòa ("2404h2" → H2, 2404) | Đúng | `customers` | Form tự tách bằng `splitRoomLocation()`; server từ chối phòng chứa "H"+số |
| 6.7 | Cảnh báo cùng khách 2 đơn cùng ngày cùng ca | Đúng | `orders` | Chỉ cảnh báo trên form (OrderForm.tsx), không chặn; server không kiểm tra |
| 6.7 | Cảnh báo ngày giao lệch hôm nay/ngày mai quá 7 ngày | Đúng | `orders` | Form cảnh báo khi cách hôm nay > 7 ngày |

## §7. Soạn hàng

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 7 | Một màn hình Soạn hàng dùng trên điện thoại, in A4 | Đúng | `prep` | `apps/web/src/pages/Prep.tsx`; nút "In A4" dùng `window.print()` của trình duyệt |
| 7 ① | Tổng theo món: tổng SL, ĐVT, số đơn, doanh thu | Đúng | `prep` | `apps/api/src/prep/prep.controller.ts`; không tính đơn huỷ/xoá |
| 7 ① | Cột theo từng ca thực tế có đơn + "Chưa xếp ca" | Đúng | `prep` | Khoá `bySlot` theo phút ca, `none` cho đơn chưa có ca, cột cuối |
| 7 ① | Tuỳ chọn gộp cột theo lượt ship (15 phút) | Đúng | `prep` | Công tắc "Gộp theo lượt ship", dùng `mergeWindow` từ cấu hình; `tripsOf` trong Prep.tsx |
| 7 ① | Checklist "Đã soạn" từng món | Đúng | `prep` | `POST /prep/:date/check`, lưu theo (ngày, món), món đã soạn hiện mờ và gạch ngang |
| 7 ② | Nhóm theo lượt ship → người ship → thứ tự giao, nhãn "Thành (1.2)" | Một phần | `prep` | "Lượt N" tính theo lượt cả ngày, người ship sắp theo id, nhãn rút gọn còn "(1.2)" (#28) |
| 7 ② | Mỗi dòng: ca, tòa, phòng, khách, món×SL, tiền, ghi chú, đã thu/chưa | Đúng | `prep` | Hiện "Đã thu" hoặc "Thu tiền" |
| 7 ② | Bấm in bill giao hàng theo mẫu mục 8, 10 bill/A4 | Khác | `prep` | Chỉ có "In nhãn túi": 10 nhãn/A4 do trình duyệt in, không theo mẫu bill (không QR, không mã đơn, không chân bill) |
| 7 ③ | Tóm tắt: số đơn, doanh thu, lãi (chỉ admin), đơn theo tòa, chưa xếp ca | Đúng | `prep` | Lãi bị ẩn với người không phải admin nhờ `hide-profit.interceptor.ts` |
| 7 | Số liệu tự cập nhật khi đơn mới/sửa, không cần tải lại | Đúng | `prep` | Socket nhận sự kiện `orders` thì làm mới query `prep`/`dispatch` (`apps/web/src/api.ts`) |
| 7 | Thanh chọn ngày, mặc định hôm nay, sau 20h chuyển ngày mai | Đúng | — | `useDay` trong `api.ts`; giờ 20h lấy theo đồng hồ trình duyệt |

## §8. Xếp ship, in bill, QR

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 8 | Giữ nhãn "Tên (lượt.đơn thứ)", kết quả giống chủ shop tự xếp | Đúng | `dispatch` | `packages/shared/src/dispatch.ts` tạo `label` |
| 8 tham số | Phút/đơn theo tòa, phân loại Xa/Gần, tòa khác 20 — admin sửa được | Đúng | `dispatch` | Mục Tòa trong Cài đặt (phút, Xa/Gần); `defaultMinutes` = 20, tòa chưa khai báo coi là Xa |
| 8 tham số | Bớt cùng tòa 5/tối thiểu 2, gộp ca 15, quay về 5, trần 50, 2 người cùng lúc | Đúng | `dispatch` | `DEFAULT_DISPATCH_SETTINGS`; sửa qua `PUT /config/dispatch` (Settings `DispatchParams`); có ghi đè theo ngày (đã chốt trong README) |
| 8 người ship | Thành/Lâm/Phượng có thứ tự ưu tiên, điều kiện ca là dữ liệu | Đúng | `dispatch` | Shipper có `priority`, `acceptBefore`, `acceptFrom`; `shipperAccepts`; sửa trong Cài đặt |
| 8 người ship | Cho nghỉ đột xuất trong ngày rồi xếp lại | Đúng | `dispatch` | Bấm chip người ship trên màn Xếp ship (`PUT /config/shippers/:id/availability/:date`); có khung giờ riêng theo ngày |
| 8 B1 | Mỗi đơn là một điểm giao; đổi ca ra phút; đơn chưa có ca xếp cuối | Đúng | `dispatch` | `slotMinutes`; đơn chưa có ca vào lượt riêng ở cuối |
| 8 B2 | Chia lượt: ca cách ca mở lượt ≤ 15 phút thì gộp | Đúng | `dispatch` | Test `dispatch.test.ts` "gộp ca trong 15 phút" |
| 8 B3 | Người có mặt theo lượt, chỉ 2 người đầu hoạt động | Khác | `dispatch` | Khi gán, code xét theo ca của từng đơn chứ không theo ca mở lượt; `trip.active` chỉ để hiển thị (đã chốt trong README) |
| 8 B4 | Chi phí nhóm = phút tòa + (n−1)×max(phút−5, 2) | Đúng | `dispatch` | Hàm `groupCost` |
| 8 B5 | Thứ tự xét: Xa trước Gần, nhóm tốn phút trước, rồi ca, phòng | Đúng | `dispatch` | Thêm tiêu chí mã tòa trước ca để ra thứ tự cố định khi bằng nhau |
| 8 B6 | Gán: ưu tiên người đã đi tòa đó; Xa → người ưu tiên đầu; Gần → người ít tải | Đúng | `dispatch` | Có hàm `fits` (tải + phút + quay về ≤ trần) |
| 8 B6 | Không ai vừa → người có mặt có tải+phút nhỏ nhất, cờ ⚠ quá trần | Đúng | `dispatch` | Thêm: không ai nhận được ca thì giao người ưu tiên số 1 (đã chốt trong README); UI hiện ⚠ |
| 8 B7 | Thứ tự giao: tòa ít phút trước, rồi ca, phòng; đánh số lượt riêng từng người | Đúng | `dispatch` | Thêm tiêu chí mã tòa (đã chốt trong README); so phòng tự nhiên bằng `compareRoom` |
| 8 B8 | Phút từng điểm: cùng tòa với điểm trước bớt 5 (tối thiểu 2), lũy kế, cuối lượt +5 | Đúng | `dispatch` | `returnAfter` đánh dấu điểm cuối lượt; tóm tắt cộng `returnHome` cho mỗi lượt |
| 8 kết quả | Bảng theo người ship có màu riêng, đủ các cột kể cả "hết lượt về nhà" | Đúng | `dispatch` | `Dispatch.tsx` nhóm theo lượt rồi mỗi người một cột màu, không phải một bảng riêng cho từng người |
| 8 kết quả | Tóm tắt lượt/đơn/tổng phút/lượt dài nhất; cảnh báo về trễ so với ca sau | Đúng | `dispatch` | `summary.warnings`, gồm cả cảnh báo vượt trần |
| 8 kết quả | Giờ dự kiến đến = ca mở lượt + lũy kế | Đúng | `dispatch` | `eta`, hiện "~6h35" trên màn Xếp ship và Tuyến của tôi; đơn chưa có ca không có giờ dự kiến |
| 8 sửa tay | Kéo-thả giữa người ship / đổi thứ tự; đơn sửa tay được ghim | Đúng | `dispatch` | `POST /dispatch/:date/move`, menu ↑/↓ và "Bỏ ghim"; nút ↓ không bị khoá ở vị trí cuối (#21); ghim bỏ qua ngày nghỉ (#20) |
| 8 sửa tay | Nút "Xếp lại" và "Chốt & gửi" đẩy tuyến tới người ship | Đúng | `dispatch` | Người ship chỉ thấy tuyến sau khi chốt (`/mine`); lỗi liên quan #17, #19 |
| 8 sửa tay | Ghi kết quả tự động và kết quả cuối để đo tỉ lệ trùng | Đúng | `dispatch` | Mỗi điểm giao lưu `autoShipperId` + `autoLabel`; bảng `DispatchSnapshot` lưu bản chụp mỗi phiên bản và lúc chốt (`GET /dispatch/:date/history`); `GET /dispatch/match-stats` đếm trùng người ship/nhãn theo ngày (chưa có màn hình) |
| 8 kiểm thử | Ngày 20/11 khớp 16/16 với cột I, My My → Thành (5.1) | Khác | `dispatch` | Test `dispatch-20-11.test.ts` khớp 23/23 trên dữ liệu đã chuẩn hoá, không có My My (đã chốt trong README) |
| 8 kiểm thử | Giống hệt công thức XẾP SHIP với mọi ngày đã có dữ liệu | Đúng | `dispatch` | `dispatch-real-days.test.ts` khớp 41/41 ngày (21/10 → 11/12, đọc từ bản sao sheet); 04/12 bỏ vì chính công thức sheet không xếp ngày 1 đơn (`fixtures/xep-ship/README.md`) |
| 8 bill | Khổ A4 dọc, 10 bill/trang (2×5), viền nét đứt; ô dư in bill trống | Một phần | `prep` | "In nhãn túi" có lưới 2 cột, viền đứt, hàng cao 54mm; không in bill trống vào ô dư |
| 8 bill | Sắp theo người ship rồi lượt.đơn để chia cho từng người | Khác | `prep` | Nhãn in theo thứ tự danh sách giao: lượt cả ngày → id người ship → thứ tự |
| 8 bill | Không nền đặc, chữ đen nền trắng, font đủ dấu | Đúng | `prep` | Nhãn nền trắng, viền đứt |
| 8 bill | Đầu bill: "Ca 6h15" bên trái, nhãn viết tắt T1.1 bên phải | Khác | `prep` | Nhãn đặt tòa/phòng bên trái và nhãn đầy đủ "Thành (1.1)" bên phải, ca ở dòng cuối; chưa có nhãn viết tắt |
| 8 bill | Dòng 2: "FB Shop: …" và mã đơn PTN-yymmdd-nnnn | Chưa làm | — | Không có mã đơn trong schema/code, không có tên shop trong cài đặt |
| 8 bill | Thân: từng món một dòng, FB khách, Căn–Tòa, số tiền to, ghi chú giữ xuống dòng | Một phần | `prep` | Nhãn có tên khách, tòa/phòng, món gộp một dòng, tiền, ghi chú; khác định dạng mẫu |
| 8 bill | QR thanh toán + "TPBank: …", tên chủ TK; chân bill hai câu cảm ơn | Chưa làm | — | Không có QR, thông tin ngân hàng hay chân bill |
| 8 bill | Bill trống: khung + dòng chấm, QR tĩnh không số tiền | Chưa làm | — | — |
| 8 bill | Nhãn viết tắt riêng trong bảng người ship khi trùng chữ cái đầu | Chưa làm | — | Model `Shipper` không có trường nhãn viết tắt (`apps/api/prisma/schema.prisma`) |
| 8 bill | In lại cả ngày hoặc chỉ đơn mới/đã sửa từ lần in trước | Một phần | `prep` | Chỉ in được cả ngày; không lưu lần in |
| 8 bill | PDF tạo trên server, không gọi dịch vụ ngoài | Khác | `prep` | Không có PDF; in bằng `window.print()` ở trình duyệt (không dùng dịch vụ ngoài) |
| 8 QR | VietQR EMVCo tạo trong app; BIN/số TK/tên lấy từ cài đặt | Chưa làm | — | Không có thư viện QR hay cài đặt tài khoản ngân hàng; README xếp VietQR vào Giai đoạn 2, trái với doc đã chốt vào MVP |
| 8 QR | QR động (tag 54 số tiền, tag 62/08 nội dung = mã đơn+khách+phòng+tòa, ≤50 ký tự) | Chưa làm | — | Phụ thuộc mã đơn (cũng chưa có) |
| 8 QR | Kiểm thử quét QR trên bản in với app ngân hàng thật | Chưa làm | — | — |
| 8 QR | Đối soát sao kê tay theo mã đơn ở MVP | Chưa làm | — | Không có mã đơn nên không tìm theo mã được |
| 8 QR | Tự khớp sao kê | Ngoài MVP | — | Doc để giai đoạn sau |

## §9. Báo cáo

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 9 | Mặc định tháng hiện tại, chọn khoảng ngày bất kỳ | Đúng | `reports` | `defaultRange` ngày 1 tháng → hôm nay (giờ VN); DatePicker Từ/Đến + mốc nhanh Tháng này/Tháng trước/7 ngày/Hôm nay (`Reports.tsx`) |
| 9 | Các số lãi chỉ admin thấy | Đúng | `reports` | Chặt hơn doc: cả `GET /reports` và 2 file xuất đều `@Roles('admin')`, vai trò khác không xem được báo cáo |
| 9 | Thẻ KPI: doanh thu, lãi, % lãi, số đơn, đơn TB, số ngày bán, tiền chưa thu | Đúng | `reports` | `kpi()` trong `reports.controller.ts`; thêm thẻ "Đã thu" (TM/CK); "Chưa thu" chỉ tính đơn trong kỳ |
| 9 | Mỗi thẻ so sánh với kỳ trước cùng độ dài | Đúng | `reports` | 7 thẻ (doanh thu, lãi, % lãi, số đơn, đơn TB, số ngày bán, chưa thu) đều có ▲/▼; % lãi so bằng điểm % (`compareToPrev`) — #38 |
| 9 | Theo ngày: cột doanh thu + đường lãi; bảng số đơn, doanh thu, lãi | Đúng | `reports` | `DayChart` SVG + tab "Theo ngày" (thêm % lãi, tỉ trọng) |
| 9 | Theo món: SL, doanh thu, lãi, % lãi, tỉ trọng; sắp theo lãi | Đúng | `reports` | `byProduct` sắp giảm dần theo lãi; doanh thu theo thành tiền dòng món |
| 9 | Theo khách: số đơn, doanh thu, lần đặt gần nhất, nợ hiện tại | Đúng | `reports` | "Đặt gần nhất" tính cả đơn huỷ (issue #29) |
| 9 | Theo tòa: số đơn, doanh thu theo tòa | Đúng | `reports` | `byLocation`, đơn không có tòa là "—" |
| 9 | Theo ca: số đơn, doanh thu từng ca | Đúng | `reports` | `bySlot`, "Chưa xếp ca" đứng cuối |
| 9 | Theo người ship: số lượt, số đơn, tổng phút, tiền đã thu hộ | Đúng | `reports` | Lượt/đơn/phút lấy từ tóm tắt phương án xếp ship lúc chốt, có thể cũ (issue #29); thu hộ = tiền mặt, `paidVia=delivery` |
| 9 | Công nợ theo khách: số đơn nợ, chưa thu, nợ từ, "Đã nhắc N lần"/"Chưa nhắc" | Đúng | `reports` | Toàn bộ nợ hiện tại, không theo kỳ; lấy số lần nhắc lớn nhất |
| 9 | Công nợ: tổng chưa thu, phần đã nhắc, tuổi nợ 0–3/4–7/>7 ngày | Đúng | `reports` | Dòng tổng cuối tab "Công nợ theo khách"; `debtAgeBucket` từ ngày giao tới hôm nay |
| 9 | Doanh thu = tổng thành tiền đơn không huỷ, theo ngày giao | Đúng | `reports` | `load()` lọc `deliveryStatus != cancelled`, `deletedAt null`, theo `Order.date` (ngày giao), không theo `createdAt` |
| 9 | Lãi = lãi định mức chốt trong dòng đơn + điều chỉnh ± | Đúng | `reports` | Dùng `Order.profit` đã lưu (đã gồm điều chỉnh) |
| 9 | Tiền đã thu phân theo tiền mặt / chuyển khoản | Đúng | `reports` | `paidByMethod` cash/transfer/unknown; thẻ "Đã thu" ghi TM · CK |
| 9 | Nút tải Excel/CSV cho mọi bảng | Đúng | `reports` | Một nút "Báo cáo Excel" xuất 1 file gồm 7 sheet (mọi bảng + Công nợ); không có CSV, không có nút riêng từng bảng |
| 9 | Xuất toàn bộ sổ đơn theo khoảng ngày, cùng cột SỔ ĐƠN | Đúng | `reports` | `so-don_<from>_<to>.xlsx`, cột A..Q như SỔ ĐƠN + thêm "Người ship", "Huỷ"; điều chỉnh chỉ cộng dòng đầu |

## §10. Chuyển dữ liệu từ Google Sheet

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 10 | Nguồn: BẢNG GIÁ và SỔ ĐƠN (+THU NỢ), không đọc sheet ngày cũ | Đúng | `import` | 3 file CSV `prices`/`orders`/`debts` (`import.controller.ts`, `parse.ts`) |
| 10 | Xuất CSV hoặc đọc qua Google Sheets API | Đúng | `import` | Chỉ có đường CSV tải lên (doc cho phép "hoặc"); không gọi Google Sheets API |
| 10 | Món: gộp tên có ngày về món gốc thành dòng giá theo ngày áp dụng | Đúng | `import` | `parse.ts` tách cụm "ngày d/m"; ưu tiên ngày trong tên > cột Áp dụng > ngày đơn sớm nhất |
| 10 | Món "Sope" → mức giá Sỉ của món tương ứng | Đúng | `import` | Bỏ chữ "Sope", bậc `wholesale`; món gốc đề xuất có thể không khớp, admin phải sửa tay (README) |
| 10 | Admin duyệt bảng ghép món trước khi nhập | Đúng | `import` | Bước "Đọc thử" sửa được món gốc/bậc/ngày; trùng tên ghép khác món gốc bị ghi đè (issue #7) |
| 10 | Khách: tạo từ cặp (tên, tòa, phòng); gợi ý gộp tên gần giống, tên còn lại thành alias | Đúng | `import` | Gợi ý mọi tên khác nhau cùng tòa+phòng (không đo độ giống); admin chọn/đổi tên giữ; tên khác vào `aliases` |
| 10 | Đơn: gom dòng cùng (ngày, ca, khách, tòa, phòng) thành một đơn | Đúng | `import` | Khoá nhập `ngày\|ca\|khách\|tòa\|phòng`, ca chuẩn hoá thành phút |
| 10 | Đơn giá, lãi lấy đúng giá trị sheet, không tính lại | Đúng | `import` | Thành tiền/lãi dòng = cột sheet trừ điều chỉnh; chỉ tính SL × giá khi cột trống |
| 10 | ± Điều chỉnh chuyển vào điều chỉnh của đơn | Đúng | `import` | Kể cả dòng chỉ có điều chỉnh / SL hỏng; dòng SL hỏng không điều chỉnh bị bỏ qua kèm cảnh báo |
| 10 | Ca dạng text ("6h30") → giờ | Đúng | `import` | `parseSlot`; không đọc được thì cảnh báo "Không đọc được ca" |
| 10 | Trạng thái Đã giao / Đã thu tiền lấy từ cột O, P | Đúng | `import` | Nhận theo tên cột (hoặc vị trí mặc định nếu không có tiêu đề); TRUE/x/✓/có… |
| 10 | Đối chiếu doanh thu, lãi từng ngày với SỔ ĐƠN, lệch 0đ | Đúng | `import` | `reconcile()`; phía app chỉ cộng đơn nhập từ sheet (có `importKey`), bỏ đơn nhập tay |
| 10 | Báo cáo đối chiếu xuất ra cho admin xem | Đúng | `import` | Hiện bảng trên màn hình Nhập, tô đỏ ngày lệch; không có nút tải file đối chiếu |
| 10 | "Đã thu tiền" theo màu nền sheet cũ, THU NỢ ghi nhắc | Đúng | — | Làm trên Google Sheet trước khi chuyển; app chỉ đọc cột đã chuẩn hoá |
| 10 | THU NỢ khớp đơn theo khoá ngày\|khách\|tòa\|phòng | Đúng | `import` | Đúng khoá doc nhưng một dòng nợ áp mọi đơn của khách trong ngày, nhân bản lần nhắc (issue #2) |
| 10 | Đã thu nếu tick ở SỔ ĐƠN hoặc THU NỢ | Đúng | `import` | `paidVia = debt` nếu qua THU NỢ (ngày thu từ sheet), ngược lại `delivery` |
| 10 | Số lần nhắc, ngày nhắc, ngày thu, ghi chú → trường nợ của đơn | Đúng | `import` | `reminderCount`, `paidAt`, `debtNote`; có ngày nhắc mà số lần trống coi là 1 lần |
| 10 | Mỗi lần nhắc cũ tạo một dòng lịch sử, ngày trống nếu sheet không ghi | Đúng | `import` | `debtReminder` kênh `sheet`; chỉ lần cuối có ngày (ngày nhắc gần nhất) |
| 10 | Tổng còn nợ app bằng ô "Tổng còn nợ" của THU NỢ | Đúng | `import` | Admin tự gõ con số vào ô trên màn hình Nhập; app so với tổng còn nợ của các đơn nhập từ sheet (bỏ đơn nhập tay) |
| 10 | Script nhập chạy lại nhiều lần (idempotent) | Đúng | `import` | Upsert theo khoá nhập, không tạo trùng; 1 transaction ≤ 120s, có audit |
| 10 | Chạy song song 1 tuần: nhập đơn trên app, sheet giữ để so sánh | Đúng | `import` | Nhập lại chỉ ghi đè đơn chưa sửa trong app; đơn đã sửa/xoá trong app giữ bản app và được liệt kê; khoá sheet chỉ xem là việc tay |

## §11. Yêu cầu phi chức năng

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 11 | Ưu tiên điện thoại ≥ 360px, nút ≥ 44px, dùng một tay | Đúng | — | Theme MUI minHeight 44 (`apps/web/src/main.tsx`) |
| 11 | Tiếng Việt; dd/mm/yyyy; 14.000đ; 6h30; múi giờ Asia/Ho_Chi_Minh | Đúng | — | `formatDate`, `formatVnd`, `slotLabel`, `todayVN`; dayjs locale vi; TZ trong compose |
| 11 | Mở màn ≤ 2s trên 4G; lưu đơn ≤ 1s; xếp ship 50 đơn ≤ 1s | Một phần | — | Có lazy-load trang nặng; chưa có đo/test hiệu năng nào |
| 11 | Đồng bộ ≤ 3s giữa máy; xung đột sửa cùng đơn phải báo | Đúng | `realtime`, `orders` | socket.io + invalidate; sửa đơn kiểm `version` (409). Đổi trạng thái không kiểm version; #16 |
| 11 | GĐ1: báo rõ khi mất mạng, không mất dữ liệu đang nhập | Đúng | — | Banner mất mạng ở `App.tsx`, `api.ts`; form giữ dữ liệu |
| 11 | GĐ2: ship đánh dấu offline, tự đồng bộ | Ngoài MVP | — | Không có service worker |
| 11 | Tự vận hành, không SaaS/CDN/font ngoài; chỉ tên miền + Let's Encrypt | Đúng | — | Font @fontsource, Caddy tự cấp chứng chỉ, không gọi dịch vụ ngoài |
| 11 | Bảo mật app: HTTPS, băm PIN, quyền ở server, SĐT khách theo quyền, giới hạn đăng nhập sai | Đúng | `auth`, `realtime` | bcryptjs, HSTS, guard server; khoá theo tài khoản + 20 lần sai/15′ theo IP; admin đặt PIN mới để mở khoá; thông báo khoá không lộ SĐT; socket kiểm lại phiên mỗi phút |
| 11 | Máy chủ: SSH khoá, tắt root, ufw 80/443/SSH, fail2ban, tự cập nhật; CSDL không ra Internet | Đúng | — | Hướng dẫn tay ở `infra/server-setup.md`; postgres ở mạng `internal` |
| 11 | pg_dump hằng đêm, giữ 30 bản, mã hoá, đẩy sang nơi thứ hai | Đúng | — | `infra/backup/backup.sh` (gpg AES256), rsync kéo về máy nhà |
| 11 | Thử khôi phục mỗi tháng; khôi phục trong 1 giờ | Đúng | — | `infra/restore.sh` + `--test`; quy trình tháng trong server-setup.md (làm tay) |
| 11 | Xuất toàn bộ dữ liệu ra Excel bất cứ lúc nào | Đúng | `reports` | Sổ đơn, báo cáo + công nợ, và "Danh mục Excel" `du-lieu_<ngày>.xlsx` (Khách hàng, Món, Bảng giá) — #38 |
| 11 | Uptime Kuma mỗi phút; cảnh báo ổ đĩa > 80%, backup lỗi, chứng chỉ sắp hết hạn | Đúng | — | Compose có uptime-kuma; `check-disk.sh`, push từ backup; monitor cấu hình tay |
| 11 | Log xoay vòng, giữ 14 ngày | Khác | — | Log container giới hạn 10MB × 14 file (theo dung lượng); journald 14 ngày |
| 11 | Lịch sử mọi sửa/xoá đơn, giá, trạng thái thu, nhắc nợ | Đúng | `audit` | Có ghi, kể cả "Xếp lại", xoá tòa, giá cũ khi cập nhật lại giá, danh sách dòng đơn/đơn đã chuyển khi ghép món/khách |
| 11 | Xoá là xoá mềm | Đúng | `orders`, `catalog`, `customers` | Đơn, mức giá, món bị ghép, khách bị gộp đều xoá mềm (`deletedAt`) |
| 11 | Chi phí chỉ VPS + tên miền, cấu hình 2 vCPU/2–4GB/Ubuntu 24.04 | Đúng | — | Không phụ thuộc trả phí; server-setup.md cho Ubuntu 24.04 |
| 11 | Tham số kinh doanh trong dữ liệu, chủ shop tự sửa; triển khai lại một lệnh | Đúng | `config`, `catalog` | Giá, ca, tòa, ship, tham số trong DB; `./infra/deploy.sh` |
| 11 | Unit test giá theo ngày, trạng thái nợ, xếp ship (dữ liệu thật 20/11) | Đúng | — | `packages/shared/src/core.test.ts`, `dispatch.test.ts`, `dispatch-20-11.test.ts` |

## §12. Đề xuất kỹ thuật, triển khai

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 12 | Monorepo pnpm: apps/web, apps/api, packages/shared (kiểu, thuật toán, giá/nợ) | Đúng | — | `pnpm-workspace.yaml` |
| 12 | React + TS + Vite + MUI, DataGrid, Date Pickers, dayjs vi, icons, Roboto @fontsource | Đúng | — | `apps/web/package.json` (React 19, MUI 7, MUI X 8) |
| 12 | Giao diện dạng PWA | Một phần | — | Chỉ manifest, không service worker (đã chốt trong README) |
| 12 | TanStack Query + client sinh từ OpenAPI (openapi-typescript) | Khác | — | Dùng kiểu chung `packages/shared/src/api.ts` thay client sinh (đã chốt trong README) |
| 12 | NestJS Node 22, module auth/catalog/customers/orders/debts/prep/dispatch/reports/import/audit; DTO + class-validator; swagger | Đúng | — | NestJS 11; debts gộp trong module orders, audit ở common; thêm config, realtime; Swagger /api/docs |
| 12 | PostgreSQL 16 + Prisma (schema, migration trong apps/api) | Đúng | — | postgres:16, Prisma 6 |
| 12 | Tự làm auth: SĐT+PIN, phiên trong PG, cookie httpOnly 30 ngày, Guard + @Roles | Đúng | `auth` | `apps/api/src/common/auth.ts` |
| 12 | WebSocket gateway phát order.changed, debt.changed, dispatch.changed theo ngày | Khác | `realtime` | Một sự kiện `changed` với `{topic, date}` (topic orders/debts/dispatch/catalog/config), gửi mọi client (#16) |
| 12 | Thuật toán xếp ship hàm thuần trong shared; API gọi khi Xếp lại; web gọi xem trước khi kéo-thả | Khác | `dispatch` | API dùng hàm shared; web không chạy thuật toán, kéo-thả gọi API `/move` tính lại trên server |
| 12 | ExcelJS trong API | Đúng | `reports` | `reports.controller.ts` |
| 12 | Bill PDF A4 tạo trên server, QR VietQR trong app | Chưa làm | — | Không có PDF/QR; chỉ in trình duyệt (`window.print`) |
| 12 | @nestjs/schedule: cập nhật số ngày nợ, dọn phiên hết hạn | Khác | — | Chỉ cron dọn phiên 3h; số ngày nợ tính lúc đọc |
| 12 | Jest (API, shared), Vitest + Testing Library (web), Playwright luồng chính | Một phần | — | API Jest (chỉ import), shared dùng Vitest; web không test; chưa Playwright (README) |
| 12 | Docker Compose: caddy, api, postgres, backup cron, uptime-kuma | Đúng | — | `infra/docker-compose.yml` |
| 12 | Caddy tự cấp Let's Encrypt, nén gzip/brotli | Khác | — | `encode zstd gzip`, không brotli; thêm HSTS và header bảo mật |
| 12 | deploy.sh qua SSH: pull, build trên VPS, migrate, restart, giữ 2 image để quay lại | Đúng | — | `infra/deploy.sh` (+ rollback); migration chạy khi api khởi động |
| 12 | Việc một lần trên VPS: thuê, DNS, làm cứng, Docker, .env, up, sao lưu, Uptime Kuma | Đúng | — | Hướng dẫn đủ trong `infra/server-setup.md` (thao tác tay, không kiểm chứng được) |
| 12 | Lộ trình GĐ 0–4 (nền tảng, đơn/soạn/thu nợ, xếp ship, báo cáo/nhập) | Một phần | — | Đã có gần đủ, thiếu mã đơn và bill có QR của GĐ 2 |
| 12 | Lộ trình GĐ 5: chạy song song 1 tuần, thử khôi phục, khoá sheet | Chưa làm | — | Việc vận hành, không thấy dấu vết trong repo |
| 12 | Nghiệm thu: dùng 7 ngày liên tục không mở Google Sheet | Chưa làm | — | Việc vận hành, chưa có bằng chứng |
| 12 | Nghiệm thu: doanh thu, lãi từng ngày khớp 100% dữ liệu chuyển | Đúng | `import` | README: khớp 0đ cả 32 ngày; bảng đối chiếu có thể báo lệch giả (#9) |
| 12 | Nghiệm thu: xếp ship đúng 20/11; sửa tay ≤ 10% tuần chạy thật | Một phần | `dispatch` | Test 20/11 đạt; có hiển thị tỉ lệ giữ nguyên, chưa chạy thật |

## §13. Câu hỏi mở

| Mục | Yêu cầu trong doc | Trạng thái | Spec | Ghi chú |
|---|---|---|---|---|
| 13 | Q1: lãi/ĐVT cố định ở MVP | Đúng | `catalog` | `Price.profit`; nhập giá vốn chỉ để quy ra lãi |
| 13 | Q2: điều chỉnh ± cộng vào cả doanh thu và lãi | Đúng | `orders` | `orderTotals` cộng adjustment vào total và profit |
| 13 | Q3: thêm "Tự lấy", không vào xếp ship | Đúng | `customers`, `dispatch` | `Customer.pickup`, `Order.pickup`; nhóm "Tự lấy" ở Soạn hàng |
| 13 | Q4: khai báo từng điểm; chưa khai báo = 20 phút, Xa | Đúng | `dispatch`, `config` | `defaultMinutes: 20`, `far: true` khi thiếu tòa |
| 13 | Q5: danh sách ca tối; Thành, Phượng nhận mọi ca tối | Đúng | `config` | `DeliverySlot.evening`; seed Thành không giới hạn, Phượng từ 6h30 |
| 13 | Q6: cho phép ghi đè tham số xếp ship theo ngày | Đúng | `dispatch` | `overrides` khi "Xếp lại", lưu trong `DispatchPlan.settings`; #18 |
| 13 | Q7: chỉ thống kê số đơn/lượt của người ship ở MVP | Đúng | `reports` | Báo cáo theo người ship; số liệu có thể cũ (#29) |
| 13 | Q8: TPBank 00120987001, QR động theo đơn in trên bill ở MVP | Chưa làm | — | Không có tài khoản, QR hay bill; README xếp VietQR vào GĐ2, ngược với "đã chốt MVP" |
| 13 | Q9: khách đặt qua link ở GĐ2, chốt trước 21h | Ngoài MVP | — | Không có |
| 13 | Q10: tự xây, tự vận hành trên VPS riêng | Đúng | — | `infra/` |
| 13 | Q11: dùng tên hiện tại, màu trung tính | Đúng | — | Title "Đơn Phượng Tiểu Nhị", theme-color #37474f |
| 13 | Q12: không Zalo OA/webhook; nút sao chép tin nhắn, đối soát tay | Đúng | `debts` | Nút sao chép "Tin đòi tiền" (`Debts.tsx`) |
| 13 | Q13: VPS trong nước; bản sao lưu kéo về máy nhà hằng đêm | Đúng | — | rsync kéo về máy nhà trong server-setup.md; chọn VPS không thuộc code |

