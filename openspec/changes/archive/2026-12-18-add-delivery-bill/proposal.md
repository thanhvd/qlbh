# Proposal: Bill giao hàng A4

## Why

Doc yêu cầu (§3 MVP, §7 ②, §8 "In bill giao hàng", §12) đòi in bill giao hàng A4 theo mẫu đã dùng thật từ 08/12/2026, thay việc ghi tay lên túi hàng. Hiện chỉ có "In nhãn túi" do trình duyệt in, không theo mẫu (không mã đơn, không nhãn viết tắt người ship, không chân bill, không bill trống), sắp theo id người ship và không in lại được phần đơn mới (docs/requirements-vs-code.md §7 ②, §8 bill; khoảng trống #2, #3).

## What Changes

- Capability mới `delivery-bill`: PDF bill tạo trên server (không gọi dịch vụ ngoài), A4 dọc, 10 bill/trang (2 cột × 5 hàng), viền nét đứt, ô dư in bill trống; bố cục đầu bill / dòng FB Shop + mã đơn / thân / chân đúng mẫu doc; sắp theo người ship rồi lượt.đơn; in cả ngày hoặc chỉ đơn mới/đã sửa từ lần in trước.
- Người ship có nhãn viết tắt in bill (T, P, L): mặc định chữ cái đầu tên in hoa, khai báo nhãn riêng khi trùng chữ đầu.
- Cài đặt tên shop in ở dòng "FB Shop: …".
- Soạn hàng: nút "In bill" và "In bill mới/đã sửa" thay "In nhãn túi"; danh sách giao nhóm theo lượt ship → người ship (theo ưu tiên, kèm lượt riêng của người đó) → thứ tự giao, nhãn đầy đủ "Thành (1.2)" và mã đơn. **BREAKING** (giao diện): bỏ "In nhãn túi".
- Vùng QR bên phải thân bill để trống cho `add-vietqr-payment` điền.

## Capabilities

### New Capabilities

- `delivery-bill`: tạo PDF bill giao hàng theo ngày từ kết quả xếp ship, bố cục bill, bill trống, in lại phần thay đổi.

### Modified Capabilities

- `config`: người ship có nhãn viết tắt in bill; cài đặt tên shop in trên bill.
- `prep`: danh sách giao nhóm theo lượt → người ship → thứ tự với nhãn đầy đủ và mã đơn; nút in bill thay in nhãn túi.

## Impact

- Phụ thuộc `add-order-code` (mã đơn trên bill).
- API: module mới `apps/api/src/bill/` (endpoint PDF), `apps/api/src/config/config.controller.ts` (nhãn viết tắt, tên shop), `apps/api/src/prep/prep.controller.ts`.
- DB: `apps/api/prisma/schema.prisma` (`Shipper.shortLabel`, bảng ghi lần in bill theo đơn), migration.
- Dependency mới ở `apps/api`: thư viện tạo PDF (pdfkit); font Roboto TTF đóng gói trong repo.
- Web: `apps/web/src/pages/Prep.tsx` (bỏ `Labels`, thêm nút in bill, nhóm lại danh sách giao), `apps/web/src/pages/Settings.tsx` (nhãn viết tắt, tên shop).
- Shared: `packages/shared/src/api.ts` (kiểu người ship có `shortLabel`).
- Liên quan #28: yêu cầu nhóm danh sách giao mới ở `prep` giải quyết đúng lỗi #28; làm change này thì đóng #28 (hoặc bỏ phần trùng nếu #28 đã sửa trước).
