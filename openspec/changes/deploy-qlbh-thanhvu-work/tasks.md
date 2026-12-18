# Tasks

## 1. Cấu hình stack cho VPS dùng chung (repo)

- [x] 1.1 Sửa `infra/Caddyfile`: site `:80`, `auto_https off`, bỏ khối `status.`, thêm `servers { trusted_proxies static {$TRUSTED_PROXIES}  trusted_proxies_strict }` và `header_up X-Forwarded-For {client_ip}` cho `/api`, `/socket.io`; kiểm tra bằng `docker run --rm -v ./infra/Caddyfile:/etc/caddy/Caddyfile caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile`
- [x] 1.2 Sửa `infra/docker-compose.yml`: đổi service `caddy` → `web`, bỏ `ports` và biến `DOMAIN`, gắn `proxy-net` (external) với alias `qlbh-web`, mạng `app` (web, api) và `db` internal (api, postgres, backup), bỏ service `uptime-kuma`, volume `kuma_data`, biến `BACKUP_PUSH_URL`; truyền `TRUSTED_PROXIES` (bắt buộc) cho web; kiểm tra `docker compose -f infra/docker-compose.yml config` không lỗi (với `.env` mẫu) và không còn khoá `ports`
- [x] 1.3 Sửa `infra/deploy.sh`: kiểm tra mạng `proxy-net` tồn tại trước khi build/up (thiếu thì in hướng dẫn và thoát mã ≠ 0), tính `TRUSTED_PROXIES` = dải `proxy-net` trừ gateway, cập nhật chú thích thư mục mặc định `QLBH_DIR` thành `qlbh-prod`; kiểm tra `bash -n infra/deploy.sh` và `shellcheck` (nếu có)
- [x] 1.4 Sửa `infra/.env.example`: bỏ `DOMAIN`, `BACKUP_PUSH_URL`, `DISK_PUSH_URL`, `DISK_LIMIT`; không thêm biến dải tin cậy (deploy.sh tự tính); kiểm tra mọi biến `${...:?}` trong compose đều có trong file mẫu
- [x] 1.5 Xoá `infra/check-disk.sh` và phần push Uptime Kuma trong `infra/backup/backup.sh` (giữ ghi `last-status`); kiểm tra `grep -rn "uptime\|kuma\|PUSH_URL\|check-disk" infra README.md` không còn kết quả lỗi thời
- [x] 1.6 Viết lại `infra/server-setup.md` cho mô hình VPS dùng chung + NPM (yêu cầu `proxy-net`, clone `~/qlbh-prod`, tạo `.env`, deploy, seed, tạo chứng chỉ + Proxy Host trong NPM, sao lưu, khôi phục, kéo backup về máy khác, vận hành); cập nhật mục deploy trong `README.md` nếu có; kiểm tra mọi lệnh trong tài liệu khớp tên service/đường dẫn mới

## 2. Đưa code lên `main`

- [x] 2.1 Chạy `pnpm -r build` và `pnpm test` với Node 26 để chắc phần nâng Node 26 đang dở không làm hỏng build/test
- [x] 2.2 Commit phần nâng Node 26 (Dockerfile, CI, `package.json`, `README.md`, `.nvmrc`) và nhóm 1, push `origin/main`; kiểm tra `git status` sạch và `git log origin/main -1` là commit mới

## 3. Deploy lên VPS

- [x] 3.1 Clone `git@github.com:thanhvd/qlbh.git` vào `~/qlbh-prod`; kiểm tra `git -C ~/qlbh-prod log -1` trùng commit ở 2.2
- [ ] 3.2 Tạo `~/qlbh-prod/infra/.env` (chmod 600) với `POSTGRES_PASSWORD`, `BACKUP_PASSPHRASE` sinh ngẫu nhiên, `ADMIN_PHONE`/`ADMIN_PIN` do người dùng cung cấp; đưa `BACKUP_PASSPHRASE` cho người dùng lưu vào trình quản lý mật khẩu; kiểm tra `stat -c %a` = 600
- [x] 3.3 Chạy `./infra/deploy.sh` trong `~/qlbh-prod`; kiểm tra `docker compose -p qlbh ps` cả 4 service chạy, `api` healthy, và `docker ps --filter label=com.docker.compose.project=qlbh --format '{{.Ports}}'` không có cổng nào publish ra host
- [x] 3.4 Chạy seed `docker compose -f infra/docker-compose.yml exec api node prisma/seed.js`; kiểm tra từ một container trên `proxy-net` rằng `http://qlbh-web/api/auth/me` trả 401 và `http://qlbh-web/` trả `index.html`

## 4. Proxy Host trong NPM

- [x] 4.1 Xin chứng chỉ Let's Encrypt cho `qlbh.thanhvu.work` qua API NPM (`http://127.0.0.1:81/api`, tài khoản do người dùng nhập lúc chạy, không lưu lại); kiểm tra chứng chỉ có trong danh sách `GET /api/nginx/certificates` với ngày hết hạn ~90 ngày
- [x] 4.2 Tạo Proxy Host `qlbh.thanhvu.work` → `http://qlbh-web:80`, bật Websockets, Force SSL, HTTP/2, Block Common Exploits, gắn chứng chỉ 4.1, không bật HSTS ở NPM; kiểm tra `curl -I http://qlbh.thanhvu.work/` trả 301 sang HTTPS và `curl -I https://qlbh.thanhvu.work/` trả 200 với một header `Strict-Transport-Security`

## 5. Kiểm tra tích hợp trên môi trường thật

- [ ] 5.1 Kiểm tra định tuyến theo spec `hosting`: `/api/auth/me` → 401; `/orders` → 200 `index.html` `Cache-Control: no-cache`; một file `/assets/*` thật → `immutable`; `/assets/khong-co.js` → 404
- [ ] 5.2 Đăng nhập bằng tài khoản admin seed trên `https://qlbh.thanhvu.work`, đổi PIN, rồi xoá `ADMIN_PIN` khỏi `.env`; kiểm tra socket nâng cấp WebSocket (log API có kết nối socket, hoặc DevTools thấy `101 Switching Protocols`) và sửa dữ liệu ở tab này thì tab khác tự cập nhật
- [ ] 5.3 Kiểm tra IP client thật theo spec `auth`: đăng nhập sai một lần qua HTTPS, xem trong log API/bộ đếm rằng IP ghi nhận là IP public của máy gửi, không phải `172.18.x.x`; gửi kèm `X-Forwarded-For: 9.9.9.9` vẫn ghi đúng IP thật, kể cả khi vào qua IPv6 (nguồn là gateway `proxy-net`)
- [ ] 5.4 Chạy backup thủ công `docker compose -f infra/docker-compose.yml exec backup backup.sh`, rồi `./infra/restore.sh --test <file>`; kiểm tra có file `.sql.gz.gpg` mới, `last-status` báo thành công và lệnh thử khôi phục in số dòng các bảng
- [ ] 5.5 Thử quay lui: `./infra/deploy.sh rollback` hai lần (đi và về) sau một lần deploy lại; kiểm tra app vẫn chạy và trả 200 sau mỗi lần

## Workflow follow-up

- Archive change sau khi người dùng xác nhận app chạy ổn trên `https://qlbh.thanhvu.work`.
- Nhắc người dùng đổi mật khẩu NPM (đã lộ trong cuộc trò chuyện).
