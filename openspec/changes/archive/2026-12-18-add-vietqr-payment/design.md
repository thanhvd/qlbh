# Design: QR thanh toán VietQR

## Context

Bill PDF được vẽ bằng pdfkit ở `apps/api/src/bill/bill.pdf.ts` (change `add-delivery-bill`), vùng phải thân bill để trống cho QR; dữ liệu bill từ `buildBills` trong `packages/shared/src/bill.ts`. Mã đơn từ `add-order-code`. Doc cấm gọi dịch vụ ngoài (không dùng ảnh QR từ img.vietqr.io).

## Goals / Non-Goals

**Goals:** payload VietQR đúng chuẩn, test được bằng chuỗi cố định; QR in đủ lớn để app ngân hàng quét từ giấy.

**Non-Goals:** tự khớp sao kê, webhook ngân hàng, gửi QR qua Zalo; danh mục BIN → tên ngân hàng (admin tự nhập tên hiển thị).

## Decisions

1. **Tự tạo payload** trong `packages/shared/src/vietqr.ts`: hàm `tlv(tag, value)`, `crc16ccitt(str)` (poly 0x1021, init 0xFFFF), `vietQrPayload({ bin, accountNo, amount?, content? })` và `transferContent(order)`. Khoảng 40 dòng, không cần thư viện; test bằng chuỗi mẫu trong spec (CRC `F93B`, `2876`) và vector chuẩn CRC "123456789" → `29B1`.
   - Bỏ: thư viện VietQR trên npm (thêm dependency cho việc vài dòng làm được; một số gọi API ngoài).
2. **Vẽ ma trận QR bằng `qrcode`** (`QRCode.create(payload, { errorCorrectionLevel: 'M' })` trả ma trận module), vẽ từng ô đen bằng `doc.rect` trong pdfkit. Cạnh QR ≥ 25mm, có vùng trắng 4 module.
   - Bỏ: tự viết bộ mã hoá QR (Reed–Solomon, mask — dài và dễ sai); ảnh PNG trung gian (không cần).
3. **Nội dung CK**: `PTN-… <tên> <phòng> <tòa>` → bỏ dấu bằng hàm không dấu sẵn có trong `packages/shared/src/text.ts`, thay ký tự ngoài `[A-Za-z0-9 -]` bằng dấu cách, gộp dấu cách; nếu > 50 thì cắt tên khách cho vừa rồi trim. Phần phòng/tòa dùng cùng quy tắc "chỉ ghi một lần" với Căn/Tòa của bill.
4. **Tổng tiền ≤ 0** (đơn tặng hoặc điều chỉnh về 0): in QR tĩnh thay QR động, vì tag 54 phải là số dương.
5. **Cài đặt**: `Setting` khoá `bank` = `{ bin, bankName, accountNo, accountName }`, endpoint riêng `GET/PUT /config/bank` (admin), kiểm tra bằng class-validator.
6. **Thu nợ chọn hình thức**: nút "Đã thu"/"Thu hết" ở `Debts.tsx` mở menu Tiền mặt / Chuyển khoản như menu sẵn có ở `Orders.tsx`, gửi `method` cho `POST /debts/pay` (API đã nhận).

## Risks / Trade-offs

- [App ngân hàng đọc khác nhau (độ dài nội dung, ký tự)] → nội dung chỉ dùng chữ không dấu, số, "-", dấu cách, ≤ 50 ký tự; bắt buộc quét thử bản in bằng app ngân hàng thật trước khi dùng (task 4.1).
- [QR in mờ trên máy in nhiệt/hết mực] → mức sửa lỗi M, cạnh ≥ 25mm, chỉ dùng đen trắng.
- [Sai số TK trong cài đặt làm khách chuyển nhầm] → màn Cài đặt hiện QR xem trước và dòng "TPBank: … / tên chủ TK" để admin quét thử ngay khi lưu.

## Migration Plan

Không có migration DB (dùng bảng `Setting`). Sau triển khai, admin nhập tài khoản ở Cài đặt; trước đó bill in không có QR.
