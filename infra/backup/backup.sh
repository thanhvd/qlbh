#!/usr/bin/env bash
# pg_dump -> gzip -> gpg (AES256, passphrase) -> /backups/qlbh-YYYYMMDD-HHMM.sql.gz.gpg
# Giữ 30 bản mới nhất. Ghi /backups/last-status; báo Uptime Kuma (push) nếu có BACKUP_PUSH_URL.
# Chạy tay: docker compose exec backup backup.sh
set -euo pipefail
# shellcheck disable=SC1091
[[ -f /etc/backup.env ]] && source /etc/backup.env

dir=/backups
keep=${BACKUP_KEEP:-30}
out="$dir/qlbh-$(date +%Y%m%d-%H%M).sql.gz.gpg"
export GNUPGHOME=/tmp/gnupg
install -d -m 700 "$GNUPGHOME"

push() { # $1 = up|down, $2 = thông điệp ASCII, không dấu cách
  [[ -n ${BACKUP_PUSH_URL:-} ]] || return 0
  wget -q -O /dev/null -T 10 "${BACKUP_PUSH_URL}?status=$1&msg=$2" || true
}

fail() {
  rm -f "$out.tmp"
  echo "FAIL $(date -Iseconds) $1" | tee "$dir/last-status" >&2
  push down FAIL
  exit 1
}
trap 'fail "lỗi dòng $LINENO"' ERR

pg_dump --no-owner --no-privileges \
  | gzip -9 \
  | gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 \
      --symmetric --cipher-algo AES256 -o "$out.tmp" 3<<<"$BACKUP_PASSPHRASE"
mv "$out.tmp" "$out"

# Xoá bản cũ, giữ $keep bản mới nhất.
# shellcheck disable=SC2012
ls -1t "$dir"/qlbh-*.sql.gz.gpg | tail -n +"$((keep + 1))" | xargs -r rm -f --

size=$(du -h "$out" | cut -f1)
echo "OK $(date -Iseconds) $(basename "$out") $size" | tee "$dir/last-status"
push up "OK-$size"
