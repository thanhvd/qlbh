#!/usr/bin/env bash
# Khôi phục bản sao lưu (chạy trên VPS, trong thư mục repo).
#   ./infra/restore.sh qlbh-20261127-0200.sql.gz.gpg          # GHI ĐÈ database thật (hỏi xác nhận)
#   ./infra/restore.sh --test qlbh-20261127-0200.sql.gz.gpg   # nạp vào DB tạm qlbh_restore_test rồi xoá (kiểm tra hằng tháng)
# File phải nằm trong infra/backups/.
set -euo pipefail
cd "$(dirname "$0")"
compose() { docker compose -f docker-compose.yml "$@"; }

test_mode=false
if [[ ${1:-} == --test ]]; then test_mode=true; shift; fi
[[ $# -eq 1 ]] || { sed -n '2,5p' "$0"; exit 1; }
file=$(basename "$1")
[[ -f backups/$file ]] || { echo "Không thấy infra/backups/$file" >&2; exit 1; }

if $test_mode; then
  compose exec -T backup restore-db.sh "$file" qlbh_restore_test
  compose exec -T backup psql -d postgres -c "DROP DATABASE qlbh_restore_test"
  echo "Kiểm tra khôi phục OK."
  exit 0
fi

echo "CẢNH BÁO: toàn bộ dữ liệu hiện tại trong database qlbh sẽ bị XOÁ và thay bằng $file."
read -r -p "Gõ 'khoi phuc' để tiếp tục: " answer
[[ $answer == "khoi phuc" ]] || { echo "Đã huỷ."; exit 1; }

# Sao lưu trạng thái hiện tại trước, phòng khi chọn nhầm file.
compose exec -T backup backup.sh
compose stop api
compose exec -T backup restore-db.sh "$file" qlbh
compose start api
echo "Xong. API đã chạy lại."
