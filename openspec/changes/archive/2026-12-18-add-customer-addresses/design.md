# Design

## Context

`Customer` có `locationCode`, `room` (địa chỉ mặc định); `Order` chép tòa/phòng lúc tạo và sửa được riêng (`cleanAddress` chuẩn hoá cho cả hai). Web tải toàn bộ khách một lần (`GET /api/customers`) và lọc trên máy; form đơn điền địa chỉ trong `pickCustomer`.

## Goals / Non-Goals

**Goals:** lưu nhiều địa chỉ cho một khách, chọn nhanh trên form đơn, tìm theo mọi địa chỉ.

**Non-Goals:** đổi cách lưu địa chỉ trên đơn; tự học địa chỉ từ đơn; nhãn địa chỉ ("nhà", "công ty") — doc không nêu.

## Decisions

1. **Giữ địa chỉ mặc định trên `Customer`, thêm bảng `CustomerAddress` cho địa chỉ phụ** (`id`, `customerId` FK, `locationCode`, `room`; bỏ trùng ở API vì `room` null không chặn được bằng unique của Postgres). Thay thế đã cân nhắc: dời mọi địa chỉ sang bảng mới kèm cờ `isDefault` — phải sửa đơn, import, ghép khách, tìm khách và mọi chỗ đọc `customer.locationCode`; nhiều thay đổi mà doc không đòi.
2. **API thay cả danh sách** (`addresses` trong POST/PATCH): `deleteMany` + `createMany` trong một transaction với cập nhật khách. Không làm CRUD riêng cho từng địa chỉ — màn Khách hàng luôn lưu cả form.
3. **Kiểm tra dùng lại `cleanAddress`**, thêm "Địa chỉ phụ cần có tòa"; bỏ trùng sau chuẩn hoá (so cặp tòa|phòng, gồm cả địa chỉ mặc định).
4. **Danh sách khách** dùng `include: { addresses: true }`; `customerView` trả `addresses` (mặc định `[]`).
5. **Form đơn**: `filterOptions` ghép thêm tòa/phòng của `c.addresses`; dưới ô khách hiện `Chip` cho [mặc định, ...addresses] khi `addresses.length > 0`; chip đang chọn = chip trùng tòa/phòng hiện tại trên form.
6. **Ghép khách** (gồm #26): trong transaction hiện có, tạo cho khách giữ lại các địa chỉ phụ mới từ địa chỉ mặc định (nếu có tòa) và địa chỉ phụ của khách bị gộp, bỏ phần trùng với mọi địa chỉ của khách giữ lại; địa chỉ phụ cũ của khách bị gộp xoá theo khách (`onDelete: Cascade`). Khách giữ lại chưa có địa chỉ mặc định thì lấy địa chỉ mặc định của khách bị gộp (giống SĐT). Ghi chú của khách bị gộp khác ghi chú khách giữ lại thì nối bằng "; ".
7. **Trim tên** (#25): `@Transform` trim `name` trong DTO tạo/sửa trước `@MinLength(1)`, nên tên toàn khoảng trắng bị 400.

## Risks / Trade-offs

- [Danh sách khách nặng hơn] → vài trăm khách, mỗi khách vài địa chỉ; không đáng kể.
- [Xoá tòa trong Cấu hình khi địa chỉ phụ còn dùng mã đó] → giống địa chỉ mặc định hiện nay (không ràng buộc FK); không đổi trong change này.

## Migration Plan

Migration tạo bảng mới, không chuyển dữ liệu. Rollback = xoá bảng.
