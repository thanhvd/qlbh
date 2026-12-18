# Proposal

## Why

Doc §4 (bảng customers) ghi "địa chỉ mặc định (tòa, phòng)" và "Một khách có thể có nhiều địa chỉ"; §6 ghi "Một đơn = một khách, một ngày, một ca, một địa chỉ" và chọn khách thì tự điền tòa, phòng. Code chỉ có một địa chỉ mặc định trên khách và sửa riêng trên từng đơn (docs/requirements-vs-code.md §4 "Chưa làm"; README mục "Chưa làm"), nên khách hay nhận hàng ở hai nơi (nhà mình, nhà bố mẹ, công ty) phải gõ lại địa chỉ mỗi lần.

## What Changes

- Khách có thêm danh sách địa chỉ phụ (tòa, phòng) bên cạnh địa chỉ mặc định hiện có. Màn Khách hàng thêm/xoá địa chỉ phụ; API khách trả và nhận `addresses`.
- Tìm khách (màn Khách hàng và ô chọn khách trên form đơn) khớp cả tòa/phòng của địa chỉ phụ.
- Form đơn: chọn khách vẫn tự điền địa chỉ mặc định như doc §6; khách có địa chỉ phụ thì hiện các địa chỉ dạng nút để chọn nhanh. Đơn vẫn lưu một tòa/phòng như hiện nay.
- Ghép khách: địa chỉ phụ và địa chỉ mặc định của khách bị gộp thành địa chỉ phụ của khách giữ lại (bỏ trùng), ghi chú khác thì nối thêm — sửa luôn #26.
- Tạo/sửa khách cắt khoảng trắng hai đầu tên như form đơn — sửa luôn #25.

Ngoài phạm vi: tự thêm địa chỉ mới của đơn vào danh sách của khách; đổi địa chỉ mặc định bằng một nút.

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `customers`: thêm địa chỉ phụ; danh sách khách trả `addresses`; tìm khách khớp mọi địa chỉ; ghép khách giữ địa chỉ và ghi chú của khách bị gộp; trim tên khách.
- `orders`: form đơn cho chọn địa chỉ của khách.

## Impact

- Prisma: bảng mới `CustomerAddress (id, customerId, locationCode, room)` (migration mới).
- API: `apps/api/src/customers/customers.controller.ts` (list/create/update/merge, `customerView`, dùng lại `cleanAddress`).
- Shared: `packages/shared/src/api.ts` (`CustomerView.addresses`).
- Web: `apps/web/src/pages/Customers.tsx` (quản lý địa chỉ phụ, tìm), `apps/web/src/pages/OrderForm.tsx` (lọc gợi ý, nút chọn địa chỉ).
- Không đổi đơn hàng, xếp ship, soạn hàng (vẫn dùng tòa/phòng trên đơn).
- Sửa #25 (trim tên khi tạo khách) và #26 (ghép khách mất tòa/phòng/ghi chú) trong cùng change vì cùng file.
