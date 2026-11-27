#!/usr/bin/env bash
# Chạy crond; cron không kế thừa biến môi trường nên lưu ra file cho backup.sh đọc.
set -euo pipefail
: "${BACKUP_PASSPHRASE:?thiếu BACKUP_PASSPHRASE}"
(umask 077 && export -p > /etc/backup.env)
echo "${BACKUP_CRON:-0 2 * * *} /usr/local/bin/backup.sh >> /proc/1/fd/1 2>&1" > /etc/crontabs/root
echo "backup: lịch '${BACKUP_CRON:-0 2 * * *}' (TZ=${TZ:-UTC})"
exec crond -f -l 8
