# Tasks

## 1. Ảnh logo và icon

- [x] 1.1 Chép logo gốc (270×270 PNG) vào `apps/web/public/logo.png`; kiểm tra `sips -g pixelWidth -g pixelHeight apps/web/public/logo.png` ra 270×270
- [x] 1.2 Cắt vùng vuông quanh vòng tròn linh vật (khoảng x 44–226, y 4–186; chỉnh tay đến khi không dính chữ "Phượng" và không mất mào/bát) bằng `sips --cropOffset` thành `apps/web/public/mascot.png`; kiểm tra bằng mắt: đủ cả vòng tròn, không có chữ
- [x] 1.3 Tạo `apps/web/public/icon-192.png` và `icon-512.png` từ `mascot.png` bằng `sips -z`; kiểm tra kích thước bằng `sips -g pixelWidth`
- [x] 1.4 Xoá `apps/web/public/icon.svg`; kiểm tra `grep -rn "icon.svg" apps/web` không còn chỗ tham chiếu (sau khi xong nhóm 2)

## 2. Theme và khai báo app

- [x] 2.1 Sửa palette trong `apps/web/src/main.tsx`: `primary { main '#9F0503', light '#E11D19' }`, `secondary { main '#F78708' }`, `background { default '#FBF4E8', paper '#FFFFFF' }`; thêm override `MuiAppBar` nền trắng, chữ `primary.main`, viền dưới mảnh và bóng nhẹ; kiểm tra `pnpm --filter @qlbh/web build` không lỗi
- [x] 2.2 Sửa `apps/web/index.html`: `theme-color` `#FFFFFF`, favicon `/mascot.png` (`type="image/png"`), thêm `apple-touch-icon` `/icon-192.png`; kiểm tra mở dev server thấy favicon là linh vật gà
- [x] 2.3 Sửa `apps/web/public/manifest.webmanifest`: `theme_color` `#FFFFFF`, `background_color` `#FBF4E8`, `icons` là `icon-192.png` và `icon-512.png` (`type image/png`, `purpose any`); kiểm tra `python3 -m json.tool` parse được, và tab Application > Manifest của DevTools không báo lỗi icon

## 3. Logo trong giao diện

- [x] 3.1 `apps/web/src/App.tsx`: thêm logo linh vật cao khoảng 32 px bên trái tiêu đề AppBar, và logo đầy đủ (rộng khoảng 120 px, `alt="Phượng Tiểu Nhị"`) ở đầu Drawer thay cho dòng chữ; kiểm tra trên viewport 375 px: AppBar không vỡ dòng, Drawer có logo
- [x] 3.2 `apps/web/src/pages/Login.tsx`: thay `Typography` tiêu đề bằng logo đầy đủ (rộng khoảng 160 px, `alt="Phượng Tiểu Nhị"`, căn giữa); kiểm tra đăng xuất rồi xem màn đăng nhập có logo phía trên ô số điện thoại

## 4. Biểu đồ Báo cáo

- [x] 4.1 `apps/web/src/pages/Reports.tsx` `DayChart`: lấy màu qua `useTheme()`, cột dùng `secondary.main`, đường lãi dùng `primary.main`; đổi chú thích thành "Cột cam: doanh thu · Đường đỏ: lãi"; kiểm tra `grep -n "#90a4ae\|#00897b" apps/web/src` không còn kết quả, và trang Báo cáo hiện màu đúng như chú thích

## 5. Kiểm tra tổng thể

- [x] 5.1 Chạy `pnpm -r build` và `pnpm test`, cả hai phải pass
- [x] 5.2 Mở lần lượt Đơn hàng, Công nợ, Điều phối, Báo cáo trên viewport 375 px. Kiểm tra theo spec `branding`: nút chính đỏ chữ trắng, nền kem, AppBar sáng có logo, dòng nhắc nợ vẫn hồng/đỏ nhạt, nút thu tiền vẫn xanh lá, toast lỗi vẫn màu lỗi mặc định
