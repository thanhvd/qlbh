# Tasks

## 1. Payload VietQR (shared)

- [x] 1.1 Tạo `packages/shared/src/vietqr.ts` với `crc16ccitt`, `vietQrPayload`, `transferContent`, export ở `packages/shared/src/index.ts`; kiểm chứng: `packages/shared/src/vietqr.test.ts` khớp đúng hai chuỗi mẫu trong spec `payment-qr`, CRC "123456789" = `29B1`, nội dung đơn mẫu = `PTN-261211-0002 Hoai Tran 2601 H2`, tên 45 ký tự → ≤ 50 ký tự và kết thúc `2601 H2`, điểm SA01 chỉ ghi một lần; chạy `pnpm --filter @qlbh/shared test`

## 2. Cài đặt tài khoản nhận tiền

- [x] 2.1 `apps/api/src/config/config.controller.ts`: `GET`/`PUT /config/bank` (admin; `bin` 6 số, `accountNo` 1–19 số, `bankName`, `accountName` không rỗng; Setting khoá `bank`; ghi audit, phát `config`); kiểm chứng: test jest (BIN "97042" → 400; entry PUT → 403; lưu rồi GET đúng giá trị; chưa lưu GET → null)
- [x] 2.2 `apps/web/src/pages/Settings.tsx`: mục "Tài khoản nhận chuyển khoản" (BIN, tên ngân hàng, số TK, chủ TK) kèm QR tĩnh xem trước; kiểm chứng: lưu TPBank 970423 / 00120987001 / LAI THI PHUONG, tải lại vẫn còn, quét QR xem trước bằng app ngân hàng ra đúng tài khoản

## 3. QR trên bill

- [x] 3.1 Thêm `qrcode` (+ `@types/qrcode`) vào `apps/api/package.json`; kiểm chứng: `pnpm install` và `pnpm --filter @qlbh/api build` qua
- [x] 3.2 `apps/api/src/bill/bill.pdf.ts`: vẽ QR động (tổng tiền > 0) hoặc QR tĩnh (tổng ≤ 0, bill trống) ở vùng phải, cạnh ≥ 25mm, dưới QR "<bankName>: <accountNo>" và `accountName`; không có cài đặt `bank` thì bỏ trống vùng QR; bill controller đọc Setting `bank` và truyền nội dung CK từ `transferContent`; kiểm chứng: test jest gọi hàm dựng QR của bill với đơn mẫu ra đúng payload spec, chưa cấu hình → PDF vẫn tạo được
- [x] 3.3 Xem PDF ngày thật: mọi bill có QR, bill trống có QR tĩnh, chữ dưới QR đúng; kiểm chứng bằng mắt trên bản PDF

## 4. Kiểm thử quét bản in và đối soát

- [ ] 4.1 In bill ra giấy A4 thật, quét QR của ít nhất 3 bill (1 bill trống) bằng ít nhất một app ngân hàng thật (ví dụ TPBank và một ngân hàng khác): đọc ra đúng tài khoản, số tiền và nội dung; ghi tên app, kết quả vào PR. Không dùng thật khi bước này chưa đạt
- [x] 4.2 `apps/web/src/pages/Debts.tsx`: nút "Đã thu" và "Thu hết" có menu Tiền mặt / Chuyển khoản, gửi `method` cho `POST /debts/pay`; kiểm chứng: tìm `PTN-…` ở Thu nợ, chọn Chuyển khoản → đơn có `paymentMethod = transfer`, Báo cáo cộng vào cột CK

## 5. Kiểm tra tích hợp

- [x] 5.1 Chạy `openspec validate add-vietqr-payment --strict` và `pnpm test`; ghi vào README rằng VietQR thuộc MVP (theo doc Q8), tự khớp sao kê để giai đoạn sau
