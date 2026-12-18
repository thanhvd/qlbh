# Design

## Context

Hiện trạng VPS `vps-6b6213d7` (đã kiểm tra trực tiếp, chính là máy đang phát triển):

- Ubuntu 26.04, 8 CPU, 22 GB RAM, ~131 GB đĩa trống. Docker + Compose v5. User `thanhvd` đã ở nhóm `docker`.
- `nginx-proxy-manager` (compose tại `/home/ubuntu/projects/proxy`, thuộc user `ubuntu`) là container duy nhất publish 80/443/81. Mạng `proxy-net` (172.18.0.0/16).
- Các app khác (chotvia, aurora/kulux, leantime, divusoft, thiepcuoi, block-flow) đều theo một mẫu: container web gắn thêm `proxy-net`, DB và backend ở mạng riêng của app, không publish cổng; NPM trỏ `http://<tên-container>:<cổng>`, bật Websockets và Force SSL khi cần.
- Cổng 81 đã bị chặn từ Internet bởi `docker-user-firewall.service` (chuỗi DOCKER-USER); quản trị NPM qua `http://127.0.0.1:81` trên VPS.
- `infra/` hiện tại là bản nháp cho VPS riêng (xem proposal.md - Why). API đặt `trust proxy = 1` và dùng `req.ip` cho giới hạn đăng nhập theo IP; API không gọi dịch vụ ngoài nào.
- `git@github.com:thanhvd/qlbh.git` truy cập được bằng SSH key của `thanhvd`.

## Goals / Non-Goals

**Goals:**
- Chạy stack qlbh cạnh các app khác theo đúng mẫu sẵn có của VPS, không đụng tới cấu hình của người khác ngoài một Proxy Host + chứng chỉ trong NPM.
- Giữ IP client thật tới API qua 2 tầng proxy mà không sửa code API.
- Deploy lặp lại được bằng một lệnh, có quay lui.

**Non-Goals:**
- Giám sát (Uptime Kuma hay khác), cảnh báo đĩa, kéo backup về máy khác — để sau.
- Quản trị chung của VPS: ufw, fail2ban, DOCKER-USER, cập nhật hệ điều hành, cấu hình NPM ngoài Proxy Host của qlbh.
- CI/CD tự deploy, registry image.
- Nhập dữ liệu từ Google Sheet (làm qua màn hình Nhập dữ liệu sau khi app chạy).

## Decisions

### 1. NPM làm TLS, Caddy chỉ còn HTTP nội bộ

Caddyfile đổi site từ `{$DOMAIN}` sang `:80` và tắt `auto_https`. Caddy vẫn giữ mọi việc nó đang làm tốt: định tuyến `/api`, `/socket.io` vào `api:3000`, phục vụ SPA với `try_files`, cache `/assets` 1 năm, nén, header bảo mật (kể cả HSTS — trình duyệt nhận qua HTTPS của NPM nên vẫn có hiệu lực; NPM không bật HSTS để tránh trùng header).

- *Thay thế đã cân nhắc:* NPM trỏ thẳng `/api` tới container api và `/` tới một nginx tĩnh (custom locations như chotvia). Bỏ được Caddy nhưng chuyển logic định tuyến/cache vào cấu hình NPM nằm ngoài repo, khó tái tạo và review. Không chọn.
- *Thay thế:* API tự phục vụ SPA. Gộp được 1 container nhưng phải sửa code API và mất cache header đã tinh chỉnh. Không chọn.

### 2. Nối NPM bằng mạng `proxy-net`, không publish cổng

Service `web` (đổi tên từ `caddy`) gắn `proxy-net` (khai báo `external: true`) với alias mạng `qlbh-web`; NPM trỏ `http://qlbh-web:80`. Alias ổn định hơn tên container mặc định `qlbh-web-1` và không cần `container_name`.

Mạng của stack:

```
proxy-net (external) : web
app                  : web, api
db (internal: true)  : api, postgres, backup
```

`backup` chỉ ở `db` (bỏ push lên Uptime Kuma nên không cần ra ngoài). `api` ở `app` (không internal) để giữ khả năng gọi ra ngoài sau này; hiện chưa cần.

- *Thay thế:* publish `127.0.0.1:8080`. NPM chạy trong container không tới được loopback của host; publish `0.0.0.0` thì Docker mở cổng vượt ufw. Không chọn.

### 3. Giữ IP client thật qua NPM → Caddy → API

NPM (nginx) gửi `X-Forwarded-For: <XFF client gửi>, <IP client thật>`. Caddy:

- global `servers { trusted_proxies static {$TRUSTED_PROXIES}  trusted_proxies_strict }` — chỉ tin XFF khi request tới từ container trên `proxy-net`; `strict` đọc XFF từ phải sang trái, bỏ qua IP tin cậy, lấy IP đầu tiên không tin cậy → chính IP NPM đã nối vào, client không giả được.
- `TRUSTED_PROXIES` = dải `proxy-net` **trừ gateway**, do `deploy.sh` tính từ `docker network inspect proxy-net` và ghi vào `infra/.env` mỗi lần chạy (để mọi lệnh compose khác đọc được; compose bắt buộc biến này). Lý do (phát hiện khi kiểm tra thật): kết nối IPv6 tới VPS đi qua docker-proxy (userland) nên NPM thấy nguồn là gateway `172.18.0.1`; nếu tin cả /16 thì client IPv6 tự đặt `X-Forwarded-For` và né được giới hạn theo IP.
- trong `reverse_proxy` tới api: `header_up X-Forwarded-For {client_ip}` — API nhận đúng 1 IP, `trust proxy = 1` của API cho `req.ip` đúng IP client.

Nếu bỏ bước này: Caddy coi NPM là client → mọi người dùng chung IP của NPM → một người sai PIN 20 lần là cả cửa hàng bị 429.

- *Thay thế:* đổi API sang `trust proxy = 2` và để Caddy nối XFF. Phải sửa code + test API, và nếu ai đó truy cập web không qua NPM thì IP đếm sai. Không chọn.

### 4. Deploy từ bản clone riêng `~/qlbh-prod`

`git clone git@github.com:thanhvd/qlbh.git ~/qlbh-prod`, `infra/.env` (chmod 600) và `infra/backups/` nằm ở đó. `deploy.sh` giữ nguyên cơ chế (pull `--ff-only`, build, tag `:previous`, `up --wait`), thêm kiểm tra mạng `proxy-net` tồn tại trước khi `up` để báo lỗi rõ. Thư mục `~/projects/qlbh` để phát triển, không bị deploy kéo theo thay đổi chưa commit.

Tên project compose giữ `qlbh` → image `qlbh-api`, `qlbh-web`, volume `qlbh_pgdata`; không trùng app nào trên máy.

### 5. Proxy Host và chứng chỉ trong NPM

Tạo qua API NPM tại `http://127.0.0.1:81/api` (hoặc qua giao diện): chứng chỉ Let's Encrypt cho `qlbh.thanhvu.work` (email = email tài khoản NPM), Proxy Host `qlbh.thanhvu.work` → `http`/`qlbh-web`/`80`, `allow_websocket_upgrade`, `ssl_forced`, `http2_support`, `block_exploits`; không bật HSTS ở NPM (Caddy đã gửi). Tài khoản NPM do người vận hành nhập lúc chạy, MUST NOT ghi vào repo hay `.env`.

### 6. Bí mật trong `.env`

`POSTGRES_PASSWORD` (`openssl rand -hex 24`), `BACKUP_PASSPHRASE` (`openssl rand -base64 32`) sinh trên VPS. Passphrase phải được người dùng lưu vào trình quản lý mật khẩu — mất là không giải mã được backup. `ADMIN_PHONE`/`ADMIN_PIN` chỉ dùng cho seed; xoá `ADMIN_PIN` khỏi `.env` sau khi đổi PIN lần đầu. Bỏ `DOMAIN`, `BACKUP_PUSH_URL`, `DISK_PUSH_URL`, `DISK_LIMIT` khỏi `.env.example`. Dải tin cậy `TRUSTED_PROXIES` do `deploy.sh` tự ghi vào `.env`, không có trong `.env.example` (xem quyết định 3).

## Risks / Trade-offs

- [Dải `proxy-net` đổi nếu mạng bị tạo lại] → `deploy.sh` tính lại mỗi lần chạy; chạy lại deploy là đủ. Sai dải chỉ làm giới hạn IP kém đi (mọi người chung IP NPM), không làm app ngừng chạy.
- [Người dùng vào qua IPv6 (không có bản ghi AAAA nên hiếm)] → bị đếm chung một IP gateway; chấp nhận. Muốn đếm đúng cần bật IPv6 cho Docker — việc quản trị VPS, ngoài phạm vi.
- [Container của app khác trên `proxy-net` có thể tới `qlbh-web` và giả XFF] → chấp nhận: đó là app nội bộ cùng máy; API, DB không nằm trên `proxy-net`.
- [NPM thuộc user `ubuntu`; NPM khởi động lại hay bị xoá thì qlbh mất truy cập] → ngoài tầm kiểm soát của change; Proxy Host lưu trong dữ liệu NPM nên tồn tại qua khởi động lại.
- [Build trên VPS dùng chung tốn CPU/RAM vài phút, ảnh hưởng app khác] → máy dư tài nguyên (8 CPU/22 GB); chấp nhận.
- [Backup chỉ nằm trên cùng VPS] → mất VPS là mất cả backup. Ghi rõ trong `server-setup.md` cách kéo backup về máy khác; tự động hoá để sau.
- [Rollback không hoàn tác migration] → giữ như hiện tại, ghi trong tài liệu.
- [Deploy lần đầu với phiên bản Node 26 chưa từng build trên VPS] → build thử ở bước deploy; lỗi build không ảnh hưởng gì vì chưa có bản đang chạy.

## Migration Plan

Lần đầu (chưa có gì đang chạy nên không có gì để chuyển):

1. Sửa `infra/`, commit cùng phần nâng Node 26, push `main`.
2. Clone `~/qlbh-prod`, tạo `infra/.env`, chạy `./infra/deploy.sh`, chạy seed.
3. Tạo chứng chỉ + Proxy Host trong NPM; kiểm tra HTTPS, đăng nhập, realtime, IP đăng nhập sai được đếm đúng, không có cổng publish.
4. Chạy backup thủ công một lần và thử khôi phục `--test`.

Gỡ bỏ: `docker compose -p qlbh down` (giữ volume), xoá Proxy Host trong NPM. Quay lui bản app: `./infra/deploy.sh rollback`.

## Open Questions

- SĐT và PIN cho tài khoản admin đầu tiên (`ADMIN_PHONE`/`ADMIN_PIN`): hỏi người dùng lúc tạo `.env`.
