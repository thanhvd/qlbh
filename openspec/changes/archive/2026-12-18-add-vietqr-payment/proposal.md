# Proposal: QR thanh toán VietQR trên bill

## Why

Doc đã chốt đưa QR chuyển khoản vào MVP (§3, §8 "QR thanh toán theo đơn", §12, §13 Q8: TPBank 00120987001 – LAI THI PHUONG, QR động theo đơn in trên bill, tạo ngay trong app). Khách quét là app ngân hàng điền sẵn số tiền và nội dung có mã đơn, nên chủ shop đối soát sao kê bằng cách tìm theo mã. Hiện app không có QR, không có cài đặt tài khoản nhận tiền (docs/requirements-vs-code.md §8 QR; khoảng trống #2). Doc thắng README (README xếp VietQR vào giai đoạn 2).

## What Changes

- Capability mới `payment-qr`: tạo chuỗi VietQR (chuẩn EMVCo/NAPAS) ngay trong app, không gọi dịch vụ ngoài; nội dung chuyển khoản theo đơn = mã đơn + tên khách + phòng + tòa, bỏ dấu, tối đa 50 ký tự.
- Bill có nội dung in QR động (point of initiation 12, tag 54 = tổng tiền đơn, tag 62 mục 08 = nội dung); bill trống in QR tĩnh không số tiền; dưới QR in "<ngân hàng>: <số TK>" và tên chủ TK.
- Cài đặt tài khoản nhận tiền: BIN ngân hàng, tên ngân hàng hiển thị, số TK, tên chủ TK.
- Đối soát sao kê tay ở MVP: tìm đơn theo mã (từ `add-order-code`), đánh dấu đã thu hình thức chuyển khoản; màn Thu nợ cho chọn Chuyển khoản khi thu.
- Ngoài phạm vi: tự khớp sao kê / webhook ngân hàng (giai đoạn sau theo doc); gửi QR qua Zalo (giai đoạn 2).

## Capabilities

### New Capabilities

- `payment-qr`: tạo mã VietQR theo đơn và QR tĩnh, nội dung chuyển khoản, QR trên bill, đối soát tay theo mã đơn.

### Modified Capabilities

- `config`: thêm cài đặt tài khoản nhận chuyển khoản.
- `debts`: nút thu nợ cho chọn hình thức Tiền mặt / Chuyển khoản.

## Impact

- Phụ thuộc `add-order-code` (mã đơn trong nội dung) và `add-delivery-bill` (bill PDF, vùng QR, bill trống).
- Shared: `packages/shared/src/vietqr.ts` (tạo payload, CRC16, nội dung CK) + test.
- API: `apps/api/src/config/config.controller.ts` (`GET/PUT /config/bank`), `apps/api/src/bill/bill.pdf.ts` (vẽ QR và dòng ngân hàng).
- Dependency mới ở `apps/api`: thư viện vẽ ma trận QR (`qrcode`), chạy cục bộ.
- Web: `apps/web/src/pages/Settings.tsx` (tài khoản nhận tiền), `apps/web/src/pages/Debts.tsx` (chọn hình thức khi thu).
