# Đơn Phượng Tiểu Nhị — web app quản lý đơn hàng

Thay file Google Sheet "Đơn Phượng Tiểu Nhị": nhập đơn nhanh trên điện thoại, tự tính tiền/lãi theo bảng giá có lịch sử, tự xếp người ship, thu nợ, báo cáo. Tự host trên 1 VPS, không dùng dịch vụ SaaS ngoài.

## Chạy trên máy dev

Cần Node 22+, pnpm 9, Docker.

```bash
pnpm install
pnpm dev:db                                  # PostgreSQL 16 ở 127.0.0.1:55432
cp apps/api/.env.example apps/api/.env
pnpm --filter @qlbh/shared build
cd apps/api && npx prisma migrate deploy && npx ts-node prisma/seed.ts && cd ../..
pnpm dev:api                                 # http://localhost:3000/api  (Swagger: /api/docs)
pnpm dev:web                                 # http://localhost:5173
```

Đăng nhập lần đầu: SĐT `0900000000`, PIN `1234` (đổi trong `apps/api/.env` trước khi seed; đổi PIN trong Cấu hình → Đổi PIN).

Kiểm thử: `pnpm test` (shared: Vitest — giá theo ngày, trạng thái nợ, thuật toán xếp ship, tách tin nhắn; api: Jest — nhập CSV).

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `packages/shared` | Logic dùng chung web + API: `dispatch.ts` (xếp ship), `money.ts` (giá hiệu lực, tổng đơn), `debt.ts` (trạng thái/màu nợ), `text.ts` (tìm không dấu, chuẩn hoá tòa/phòng), `parse-message.ts` (dán tin Zalo), `vietqr.ts` (chuỗi VietQR + CRC, nội dung CK theo mã đơn), `api.ts` (kiểu dữ liệu response) |
| `apps/api` | NestJS 11 + Prisma 6 + PostgreSQL. Module: auth, catalog, customers, config, orders + debts, prep, bill (PDF bill giao hàng kèm QR VietQR, pdfkit + qrcode + font Roboto ở `apps/api/assets/fonts`), dispatch, reports (+ Excel), import, realtime (socket.io), audit |
| `apps/web` | React 19 + Vite + MUI 7 (DataGrid, Date Pickers) + TanStack Query. 11 màn hình, mobile-first |
| `infra` | Docker Compose production (Caddy HTTPS, api, postgres nội bộ, backup mã hoá, Uptime Kuma), `deploy.sh` / rollback / `restore.sh`, hướng dẫn `server-setup.md` |

## Triển khai VPS

Xem `infra/server-setup.md`. Tóm tắt:

```bash
cp infra/.env.example infra/.env && chmod 600 infra/.env    # điền DOMAIN, mật khẩu…
./infra/deploy.sh                                            # build + chạy, migration tự chạy
docker compose -f infra/docker-compose.yml exec api node prisma/seed.js
./infra/deploy.sh user@host            # các lần sau, từ laptop
./infra/deploy.sh user@host rollback   # quay lại bản trước
```

## Chuyển dữ liệu từ Google Sheet

Menu "Nhập từ Google Sheet" (admin): chọn CSV của BẢNG GIÁ, SỔ ĐƠN, THU NỢ → Đọc thử → duyệt bảng ghép món + gợi ý gộp khách → Nhập vào app → bảng đối chiếu doanh thu/lãi từng ngày (phải lệch 0đ). Chạy lại nhiều lần không tạo trùng (khoá đơn = ngày|ca|khách|tòa|phòng).

## Quyết định đã tự chốt (khác hoặc chi tiết hơn bản yêu cầu)

- **Câu hỏi mở mục 13**: lấy đúng "Đề xuất mặc định" cho cả 13 câu (lãi/ĐVT cố định; điều chỉnh ± cộng vào cả doanh thu và lãi; khách "Tự lấy" không vào xếp ship; điểm giao chưa khai báo = 20 phút, Xa; ghi đè tham số xếp ship theo ngày; tên + màu trung tính…).
- **Kiểu dữ liệu API**: dùng chung qua `packages/shared/src/api.ts` thay vì sinh client từ OpenAPI — cùng mục đích (web và API khớp kiểu), ít bước build hơn. Swagger vẫn có ở `/api/docs`.
- **Báo cáo** tính trong bộ nhớ trên các đơn của kỳ (< 2.000 đơn/tháng), không viết SQL riêng.
- **Xếp ship**: mỗi ngày 1 phương án (có số phiên bản). "Xếp lại" đưa về nháp, phải "Chốt & gửi" lại; kéo-thả giữ trạng thái để người ship thấy ngay. Đơn sửa tay được ghim (📌). Tỉ lệ "giữ nguyên kết quả tự động" hiện trên màn hình.
- **Xếp ship khớp công thức XẾP SHIP (ô A16)**: thứ tự giao tòa ít phút → mã tòa → ca → phòng; người ship xét theo ca *của từng đơn*; đơn chưa có ca chỉ giao cho người không giới hạn giờ (Thành); không ai nhận được → người ưu tiên số 1.
- **Nhân viên nhập đơn** sửa trạng thái giao/thu ở mọi ngày (thu nợ là việc của ngày sau), nhưng chỉ tạo/sửa nội dung đơn hôm nay + ngày mai và ngày chưa chốt sổ.
- **Đăng nhập**: chỉ SĐT + PIN (không Google) theo yêu cầu "không phụ thuộc dịch vụ ngoài". Sai 5 lần khoá 15 phút.
- **PWA**: có manifest (cài ra màn hình chính được); chưa có service worker/offline (giai đoạn 2). Mất mạng: báo rõ, form giữ nguyên dữ liệu.

## Đã kiểm chứng với Google Sheet thật (27/11/2026, chỉ đọc)

- **Xếp ship 20/11**: 23/23 điểm giao (17 có ca + 6 chưa xếp ca) đúng người, lượt, thứ tự, phút, lũy kế theo công thức XẾP SHIP — `packages/shared/src/dispatch-20-11.test.ts`. (Bản yêu cầu ghi 16/16 — dữ liệu ngày này đã được chuẩn hoá thêm sau đó.)
- **Nhập dữ liệu**: SỔ ĐƠN (430 dòng → 337 đơn), BẢNG GIÁ (46 dòng), THU NỢ (337 đơn) — doanh thu 21.507.650đ và lãi 9.109.600đ khớp 0đ cả 32 ngày; tổng còn nợ 2.006.750đ khớp ô "Tổng còn nợ"; nhập lại lần 2 không tạo trùng. Xuất Excel sổ đơn từ app cộng lại đúng các số này.
- Cần admin xem lại khi nhập thật: các món "Sope…" được đề xuất là giá Sỉ của món gốc riêng ("Xả tắc to"…) — sửa cột "Món gốc" nếu muốn ghép vào "Chân gà sả tắc"; "Ngô nếp ngày 21/11" có cột Áp dụng 20/11 nhưng tên ghi 21/11 (app lấy ngày trong tên); 2 dòng 03/11 "Cánh gà nướng" SL trống chỉ giữ phần điều chỉnh +70.000đ (đúng như sheet tính).

## Chưa làm

- Vuốt để đánh dấu đã giao/đã thu (hiện là nút bấm 44px). Đơn vị phụ "lạng". Nhiều địa chỉ cho một khách (hiện: địa chỉ mặc định + sửa riêng trên từng đơn).
- Playwright cho các luồng chính (đã chạy thử bằng tay qua trình duyệt headless: mở 10 màn hình, tạo đơn qua form, không lỗi console).
- Toàn bộ Giai đoạn 2 (khách tự đặt, thực đơn ngày, offline). QR VietQR trên bill thuộc MVP theo doc §13 Q8 và đã làm (Cài đặt → Tài khoản nhận chuyển khoản); tự khớp sao kê / webhook ngân hàng để giai đoạn sau — hiện đối soát tay: gõ mã đơn `PTN-…` ở Thu nợ, chọn Đã thu → Chuyển khoản.
- Còn lại từ code review (mức thấp): một số bản ghi audit (đổi trạng thái, xoá giá, ghép món/khách) ghi ngoài transaction; audit "cập nhật lại giá" chưa lưu giá cũ; chưa giới hạn đăng nhập theo IP (đã có khoá theo tài khoản, tăng dần 15′/30′/45′…); người ship gọi được `GET /config` (thấy danh sách người ship, ca, tòa).
