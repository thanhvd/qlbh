# Design

## Context

Xem proposal.md (Why). Hiện trạng:

- Theme MUI tạo một chỗ duy nhất ở `apps/web/src/main.tsx`: `primary #37474f`, `secondary #00897b`, `background #f5f5f5`. Đa số component lấy màu qua theme (`color="primary"`, `primary.main`).
- Mã màu viết cứng còn lại: `DEBT_BG` (`components.tsx`, màu nghiệp vụ, giữ nguyên), biểu đồ `Reports.tsx` (`#90a4ae`, `#00897b`, chú thích "Đường xanh"), nền dòng lỗi ở `Import.tsx` (`#ffebee`, giữ nguyên).
- `index.html` và `manifest.webmanifest` khai báo `theme-color #37474f` và chỉ có một icon `icon.svg` (ô xám chữ "PTN").
- Nguồn ảnh: logo 270×270 PNG nền kem `#FBF4E8`, ảnh bìa 1200×356 JPG. Trên máy không có PIL hay ImageMagick, chỉ có `sips` có sẵn của macOS.

Bảng màu đo từ pixel (trung bình theo nhóm màu, logo / ảnh bìa):

```
 đỏ đậm (chữ)   #9F0503 / #9D0604  -> primary.main
 đỏ tươi (mào)  #E11D19 / #D01E11  -> primary.light
 cam            #F78708 / #EE8C18  -> secondary.main
 vàng           #FDB608 / #F8C52B  -> (không map, xem Non-Goals)
 kem            #FBF4E8 / #FDEFDC  -> background.default
```

## Goals / Non-Goals

**Goals:**
- Đổi palette ở một chỗ (`createTheme`), để mọi component dùng `primary`/`secondary` tự đổi màu theo.
- Logo và icon là file tĩnh trong `public/`, không thêm bước build nào.

**Non-Goals:**
- Không thêm font chữ cho giống wordmark: logo dạng ảnh đã có chữ.
- Không làm dark mode.
- Không đổi màu `warning`/`success`/`error`/`info`: giữ mặc định MUI để màu nghiệp vụ không lẫn với màu thương hiệu.
- Không dùng ảnh bìa trong app: ảnh bìa ngang 1200 px không hợp với màn hình điện thoại. Chỉ dùng nó làm nguồn để đo màu.

## Decisions

### 1. AppBar nền trắng, chữ đỏ (thay vì AppBar đỏ đặc)
Override `MuiAppBar` trong theme: `backgroundColor` = `background.paper` (trắng), chữ `primary.main`, viền dưới mảnh và bóng nhẹ. Bản đầu dùng nền kem, nhưng khi xem thực tế thì header lẫn vào thân trang cùng màu kem, nên đổi sang trắng. Header trắng cùng Drawer trắng tạo thành một khung bao quanh nội dung kem. Đặt logo linh vật cao khoảng 32 px bên trái tiêu đề.
- Vì sao: giống ảnh bìa (nền kem, chữ đỏ). Màu đỏ chỉ còn ở nút chính, chip đang chọn và chữ nhấn, nên ít lẫn với dòng nhắc nợ đỏ nhạt và toast lỗi.
- Đã cân nhắc: AppBar đỏ `#9F0503` chữ trắng. Nhìn đậm hơn, nhưng đỏ phủ khắp màn hình và đọc như đang báo lỗi.

### 2. Palette
```
primary:    { main: '#9F0503', light: '#E11D19' }   // contrastText trắng ~8.5:1
secondary:  { main: '#F78708' }                     // MUI tự chọn chữ tối (trắng chỉ 2.5:1)
background: { default: '#FBF4E8', paper: '#FFFFFF' }
```
`paper` giữ trắng để Card/Paper nổi lên trên nền kem. `secondary` hiện gần như không component nào dùng; đổi màu chỉ để thống nhất.

### 3. Ảnh: chép nguồn vào repo, cắt và đổi cỡ bằng `sips`
- `public/logo.png`: logo đầy đủ 270×270, dùng ở màn đăng nhập (khoảng 160 px) và đầu Drawer (khoảng 120 px). Nền kem đã được đổi thành trong suốt (giữ nguyên phần trắng của thân gà), để logo không hiện thành ô vuông kem trên thẻ trắng. Làm bằng script Python stdlib chạy một lần, script không commit.
- `public/mascot.png`: cắt hình vuông quanh vòng tròn linh vật (khoảng x 44–226, y 4–186, vùng chữ bắt đầu từ y khoảng 180). Dùng làm favicon và logo nhỏ trên AppBar.
- `public/icon-192.png`, `public/icon-512.png`: từ `mascot.png`, đặt trên nền kem.
- Xoá `public/icon.svg`. `index.html` trỏ favicon sang `mascot.png` và `apple-touch-icon` sang `icon-192.png`.
- Vì sao dùng `sips`: có sẵn trên macOS, không phải cài thêm gì. File ảnh được commit thẳng, không cần script.
- Đã cân nhắc: vẽ lại linh vật thành SVG. Sắc nét ở mọi cỡ, nhưng tốn công và dễ lệch so với logo gốc.

### 4. Biểu đồ Reports
Cột doanh thu dùng cam `secondary.main`, đường lãi dùng `primary.main`, lấy qua `useTheme()` thay vì viết cứng mã màu. Chú thích đổi thành "Cột cam: doanh thu · Đường đỏ: lãi".

### 5. `theme-color` và manifest
`theme-color` = `#FFFFFF` (khớp AppBar trắng). `manifest.background_color` = `#FBF4E8` (màn khởi động), `theme_color` = `#FFFFFF`. Thêm icon PNG 192/512 với `purpose: "any"`.

## Risks / Trade-offs

- [Nguồn logo 270 px, phóng lên 512 px sẽ mờ] → Chấp nhận. Có file gốc ≥1024 px thì chỉ cần thay file PNG, giữ nguyên tên, không sửa code.
- [Icon maskable: Android cắt icon thành hình tròn hoặc squircle và có thể cắt mất mào gà] → Không khai báo `maskable`. Nếu sau này cần thì thêm bản có lề an toàn 20%.
- [Chip `primary` đỏ đậm khi đang chọn, ví dụ "Chưa thu", vẫn có thể bị đọc thành cảnh báo] → AppBar kem đã giảm bớt màu đỏ trên màn hình. Nhờ nhân viên dùng thử một ngày rồi xem lại.
- [Service worker/PWA cache icon cũ] → Đổi tên file (`icon.svg` sang `icon-*.png`) nên trình duyệt sẽ tải bản mới. Trên điện thoại có thể phải gỡ app và cài lại để thấy icon mới.

## Migration Plan

Chỉ có thay đổi frontend tĩnh, deploy như bình thường. Nếu cần quay lui thì revert commit.
