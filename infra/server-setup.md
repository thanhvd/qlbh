# Triển khai trên VPS dùng chung (sau Nginx Proxy Manager)

Production: `https://qlbh.thanhvu.work` trên VPS `15.235.167.42` (dùng chung với app khác).

```
Internet --> Nginx Proxy Manager :443 (TLS Let's Encrypt, Websockets)
               |  mạng docker proxy-net
               v
             web (Caddy, HTTP :80, alias qlbh-web) --/api, /socket.io--> api:3000
               |  /  --> SPA tĩnh                                         |
                                               postgres:16 <--------------+  (mạng db, internal)
                                               backup (pg_dump + gpg hằng đêm)
```

- Stack `qlbh` **không publish cổng nào**. Chỉ `web` gắn vào `proxy-net`; `api` ở mạng `app`; `postgres`, `backup` ở mạng `db` (internal).
- TLS, chuyển hướng HTTP→HTTPS do NPM lo. Caddy lo định tuyến, cache, header bảo mật (kể cả HSTS).
- Caddy chỉ tin `X-Forwarded-For` từ container trên `proxy-net` **trừ gateway của mạng** (kết nối IPv6 qua docker-proxy tới NPM mang IP gateway; tin nó thì client giả được IP) và gửi sang API đúng một IP client → giới hạn đăng nhập sai theo IP đếm đúng IP người dùng. Danh sách dải tin cậy (`TRUSTED_PROXIES`) do `deploy.sh` tự tính từ `docker network inspect proxy-net` mỗi lần chạy — vì vậy luôn chạy `up` qua `deploy.sh`.
- Ngoài phạm vi repo: NPM (compose của user `ubuntu`), ufw, luật DOCKER-USER (cổng 81 chỉ mở cho IP tin cậy), cập nhật hệ điều hành.

## 1. Yêu cầu

- User deploy ở nhóm `docker` (`sudo usermod -aG docker <user>`, đăng nhập lại).
- Mạng `proxy-net` có sẵn: `docker network ls | grep proxy-net`.
- SSH key của user deploy đọc được `git@github.com:thanhvd/qlbh.git`.
- Bản ghi DNS A `qlbh.thanhvu.work` → IP VPS (`dig +short qlbh.thanhvu.work`).

## 2. Clone + .env

Bản clone **chỉ để deploy**, tách khỏi thư mục phát triển (`deploy.sh` chạy `git pull --ff-only` trên `main`).

```bash
git clone git@github.com:thanhvd/qlbh.git ~/qlbh-prod && cd ~/qlbh-prod
cp infra/.env.example infra/.env && chmod 600 infra/.env
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" infra/.env
sed -i "s|^BACKUP_PASSPHRASE=.*|BACKUP_PASSPHRASE=$(openssl rand -base64 32)|" infra/.env
nano infra/.env        # ADMIN_PHONE, ADMIN_PIN (4–6 số)
```

Lưu `BACKUP_PASSPHRASE` vào trình quản lý mật khẩu — mất là không giải mã được backup.

## 3. Deploy lần đầu + tạo admin

```bash
./infra/deploy.sh
docker compose -f infra/docker-compose.yml exec api node prisma/seed.js   # chạy lại an toàn
```

Kiểm tra nội bộ (trước khi có Proxy Host):

```bash
docker run --rm --network proxy-net curlimages/curl -s -o /dev/null -w '%{http_code}\n' http://qlbh-web/api/auth/me   # 401
docker ps --filter label=com.docker.compose.project=qlbh --format '{{.Names}} {{.Ports}}'                           # không có cổng host
```

## 4. Proxy Host trong Nginx Proxy Manager

Giao diện NPM: `http://127.0.0.1:81` trên VPS (từ máy khác: `ssh -L 8181:127.0.0.1:81 <user>@<IP>` rồi mở `http://localhost:8181`).

1. **SSL Certificates → Add → Let's Encrypt**: domain `qlbh.thanhvu.work`, đồng ý điều khoản.
2. **Hosts → Proxy Hosts → Add**:
   - Details: domain `qlbh.thanhvu.work`, scheme `http`, forward host `qlbh-web`, port `80`, bật **Websockets Support** (bắt buộc cho realtime `/socket.io`) và **Block Common Exploits**.
   - SSL: chọn chứng chỉ ở bước 1, bật **Force SSL** và **HTTP/2**. **Không** bật HSTS (Caddy đã gửi header này).

Kiểm tra:

```bash
curl -sI http://qlbh.thanhvu.work/ | head -3          # 301 -> https
curl -sI https://qlbh.thanhvu.work/ | grep -i strict  # đúng 1 dòng Strict-Transport-Security
curl -s -o /dev/null -w '%{http_code}\n' https://qlbh.thanhvu.work/api/auth/me   # 401
```

Mở `https://qlbh.thanhvu.work`, đăng nhập bằng `ADMIN_PHONE`/`ADMIN_PIN`, đổi PIN, rồi xoá dòng `ADMIN_PIN` khỏi `infra/.env`.

## 5. Các lần deploy sau, quay lui

```bash
cd ~/qlbh-prod && ./infra/deploy.sh            # pull main, build, giữ bản trước, up --wait
./infra/deploy.sh rollback                     # đổi bản hiện tại <-> bản trước (chạy lại = trở về)
```

Rollback **không** hoàn tác migration DB. Build lỗi thì bản đang chạy giữ nguyên.

## 6. Sao lưu

- Hằng đêm 2h (theo `BACKUP_CRON`): `pg_dump | gzip | gpg --symmetric AES256` → `infra/backups/qlbh-YYYYMMDD-HHMM.sql.gz.gpg`, giữ 30 bản mới nhất.
- Chạy tay: `docker compose -f infra/docker-compose.yml exec backup backup.sh`. Kết quả lần gần nhất: `cat infra/backups/last-status`.
- Backup chỉ nằm trên VPS này. Nên kéo về máy khác (mô hình pull, VPS không cần quyền vào máy nhà). Trên máy nhà, `crontab -e`:

  ```
  30 3 * * * rsync -a <user>@<IP>:qlbh-prod/infra/backups/ ~/qlbh-backups/
  ```

  Không dùng `--delete` để máy nhà giữ lâu hơn 30 ngày.
- Giải mã thủ công: `gpg -d qlbh-....sql.gz.gpg | gunzip > dump.sql`.

## 7. Khôi phục

- Thật (GHI ĐÈ dữ liệu, có hỏi xác nhận; tự backup trạng thái hiện tại trước): `./infra/restore.sh qlbh-20261127-0200.sql.gz.gpg`
- Thử (nạp vào DB tạm `qlbh_restore_test`, in số dòng từng bảng, xoá DB tạm): `./infra/restore.sh --test <file>`
- File phải nằm trong `infra/backups/`.

Kiểm tra hằng tháng (~5 phút): chạy `--test` với bản mới nhất (`ls -t infra/backups/*.gpg | head -1`), so số dòng `Order`, `Customer` với app, thử giải mã 1 file ở máy nhà bằng passphrase trong trình quản lý mật khẩu.

## 8. Vận hành

- Log: `docker compose -f infra/docker-compose.yml logs -f api` (tối đa 10 MB × 14 file mỗi container).
- Postgres: `docker compose -f infra/docker-compose.yml exec postgres psql -U qlbh`.
- Mạng `proxy-net` bị tạo lại (đổi dải): chạy lại `./infra/deploy.sh` để tính lại dải tin cậy. Sai dải không làm app ngừng, chỉ làm mọi người dùng bị đếm chung IP của NPM.
- Gỡ: `docker compose -f infra/docker-compose.yml down` (giữ volume dữ liệu), xoá Proxy Host trong NPM.
