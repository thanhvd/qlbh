# Tasks

## 1. Cấu hình: nhãn viết tắt và tên shop

- [x] 1.1 `apps/api/prisma/schema.prisma`: thêm `Shipper.shortLabel String?`, model `BillPrint`; tạo migration; kiểm chứng: `prisma migrate dev` chạy sạch trên DB seed
- [x] 1.2 `apps/api/src/config/config.controller.ts`: nhận `shortLabel` ở `POST /config/shippers`, trả 400 khi nhãn dùng (sau mặc định) trùng với người ship đang hoạt động khác; kiểm chứng: test jest (tạo "Tâm" trống nhãn khi đã có "Thành" → 400; nhập "Tm" → lưu được)
- [x] 1.3 Thêm `GET`/`PUT /config/shop` (admin, `name` trim, ≤ 60 ký tự, Setting khoá `shop`); kiểm chứng: test jest (entry gọi PUT → 403; lưu rồi đọc lại đúng tên)
- [x] 1.4 `packages/shared/src/api.ts` thêm `shortLabel` vào kiểu người ship; `apps/web/src/pages/Settings.tsx` thêm ô "Nhãn in bill" cho người ship và ô "Tên shop (FB Shop)"; kiểm chứng: sửa trên web, tải lại vẫn còn giá trị

## 2. Dữ liệu bill (hàm thuần)

- [x] 2.1 Tạo `packages/shared/src/bill.ts` với `shortLabelOf(shipper)` và `buildBills(...)` theo design §3 (thứ tự, "Ca 6h15"/"Chưa xếp ca", nhãn `T1.1`, "Tự lấy", Căn/Tòa "2601 – H2" hoặc chỉ "SA01", mỗi món một dòng "Bánh đúc ×2", ghi chú giữ xuống dòng); kiểm chứng: `packages/shared/src/bill.test.ts` với các ví dụ trong spec `delivery-bill` qua `pnpm --filter @qlbh/shared test`
- [x] 2.2 Thêm `billHash(bill)` (đặt ở `apps/api/src/bill/bill.controller.ts` vì sha256 dùng `crypto` của Node, test ở `bill.spec.ts`) (sha256 trên các trường in) và test: đổi trạng thái giao/thu không đổi hash, đổi SL hoặc nhãn ship thì đổi hash

## 3. PDF trên server

- [x] 3.1 Thêm `pdfkit` (+ `@types/pdfkit`) vào `apps/api/package.json`; chép Roboto TTF vào `apps/api/assets/fonts/`; kiểm chứng: `pnpm install` và build image `docker build -f infra/Dockerfile.api .` có file font trong `/app/assets/fonts`
- [x] 3.2 Tạo `apps/api/src/bill/bill.pdf.ts`: vẽ trang A4 2×5, viền nét đứt, đầu bill 15pt đậm gạch dưới, dòng "FB Shop: …" + "Mã: …" đậm, thân trái, vùng QR phải để trống, chân bill hai dòng, bill trống có dòng chấm cho ô dư; kiểm chứng: test jest tạo PDF cho 12 bill (tắt nén pdfkit trong test) → đếm `/Type /Page` ra 2 trang và file mở được; nội dung chữ đã kiểm ở test `buildBills` (font nhúng mã hoá glyph nên không dò chữ trong PDF)
- [x] 3.3 Tạo `apps/api/src/bill/bill.controller.ts` (`GET /prep/:date/bills.pdf?only=changed`, `@Roles('admin','entry')`), đọc đơn + phương án + người ship + tên shop, lọc `only=changed` theo `BillPrint`, upsert `BillPrint` sau khi tạo; đăng ký module trong `apps/api/src/app.module.ts`; kiểm chứng: test jest (ngày rỗng → 400 "Ngày này chưa có đơn"; in cả ngày rồi `only=changed` → 400 "Không có đơn mới hoặc đã sửa từ lần in trước"; thêm đơn → chỉ đơn đó; shipper → 403)
- [ ] 3.4 In thử một trang ra giấy A4 thật, so với mẫu bill doc §8 (cắt theo viền, chữ có dấu, cỡ chữ đầu bill); ghi kết quả vào PR

## 4. Soạn hàng

- [x] 4.1 `apps/web/src/pages/Prep.tsx`: nhóm danh sách giao theo `stop.trip` → người ship theo `priority` (tiêu đề "<tên> · lượt <shipperTrip>") → `seq`; dòng hiện `stop.label` đầy đủ và mã đơn; sửa `apps/api/src/prep/prep.controller.ts` nếu thứ tự lấy từ đó (lỗi #28); kiểm chứng: dữ liệu ngày 20/11 hiện Thành trước Lâm trong lượt 6h–6h15, nhãn "Thành (1.2)" (đã kiểm trên trình duyệt với ngày thử 05/01/2099 có 13 đơn vì DB dev chưa nhập dữ liệu 20/11)
- [x] 4.2 `Prep.tsx`: bỏ `Labels` và nút "In nhãn túi"; thêm "In bill" và "In bill mới/đã sửa" mở `/api/prep/:date/bills.pdf[?only=changed]` ở tab mới, vô hiệu khi không có đơn không huỷ, hiện thông báo lỗi 400 nếu có; kiểm chứng: bấm trên ngày có đơn mở PDF, ngày trống nút mờ

## 5. Kiểm tra tích hợp

- [x] 5.1 Chạy `openspec validate add-delivery-bill --strict`, `pnpm test`; trên dữ liệu thật một ngày: xếp ship, in bill cả ngày, thêm một đơn, in đơn mới/đã sửa ra đúng 1 bill + 9 bill trống; đóng issue #28 nếu chưa đóng (đã chạy trên ngày thử 05/01/2099: 12 đơn → 2 trang; thêm 1 đơn → 1 bill + 9 bill trống)
