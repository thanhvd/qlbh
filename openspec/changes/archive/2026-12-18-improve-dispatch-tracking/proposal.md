# Proposal

## Why

Doc yêu cầu §8 ("Sửa tay và chốt") đòi "ghi lại kết quả tự động và kết quả cuối để đo tỉ lệ trùng và chỉnh tham số về sau", và §8 ("Kiểm thử chấp nhận") đòi "app phải cho kết quả giống hệt công thức hiện tại ở XẾP SHIP với mọi ngày đã có dữ liệu". Hiện mỗi điểm giao chỉ lưu người ship tự động (`autoShipperId`) và `matchRate` của phương án đang có: không lưu thứ tự/nhãn tự động, mỗi lần lưu thay hết điểm giao nên không còn phiên bản cũ hay kết quả lúc chốt; kiểm thử dữ liệu thật mới có ngày 20/11 (xem `docs/requirements-vs-code.md` §8).

## What Changes

- Mỗi điểm giao lưu thêm nhãn do thuật toán gán ở lần xếp tự động (người ship + lượt.đơn, ví dụ "Thành (1.2)").
- Mỗi lần lưu phương án (xếp tự động hoặc sửa tay) và mỗi lần "Chốt & gửi" lưu một bản chụp danh sách điểm giao kèm phiên bản, thời điểm, người thao tác; admin xem được lịch sử theo ngày.
- API thống kê tỉ lệ trùng giữa kết quả tự động và kết quả cuối (lúc chốt) theo khoảng ngày: trùng người ship và trùng nhãn.
- Bộ kiểm thử chấp nhận chạy thuật toán trên dữ liệu thật của mọi ngày đã có (21/10 → 11/12/2026, đọc từ bản sao Google Sheet) và so với kết quả công thức XẾP SHIP.
- So số phòng như công thức sheet (số nguyên đầu tiên trong chuỗi, bằng nhau giữ thứ tự nhập) để khớp mọi ngày.
- Sửa các lỗi xếp ship #17 (chốt khi chưa xếp → 400), #18 (ghi đè tham số theo ngày lưu riêng), #19 (`/mine` không lộ bản nháp), #20 (bỏ ghim đơn ghim cho người nghỉ/không nhận ca), #21 ("Giao muộn hơn" ở vị trí cuối).
- Sửa spec `reports` "Báo cáo theo người ship" cho khớp code (tính từ điểm giao hiện tại từ PR #41).

## Capabilities

### New Capabilities

(không có)

### Modified Capabilities

- `dispatch`: lưu nhãn tự động; lịch sử phiên bản và kết quả lúc chốt; thống kê tỉ lệ trùng; yêu cầu khớp công thức XẾP SHIP trên mọi ngày có dữ liệu; so phòng như sheet; ghi đè tham số theo ngày; chốt/bỏ ghim khi chưa xếp; đơn ghim cho người nghỉ; no-op khi không đổi vị trí; `/mine` khi nháp.
- `reports`: "Báo cáo theo người ship" mô tả đúng cách tính hiện tại.

## Impact

- DB: thêm cột `DispatchStop.autoLabel`, `DispatchPlan.overrides`, bảng mới `DispatchSnapshot` (migration Prisma).
- API: `apps/api/src/dispatch/dispatch.controller.ts` (ghi bản chụp trong `run`/`finalize`, `GET /dispatch/:date/history`, `GET /dispatch/match-stats`).
- Shared: `packages/shared/src/api.ts` (kiểu `autoLabel`, kiểu lịch sử/thống kê); test mới `packages/shared/src/dispatch-real-days.test.ts` + dữ liệu mẫu từ sheet thật.
- Thuật toán: chỉ đổi cách so số phòng (`packages/shared/src/dispatch.ts`); web: hộp thoại "Xếp lại" và nút "Giao muộn hơn ↓" (`apps/web/src/pages/Dispatch.tsx`).
- Đóng #17, #18, #19, #20, #21. Liên quan #23 (bản chụp không thay audit).
