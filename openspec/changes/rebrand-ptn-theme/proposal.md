# Proposal

## Why

Webapp đang dùng màu mặc định (xanh than `#37474f`, teal `#00897b`) và icon là ô xám chữ "PTN", không giống chút nào với nhận diện của shop Phượng Tiểu Nhị (logo gà đỏ, nền kem, chữ đỏ đậm). Shop đã có logo và ảnh bìa chính thức, nên đây là lúc đưa app về đúng thương hiệu: nhân viên mở app thấy quen, icon trên màn hình chính dễ nhận ra.

## What Changes

- Bảng màu theme lấy từ logo/ảnh bìa (đo trung bình pixel): đỏ đậm `#9F0503` là màu chính, đỏ tươi `#E11D19` là sắc sáng, cam `#F78708` là màu phụ (chữ tối trên nền cam), nền kem `#FBF4E8`.
- AppBar nền kem, có logo và chữ đỏ (giống ảnh bìa), thay cho AppBar màu đặc. Màu đỏ thương hiệu chỉ dùng cho AppBar, nút chính và chữ nhấn.
- Màu theo nghiệp vụ giữ nguyên ý nghĩa: hồng/đỏ nhạt cho nhắc nợ, xanh lá cho đã thu, `error` cho lỗi. Màu thương hiệu không được làm lẫn với các màu này.
- Logo mới:
  - favicon và icon PWA: chỉ cắt phần linh vật gà trong vòng tròn, vì chữ không đọc được ở cỡ nhỏ;
  - màn đăng nhập và header Drawer: logo đầy đủ.
- `theme-color` (thanh trạng thái điện thoại) và `manifest.webmanifest` (màu, icon PNG 192/512) đổi theo thương hiệu.
- Biểu đồ trang Báo cáo bỏ màu xám/teal, dùng màu thương hiệu; sửa chú thích "Đường xanh".

## Capabilities

### New Capabilities
- `branding`: nhận diện thương hiệu trên webapp: logo ở đâu, icon cài app, bảng màu, và quy tắc giữ màu nghiệp vụ (nợ, đã thu, lỗi) tách biệt khỏi màu thương hiệu.

### Modified Capabilities
<!-- Không có: màu nhắc nợ trong `debts` giữ nguyên. -->

## Impact

- `apps/web/src/main.tsx` (palette, override AppBar), `apps/web/src/App.tsx` (logo trong Drawer/AppBar), `apps/web/src/pages/Login.tsx` (logo), `apps/web/src/pages/Reports.tsx` (màu biểu đồ, chú thích).
- `apps/web/index.html`, `apps/web/public/manifest.webmanifest`, `apps/web/public/icon.svg` (thay thế), thêm file ảnh logo và icon PNG vào `apps/web/public/`.
- Nguồn logo chỉ có 270×270 px: icon 512 px sẽ hơi mờ. Có file gốc độ phân giải cao thì thay sau, không phải sửa code.
- Không đổi API, DB hay dependency.
