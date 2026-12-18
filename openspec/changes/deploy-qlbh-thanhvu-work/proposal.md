# Proposal

## Why

App chưa chạy ở môi trường thật. Tên miền `qlbh.thanhvu.work` đã có bản ghi DNS A trỏ về VPS `15.235.167.42`, nhưng VPS này dùng chung với nhiều app khác và cổng 80/443 đã thuộc về Nginx Proxy Manager (NPM, container `nginx-proxy-manager` trên mạng docker `proxy-net`). Bản nháp `infra/` lại giả định một VPS riêng: Caddy chiếm 80/443 tự xin chứng chỉ, kèm Uptime Kuma, ufw, fail2ban — deploy nguyên trạng sẽ lỗi vì không bind được cổng, và đi ngược cách các app khác trên máy đang chạy.

## What Changes

- Đưa app ra ngoài qua NPM: NPM giữ TLS (Let's Encrypt) cho `qlbh.thanhvu.work`, chuyển tiếp vào container web của qlbh bằng tên container trên mạng `proxy-net`. Stack qlbh **không publish cổng nào** ra host.
- Caddy trong image web chỉ còn phục vụ HTTP nội bộ: SPA tĩnh, chuyển `/api` và `/socket.io` vào API. Bỏ tự xin chứng chỉ và subdomain `status.`.
- Giữ IP client thật qua 2 tầng proxy (NPM → Caddy → API) để giới hạn đăng nhập sai theo IP vẫn đúng: Caddy chỉ tin `X-Forwarded-For` từ dải mạng của NPM và gửi sang API đúng một IP client.
- **BREAKING** (chỉ với bản nháp `infra/`, chưa từng chạy thật): bỏ service `uptime-kuma`, bỏ cổng 80/443 của caddy, bỏ biến/hướng dẫn chỉ dành cho VPS riêng (ufw, fail2ban, cài Docker, `check-disk.sh` cron). `docker-compose.yml` cần mạng external `proxy-net` có sẵn.
- `deploy.sh` vẫn build ngay trên VPS và giữ bản trước để quay lui; chạy từ một bản clone riêng chỉ để deploy (`~/qlbh-prod`), tách khỏi thư mục đang phát triển.
- Viết lại `infra/server-setup.md` cho mô hình VPS dùng chung + NPM: chuẩn bị `.env`, deploy lần đầu, seed admin, tạo Proxy Host trong NPM, sao lưu và khôi phục.
- Deploy thật lên `https://qlbh.thanhvu.work`: clone, tạo `.env` với bí mật sinh ngẫu nhiên, deploy, seed, tạo Proxy Host + chứng chỉ trong NPM, kiểm tra đăng nhập và realtime.

## Capabilities

### New Capabilities
- `hosting`: cách app được phục vụ ở môi trường thật — HTTPS tại tên miền qua reverse proxy dùng chung, định tuyến SPA/API/WebSocket, không lộ cổng nội bộ, sao lưu DB định kỳ có mã hoá, deploy có quay lui.

### Modified Capabilities
- `auth`: thêm yêu cầu IP client thật được giữ qua chuỗi 2 tầng proxy (NPM → Caddy → API) và client không giả được; yêu cầu "Giới hạn đăng nhập sai theo IP" hiện có giữ nguyên (API vẫn tin đúng 1 hop).

## Impact

- `infra/Caddyfile`, `infra/docker-compose.yml`, `infra/deploy.sh`, `infra/.env.example`, `infra/server-setup.md`. Không đổi code API/web (API vẫn `trust proxy = 1`).
- VPS: thêm stack docker compose `qlbh` (web, api, postgres, backup), một Proxy Host và một chứng chỉ Let's Encrypt trong NPM. Không đụng các app khác, ufw hay luật DOCKER-USER (cổng 81 đã được chặn sẵn).
- Phải commit + push phần nâng Node 26 đang dở (Dockerfile, CI, `package.json`, `.nvmrc`) trước khi deploy vì `deploy.sh` build theo `origin/main`.
