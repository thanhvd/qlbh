#!/usr/bin/env bash
# Triển khai / quay lui. Chạy trên VPS trong thư mục repo, hoặc từ máy cá nhân qua SSH:
#   ./infra/deploy.sh                    # git pull, build, giữ bản trước để quay lui, up -d
#   ./infra/deploy.sh rollback           # đổi chỗ bản hiện tại <-> bản trước (chạy lại = quay về)
#   ./infra/deploy.sh user@host [rollback]   # như trên nhưng chạy trên VPS qua SSH
# Thư mục repo trên VPS (bản clone chỉ để deploy, khi dùng SSH): QLBH_DIR, mặc định ~/qlbh-prod.
# Lưu ý: rollback KHÔNG hoàn tác migration database.
set -euo pipefail

if [[ $# -gt 0 && $1 != rollback ]]; then
  host=$1; shift
  # shellcheck disable=SC2029  # cố ý mở rộng biến phía máy cá nhân
  exec ssh -t "$host" "cd ${QLBH_DIR:-qlbh-prod} && ./infra/deploy.sh $*"
fi

cd "$(dirname "$0")"
[[ -f .env ]] || { echo "Thiếu infra/.env (copy từ .env.example)" >&2; exit 1; }
compose() { docker compose -f docker-compose.yml "$@"; }
images=(qlbh-api qlbh-web)
has() { docker image inspect "$1" >/dev/null 2>&1; }

# Stack chạy sau Nginx Proxy Manager: cần mạng docker `proxy-net` của NPM có sẵn.
docker network inspect proxy-net >/dev/null 2>&1 || {
  echo "Thiếu mạng docker 'proxy-net' (mạng của Nginx Proxy Manager). Xem infra/server-setup.md." >&2
  exit 1
}
# Caddy chỉ tin X-Forwarded-For từ container trên proxy-net (NPM), TRỪ gateway của mạng:
# kết nối IPv6 qua docker-proxy tới NPM mang IP gateway, nếu tin nó thì client giả được IP.
TRUSTED_PROXIES=$(docker network inspect proxy-net \
  --format '{{range .IPAM.Config}}{{.Subnet}} {{.Gateway}}{{"\n"}}{{end}}' \
  | python3 -c 'import sys, ipaddress as ip
out = []
for line in sys.stdin:
    if not line.split(): continue
    net, gw = line.split()[0], ip.ip_address(line.split()[1])
    n = ip.ip_network(net)
    if n.version != 4: continue
    out += [str(x) for x in sorted(n.address_exclude(ip.ip_network(f"{gw}/32")))]
print(" ".join(out))')
[[ -n $TRUSTED_PROXIES ]] || { echo "Không tính được dải tin cậy của proxy-net" >&2; exit 1; }
# Ghi vào .env để mọi lệnh docker compose (exec, logs, restore.sh…) đều đọc được.
if grep -q '^TRUSTED_PROXIES=' .env; then
  sed -i "s|^TRUSTED_PROXIES=.*|TRUSTED_PROXIES=$TRUSTED_PROXIES|" .env
else
  printf '\n# Tự ghi bởi deploy.sh (dải proxy-net trừ gateway). Đừng sửa tay.\nTRUSTED_PROXIES=%s\n' "$TRUSTED_PROXIES" >> .env
fi

if [[ ${1:-} == rollback ]]; then
  for img in "${images[@]}"; do
    has "$img:previous" || { echo "Không có $img:previous để quay lui" >&2; exit 1; }
  done
  for img in "${images[@]}"; do
    docker tag "$img:latest" "$img:swap"
    docker tag "$img:previous" "$img:latest"
    docker tag "$img:swap" "$img:previous"
    docker rmi "$img:swap" >/dev/null
  done
  compose up -d --no-build --wait --wait-timeout 180
  echo "Đã quay lui. Chạy lại '$0 rollback' để trở về bản mới."
  exit 0
fi

git -C .. pull --ff-only

# Giữ bản đang chạy; chỉ thành :previous khi build mới thành công.
for img in "${images[@]}"; do
  if has "$img:latest"; then docker tag "$img:latest" "$img:pending"; fi
done
compose build --pull
for img in "${images[@]}"; do
  if has "$img:pending"; then
    docker tag "$img:pending" "$img:previous"
    docker rmi "$img:pending" >/dev/null
  fi
done

# api tự chạy `prisma migrate deploy` khi khởi động; --wait chờ healthcheck.
compose up -d --remove-orphans --wait --wait-timeout 180
docker image prune -f >/dev/null
compose ps
