# Tasks

## 1. Dữ liệu và API khách (customers)

- [x] 1.1 `apps/api/prisma/schema.prisma`: thêm model `CustomerAddress` (`id`, `customerId` → `Customer`, `locationCode String`, `room String?`) và quan hệ `Customer.addresses`; `prisma migrate dev --name customer-addresses` tạo migration; `pnpm --filter @qlbh/api build` qua
- [x] 1.2 `packages/shared/src/api.ts`: `CustomerView.addresses: {id, locationCode, room}[]`; `pnpm --filter @qlbh/shared build` qua
- [x] 1.3 `apps/api/src/customers/customers.controller.ts`: `list()` include `addresses`; `customerView` trả `addresses`; `create`/`update` nhận `addresses` (DTO lồng có `@ValidateNested`), chuẩn hoá bằng `cleanAddress`, lỗi "Địa chỉ phụ cần có tòa", bỏ trùng, thay danh sách trong transaction cùng với ghi khách, audit ghi cả `addresses`; kiểm 4 scenario "Địa chỉ phụ của khách" và scenario "Khách có địa chỉ phụ" (test Jest `customers.spec.ts` thay cho `curl`)
- [x] 1.4 Cùng file, `merge()`: chuyển địa chỉ phụ không trùng của khách bị gộp sang khách giữ lại, xoá phần trùng, trong transaction hiện có; kiểm scenario "Ghép khách có địa chỉ phụ" và scenario cũ "Ghép hai khách" vẫn đúng (test Jest)
- [x] 1.5 `apps/web/src/pages/Customers.tsx`: trong hộp thoại khách thêm mục "Địa chỉ khác" (danh sách tòa + phòng, nút thêm/xoá, ô phòng dùng `splitRoomLocation` như form đơn), gửi `addresses` khi lưu; ô tìm ghép thêm tòa/phòng của `addresses` (`customerSearchText` trong shared, test Vitest)
- [x] 1.6 (#26) `merge()`: địa chỉ mặc định của khách bị gộp thành địa chỉ phụ của khách giữ lại (bỏ trùng; khách giữ lại chưa có địa chỉ thì lấy làm mặc định), ghi chú khác thì nối; test Jest
- [x] 1.7 (#25) `CustomerDto`/`UpdateCustomerDto` trim `name`; tên toàn khoảng trắng bị 400; test Jest qua `ValidationPipe`

## 2. Form đơn (orders)

- [x] 2.1 `apps/web/src/pages/OrderForm.tsx`: `filterOptions` ghép tòa/phòng của `c.addresses`; khi khách có `addresses`, hiện hàng `Chip` "tòa/phòng" (mặc định trước), bấm thì `setLocationCode`/`setRoom`; chip trùng tòa/phòng hiện tại được tô chọn; `pnpm --filter @qlbh/web build` qua

## 3. Đồng bộ tài liệu

- [x] 3.1 `README.md` bỏ "Nhiều địa chỉ cho một khách" khỏi mục "Chưa làm"; dòng §4 "Một khách có nhiều địa chỉ" trong `docs/requirements-vs-code.md` thành "Đúng"; `docs/known-issues.md` đánh dấu #25, #26 đã sửa; `pnpm test` toàn repo qua

## 4. Kiểm tay (cần người)

- [ ] 4.1 Trên trình duyệt: thêm H31/1203 cho một khách ở màn Khách hàng, tìm "1203" ra khách đó; trên form đơn chọn khách đó thấy hai nút địa chỉ, bấm "H31/1203" rồi lưu, mở sửa đơn thấy nút "H31/1203" đang chọn
