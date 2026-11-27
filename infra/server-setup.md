# Cài đặt VPS lần đầu (Ubuntu 24.04)

Mọi thứ chạy trên 1 VPS bằng Docker Compose: `caddy` (HTTPS + web tĩnh), `api`, `postgres`, `backup`, `uptime-kuma`.
Không dùng dịch vụ ngoài trừ Let's Encrypt.

Ví dụ dưới đây: user `qlbh`, repo ở `/home/qlbh/qlbh`, tên miền `qlbh.example.com`.

## 1. User + SSH

Đăng nhập root lần đầu:

```bash
adduser qlbh
usermod -aG sudo qlbh
mkdir -p /home/qlbh/.ssh
cp ~/.ssh/authorized_keys /home/qlbh/.ssh/      # hoặc dán public key của bạn vào
chown -R qlbh:qlbh /home/qlbh/.ssh && chmod 700 /home/qlbh/.ssh && chmod 600 /home/qlbh/.ssh/authorized_keys
```

Mở cửa sổ SSH mới, kiểm tra `ssh qlbh@IP` và `sudo -v` chạy được, **rồi mới** khoá:

```bash
sudo tee /etc/ssh/sshd_config.d/99-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sudo systemctl restart ssh
```

## 2. Tường lửa, fail2ban, tự cập nhật bảo mật

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install ufw fail2ban unattended-upgrades git curl
sudo ufw default deny incoming
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443          # tcp + udp (HTTP/3)
sudo ufw enable
sudo systemctl enable --now fail2ban          # jail sshd bật sẵn trên Ubuntu
sudo dpkg-reconfigure -plow unattended-upgrades   # chọn Yes
```

Lưu ý: Docker tự mở cổng đã publish (chỉ 80/443 của caddy) bất kể ufw. Postgres không publish cổng nào.

## 3. Docker

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker qlbh      # đăng xuất/đăng nhập lại để có hiệu lực
```

Giữ log journald 14 ngày (log container đã giới hạn 10 MB × 14 file trong compose):

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nMaxRetentionSec=14day\n' | sudo tee /etc/systemd/journald.conf.d/retention.conf
sudo systemctl restart systemd-journald
```

## 4. DNS

Tạo 2 bản ghi A trỏ về IP VPS:

- `qlbh.example.com` → app
- `status.qlbh.example.com` → Uptime Kuma

Đợi `dig +short qlbh.example.com` trả đúng IP trước khi deploy (Caddy cần để lấy chứng chỉ).

## 5. Code + .env + deploy lần đầu

```bash
git clone <repo-url> ~/qlbh && cd ~/qlbh
cp infra/.env.example infra/.env && chmod 600 infra/.env
nano infra/.env        # điền DOMAIN, POSTGRES_PASSWORD, BACKUP_PASSPHRASE, ADMIN_PHONE, ADMIN_PIN
./infra/deploy.sh
```

Lưu `BACKUP_PASSPHRASE` vào trình quản lý mật khẩu — mất là không giải mã được backup.

Tạo admin + dữ liệu cấu hình ban đầu (chạy lại an toàn):

```bash
docker compose -f infra/docker-compose.yml exec api node prisma/seed.js
```

Mở `https://qlbh.example.com`, đăng nhập bằng ADMIN_PHONE/ADMIN_PIN, đổi PIN. Sau đó có thể xoá `ADMIN_PIN` khỏi `.env`.

Các lần sau, từ máy cá nhân: `./infra/deploy.sh qlbh@IP` (mặc định repo ở `~/qlbh`, đổi bằng `QLBH_DIR=...`).
Quay lui về bản trước: `./infra/deploy.sh qlbh@IP rollback` (không hoàn tác migration DB).

## 6. Uptime Kuma (`https://status.qlbh.example.com`)

Lần đầu mở sẽ tạo tài khoản admin — làm ngay sau deploy. Thêm kênh thông báo (Telegram/email) rồi tạo monitor:

| Monitor | Loại | Cấu hình |
|---|---|---|
| App | HTTP(s) | `https://qlbh.example.com/`, mỗi 60 giây |
| API | HTTP(s) | `https://qlbh.example.com/api/auth/me`, mỗi 60 giây, mã chấp nhận `401` |
| Chứng chỉ | (trong monitor App) | bật "Certificate Expiry Notification" (báo trước 14/7 ngày) |
| Sao lưu | Push | Heartbeat interval `90000` giây (~25 giờ). Copy URL push, đổi host thành `http://uptime-kuma:3001` rồi ghi vào `BACKUP_PUSH_URL` trong `.env`, chạy lại `./infra/deploy.sh` |
| Ổ đĩa | Push | Heartbeat interval `600` giây. Ghi URL push (giữ `https://status...`) vào `DISK_PUSH_URL`, rồi thêm cron dưới đây |

Cron trên host cho ổ đĩa (`crontab -e`):

```
*/5 * * * * /home/qlbh/qlbh/infra/check-disk.sh
```

Thử: `./infra/check-disk.sh` → monitor "Ổ đĩa" xanh. Thử backup: `docker compose -f infra/docker-compose.yml exec backup backup.sh` → monitor "Sao lưu" xanh.
Backup lỗi sẽ push `down`; không chạy (container chết) thì quá 25 giờ không có heartbeat → cũng báo.
Trạng thái lần chạy gần nhất: `cat infra/backups/last-status`.

## 7. Sao lưu

- Hằng đêm 2h (theo `BACKUP_CRON`): `pg_dump | gzip | gpg --symmetric AES256` → `infra/backups/qlbh-YYYYMMDD-HHMM.sql.gz.gpg`, giữ 30 bản mới nhất.
- Kéo về máy ở nhà (mô hình pull: VPS không cần quyền vào máy nhà). Trên máy nhà, `crontab -e`:

  ```
  30 3 * * * rsync -a qlbh@IP:qlbh/infra/backups/ ~/qlbh-backups/
  ```

  Không dùng `--delete` để máy nhà giữ lâu hơn 30 ngày. Dọn bản cũ ở nhà khi cần.
- Giải mã thủ công trên máy bất kỳ: `gpg -d qlbh-....sql.gz.gpg | gunzip > dump.sql`.

## 8. Khôi phục

- Thật (GHI ĐÈ dữ liệu, có hỏi xác nhận; tự backup trạng thái hiện tại trước):
  `./infra/restore.sh qlbh-20261127-0200.sql.gz.gpg`
- File backup phải nằm trong `infra/backups/` (copy từ máy nhà lên bằng `scp` nếu cần).

### Kiểm tra khôi phục hằng tháng (ngày 1 mỗi tháng, ~5 phút)

1. `ls -t infra/backups/*.gpg | head -1` lấy bản mới nhất.
2. `./infra/restore.sh --test <file>` — nạp vào DB tạm `qlbh_restore_test`, in số dòng từng bảng, rồi xoá DB tạm.
3. So số dòng `Order`, `Customer` với app (xấp xỉ là được). Ghi ngày kiểm tra vào sổ.
4. Thử giải mã 1 file ở máy nhà bằng passphrase trong trình quản lý mật khẩu.

## 9. Ghi chú vận hành

- Log: `docker compose -f infra/docker-compose.yml logs -f api` (giữ tối đa 10 MB × 14 file mỗi container).
- Postgres chỉ ở mạng nội bộ `db` (internal), không có cổng ra ngoài. Truy cập: `docker compose -f infra/docker-compose.yml exec postgres psql -U qlbh`.
- Cập nhật hệ điều hành: unattended-upgrades lo bản vá bảo mật; khởi động lại khi `/var/run/reboot-required` xuất hiện (container tự chạy lại nhờ `restart: unless-stopped`).
