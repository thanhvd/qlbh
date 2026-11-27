#!/usr/bin/env bash
# Cron trên host (mỗi 5 phút): báo dung lượng ổ / lên Uptime Kuma (push monitor).
#   */5 * * * * /home/qlbh/qlbh/infra/check-disk.sh
# Đọc DISK_PUSH_URL (và DISK_LIMIT, mặc định 80) từ infra/.env.
set -euo pipefail
env_file="$(dirname "$0")/.env"
get() { grep -E "^$1=" "$env_file" | tail -n1 | cut -d= -f2- || true; }
url=$(get DISK_PUSH_URL)
limit=$(get DISK_LIMIT); limit=${limit:-80}
[[ -n $url ]] || { echo "Thiếu DISK_PUSH_URL trong $env_file" >&2; exit 1; }

used=$(df -P / | awk 'NR==2 {sub("%", "", $5); print $5}')
status=up
if ((used > limit)); then status=down; fi
curl -fsS -m 10 -o /dev/null "${url}?status=${status}&msg=disk-${used}pct"
