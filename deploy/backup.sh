#!/usr/bin/env bash
# Резервная копия PostgreSQL из docker compose. Запуск из корня проекта: bash deploy/backup.sh
# Восстановление: docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < backups/ФАЙЛ.dump
set -euo pipefail
mkdir -p backups
out="backups/huda-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$out"
echo "$out"
