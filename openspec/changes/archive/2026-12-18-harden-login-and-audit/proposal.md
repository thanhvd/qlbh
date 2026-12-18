# Proposal

## Why

Doc yêu cầu §11 (Bảo mật, Truy vết) và §4 đòi: "giới hạn số lần đăng nhập sai", "ghi lịch sử mọi sửa/xoá đơn, giá, trạng thái thu tiền và nhắc nợ; xoá là xoá mềm", và "không xoá cứng món/khách đã có đơn, chỉ ẩn". Code hiện chỉ khoá theo từng tài khoản (một máy dò lần lượt nhiều SĐT không bị chặn), "cập nhật lại giá" không lưu đơn giá cũ của dòng đơn, còn xoá mức giá, ghép món và ghép khách xoá cứng bản ghi nên mất dấu vết (xem `docs/requirements-vs-code.md` §2, §4, §11).

## What Changes

- Thêm giới hạn đăng nhập sai theo địa chỉ IP, chạy song song với khoá theo tài khoản đang có.
- "Cập nhật lại giá các đơn đã tạo" ghi nhật ký kèm đơn giá và lãi/ĐVT cũ của từng dòng đơn bị đổi.
- Xoá mức giá thành xoá mềm: mức giá bị ẩn khỏi lịch sử giá, tra giá và kiểm tra trùng, nhưng vẫn còn trong DB.
- Ghép món: món bị ghép và mức giá trùng ngày của nó bị xoá mềm thay vì xoá cứng; nhật ký ghép ghi thêm danh sách dòng đơn đã chuyển.
- Ghép khách: khách bị gộp bị xoá mềm thay vì xoá cứng; nhật ký ghép ghi thêm danh sách đơn đã chuyển.
- Sửa kèm các lỗi cùng chủ đề đăng nhập/truy vết: #5 admin đặt PIN mới thì mở khoá tài khoản và đăng xuất mọi máy; #14 tài khoản đang khoá nhận cùng thông báo với sai PIN (không lộ SĐT); #16 socket kiểm tra lại phiên mỗi phút và ngắt khi phiên hết hạn/bị xoá/người dùng bị tắt; #22 xoá tòa chuẩn hoá mã và ghi nhật ký; #23 "Xếp lại" ghi nhật ký; #24 lưu người dùng phát sự kiện `config`.
- Ngoài phạm vi: #15 quyền đọc của người ship, #27 màn hình xem nhật ký (đã đóng theo doc).

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `auth`: thêm giới hạn đăng nhập sai theo IP; tài khoản đang khoá nhận cùng thông báo với sai PIN; admin đặt PIN mới thì mở khoá.
- `audit`: nhật ký "cập nhật lại giá" có giá cũ; nhật ký ghép món/ghép khách có danh sách bản ghi đã chuyển; ghi thêm xoá tòa và "Xếp lại"; xoá giá, ghép khách ghi trong transaction.
- `config`: xoá tòa chuẩn hoá mã và ghi nhật ký; đặt PIN mới xoá bộ đếm khoá và mọi phiên; lưu người dùng phát `config`.
- `realtime`: kiểm tra lại phiên socket mỗi phút; lưu người dùng phát `config`; web làm mới danh sách người dùng khi nhận `config`.
- `dispatch`: "Xếp lại" ghi nhật ký.
- `catalog`: xoá mức giá và ghép món dùng xoá mềm.
- `customers`: ghép khách dùng xoá mềm khách bị gộp.

## Impact

- DB (Prisma): thêm cột `deletedAt` cho `Price`, `Product`, `Customer`; ràng buộc duy nhất của `Price` chỉ áp cho mức giá chưa xoá (migration SQL tay).
- API: `apps/api/src/auth/auth.controller.ts`, `apps/api/src/config/config.controller.ts`, `apps/api/src/common/events.gateway.ts`, `apps/api/src/dispatch/dispatch.controller.ts`, `apps/api/src/main.ts` (trust proxy), `apps/api/src/catalog/catalog.service.ts`, `apps/api/src/customers/customers.controller.ts`, `apps/api/src/orders/orders.service.ts`, `apps/api/src/import/import.controller.ts`, `apps/api/src/reports/reports.controller.ts` (lọc bản ghi đã xoá mềm).
- Web: chỉ thêm khoá truy vấn `users` vào chủ đề `config` (`apps/web/src/api.ts`). Không thêm thư viện.
- Issue: #37; sửa kèm #5, #14, #16, #22, #23, #24; liên quan #26.
