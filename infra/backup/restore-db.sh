#!/usr/bin/env bash
# Chạy TRONG container backup (gọi qua infra/restore.sh).
# restore-db.sh <file .sql.gz.gpg trong /backups> <tên database đích>
# Xoá và tạo lại database đích, rồi nạp bản sao lưu.
set -euo pipefail
file=/backups/$(basename "$1")
db=$2
[[ -f $file ]] || { echo "Không thấy $file" >&2; exit 1; }
export GNUPGHOME=/tmp/gnupg
install -d -m 700 "$GNUPGHOME"

psql -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE IF EXISTS \"$db\" WITH (FORCE)" -c "CREATE DATABASE \"$db\""
gpg --batch --pinentry-mode loopback --passphrase-fd 3 -d "$file" 3<<<"$BACKUP_PASSPHRASE" \
  | gunzip \
  | psql -q -v ON_ERROR_STOP=1 -d "$db" >/dev/null
echo "Đã khôi phục $(basename "$file") vào database \"$db\"."
psql -q -d "$db" -c ANALYZE -c "SELECT relname AS bang, n_live_tup AS so_dong FROM pg_stat_user_tables ORDER BY relname"
