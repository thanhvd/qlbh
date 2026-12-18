# Proposal

## Why

Doc §5 "Đơn vị tính và số lượng lẻ": "Có thể khai báo đơn vị phụ (1 lạng = 0,1 kg) để nhập "3 lạng" và lưu 0,3 kg." Code chưa có (docs/requirements-vs-code.md §5, "Chưa làm"; README mục "Chưa làm"): món bán theo kg (giò, chả, khoai) hiện phải tự đổi lạng ra kg khi nhập đơn.

## What Changes

- Món có thể khai báo một đơn vị phụ: tên (vd "lạng") và hệ số quy đổi ra đơn vị chính (vd 0,1 — 1 lạng = 0,1 kg). Admin khai báo ở màn Danh sách món.
- Form nhập đơn cho chọn nhập số lượng theo đơn vị phụ; số lượng được quy đổi và lưu theo đơn vị chính ("3 lạng" → 0,3 kg). Dòng đơn, Soạn hàng, Báo cáo vẫn hiển thị theo đơn vị chính như hiện nay.
- API đơn hàng không đổi: vẫn nhận và trả số lượng theo đơn vị chính.

Ngoài phạm vi: nhận "lạng" trong ô dán tin Zalo; nhiều đơn vị phụ cho một món.

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `catalog`: thêm khai báo đơn vị phụ cho món.
- `orders`: thêm nhập số lượng theo đơn vị phụ trên form đơn.

## Impact

- Prisma: `Product` thêm `subUnit String?`, `subUnitFactor Decimal? @db.Decimal(10,3)` (migration mới).
- API: `apps/api/src/catalog/catalog.controller.ts`, `catalog.service.ts` (DTO, kiểm tra, trả về trong danh sách món).
- Shared: `packages/shared/src/api.ts` (`ProductView`), hàm quy đổi trong `packages/shared/src/money.ts`.
- Web: `apps/web/src/pages/Products.tsx` (khai báo), `apps/web/src/pages/OrderForm.tsx` (nhập theo đơn vị phụ).
- Không liên quan issue #1–#29.
