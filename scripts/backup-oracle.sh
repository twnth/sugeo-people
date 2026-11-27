#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
destination="${1:?사용법: ./scripts/backup-oracle.sh /path/to/backup-directory}"
mkdir -p "$destination"
chmod 700 "$destination"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
compose=(docker compose --env-file deploy/.env -f deploy/compose.yaml)

"${compose[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$destination/clothmap-db-$stamp.dump"
"${compose[@]}" exec -T api tar -C /var/data/photos -czf - . > "$destination/clothmap-photos-$stamp.tar.gz"
sha256sum "$destination/clothmap-db-$stamp.dump" "$destination/clothmap-photos-$stamp.tar.gz" > "$destination/clothmap-$stamp.sha256"
echo "백업 완료: $destination (DB, 사진, 체크섬)"
