# Design: Bill giao hàng A4

## Context

Soạn hàng (`apps/web/src/pages/Prep.tsx`) đang in "nhãn túi" bằng `window.print()` (component `Labels`). Phương án xếp ship lưu từng điểm giao có `trip` (lượt chung của ngày), `shipperTrip` (lượt riêng của người ship), `seq`, `label` ("Thành (1.2)"). API chưa có thư viện PDF; `exceljs` là thư viện xuất file duy nhất. Doc §11/§12 cấm gọi dịch vụ, font hay CDN bên ngoài. Mã đơn đến từ `add-order-code`.

## Goals / Non-Goals

**Goals:** PDF đúng mẫu doc §8, tạo trên server; nội dung bill tính bằng hàm thuần để test; in lại phần thay đổi.

**Non-Goals:** QR và dòng tài khoản ngân hàng dưới QR (thuộc `add-vietqr-payment`, change này chỉ chừa vùng); chỉnh mẫu bill qua giao diện; in theo từng người ship riêng.

## Decisions

1. **pdfkit** trong `apps/api` để vẽ PDF.
   - Bỏ: Chromium/Playwright render HTML (nặng, thêm trình duyệt vào image); dịch vụ PDF ngoài (doc cấm).
2. **Font Roboto TTF đóng gói** ở `apps/api/assets/fonts/` (Regular, Bold, BoldItalic — bản v2.138, giấy phép Apache 2.0 kèm file LICENSE), nạp bằng đường dẫn tuyệt đối từ `__dirname`. Font hệ thống của image alpine không có đủ dấu tiếng Việt.
3. **Dữ liệu bill là hàm thuần** `buildBills({ orders, stops, shippers })` (tên shop truyền thẳng cho phần vẽ PDF, không nằm trong nội dung bill nên đổi tên shop không làm đơn thành "đã sửa") trong `packages/shared/src/bill.ts` → danh sách `BillData` đã sắp thứ tự (ưu tiên người ship → `shipperTrip` → `seq` → chưa xếp ship theo ca/tòa/phòng → "Tự lấy"), có `slotText`, `shipLabel` (`shortLabel` + `shipperTrip.seq`), `code`, `items`, `customer`, `place`, `total`, `note`. `billHash` (sha256) ở `apps/api/src/bill/bill.controller.ts` vì dùng `crypto` của Node. Phần vẽ PDF (`apps/api/src/bill/bill.pdf.ts`) chỉ đặt chữ vào ô.
4. **Lưới cố định**: A4 dọc 595×842pt, lề 8mm, 2 cột × 5 hàng ô bằng nhau, viền nét đứt 0,5pt màu đen. Trong ô: đầu bill 15pt đậm + gạch dưới 1,5pt; thân trái ~60% bề rộng, vùng QR phải ~40%. Nội dung quá dài: giảm cỡ chữ thân tới 8pt, rồi gộp các món cuối thành "… +N món", rồi cắt dòng cuối bằng "…" để không tràn sang ô khác.
5. **Ghi lần in**: bảng `BillPrint { orderId @id, hash String, printedAt DateTime }`. `hash` = sha256 của JSON các trường in trên bill (không gồm trạng thái giao/thu). Mỗi lần tạo PDF (cả hai chế độ) upsert `hash` của các đơn được in. `only=changed` lọc đơn không có `BillPrint` hoặc `hash` khác. Endpoint là `GET` để mở PDF bằng tab mới; việc ghi `BillPrint` là tác dụng phụ chấp nhận được (in lại cùng nội dung không đổi kết quả).
6. **Nhãn viết tắt**: cột `Shipper.shortLabel String?`; giá trị dùng = `shortLabel?.trim() || name.trim()[0].toLocaleUpperCase('vi')`. Kiểm tra trùng giữa người ship đang hoạt động khi lưu (`config.controller.ts`). Seed hiện có (Thành, Lâm, Phượng) ra T, L, P nên không cần sửa seed.
7. **Tên shop**: `Setting` khoá `shop` = `{ name }`, endpoint riêng `GET/PUT /api/config/shop` (admin) để không đụng response `GET /api/config`.
8. **Nhóm danh sách giao ở Soạn hàng**: nhóm theo `stop.trip`, trong lượt sắp người ship theo `priority` của cấu hình, tiêu đề "<tên> · lượt <shipperTrip>", dòng hiện `stop.label` đầy đủ. Đây cũng là sửa lỗi #28.

## Risks / Trade-offs

- [Thêm dependency pdfkit] → bắt buộc vì doc đòi PDF tạo trên server; pdfkit thuần JS, không cần binary hệ thống.
- [GET có ghi `BillPrint`] → trình duyệt/prefetch có thể gọi lại; hậu quả chỉ là một lần in được coi là "đã in", nút "In bill" cả ngày vẫn in đủ.
- [Bố cục khác chút so với bill mẫu đã dùng] → task in thử ra giấy, so với mẫu doc trước khi chốt.

## Migration Plan

Migration thêm `Shipper.shortLabel` (nullable) và bảng `BillPrint`; không cần backfill. Quay lại: bỏ cột và bảng, khôi phục nút "In nhãn túi" từ git.
