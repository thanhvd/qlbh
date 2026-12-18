# Dữ liệu mẫu XẾP SHIP (kiểm thử chấp nhận)

Mỗi file `<YYYY-MM-DD>.json` là một ngày có đơn trên Google Sheet, dùng bởi `src/dispatch-real-days.test.ts`:
người ship (theo thứ tự ưu tiên, khung giờ nhận ca), tham số B7:B13, bảng tòa, và các điểm giao theo thứ tự xuất hiện
đầu tiên trong SỔ ĐƠN (ca, tòa, phòng, khách đã đổi thành mã `K1`, `K2`…) kèm kết quả công thức `expected` = [nhãn, phút, lũy kế].

Nguồn: bản sao của sheet (sheet gốc không đổi), lần lượt đặt ngày 21/10 → 11/12/2026 ở SOẠN HÀNG rồi đọc XẾP SHIP
qua Google Sheets API (12/2026). Cấu hình lúc đọc áp cho mọi ngày: Thành, Phượng (ưu tiên theo thứ tự, không giới hạn giờ);
B7..B13 = 15, 5, 2, 5, 20, 2, 50; tòa H1 20 Xa, H2 10 Xa, H31 10 Gần, H32 5 Gần, H4 15 Xa.

Sinh lại: `node packages/shared/scripts/xep-ship-raw-to-json.ts <thư mục raw>` (raw không đưa vào repo vì có tên khách).

Ngày bỏ qua:
- **04/12/2026**: ngày chỉ có 1 điểm giao (chưa xếp ca, H2); chính công thức XẾP SHIP báo "Chưa có đơn cho ngày này"
  thay vì xếp đơn đó, nên không có kết quả để so. Script tự bỏ ngày có dòng kết quả không phải nhãn "Tên (lượt.đơn)".

Ngày 20/11 ở đây dùng cấu hình 2 người ship như trên; `dispatch-20-11.test.ts` giữ ca kiểm thử cũ với 3 người (Thành, Lâm, Phượng).
