#!/usr/bin/env bash
# Daily PostgreSQL backup for DTGym: a compressed custom-format pg_dump from the gym-postgres
# container into $DATA_DIR/backups, keeping the newest $KEEP dumps.
#   restore: docker exec -i gym-postgres pg_restore -U gym -d gym --clean --if-exists < gym-<stamp>.dump
set -euo pipefail

DATA_DIR="${DATA_DIR:-$HOME/dtgym-data}"
CONTAINER="${PG_CONTAINER:-gym-postgres}"
KEEP="${KEEP:-7}"
OUT_DIR="$DATA_DIR/backups"

mkdir -p "$OUT_DIR"
chmod 700 "$OUT_DIR"
stamp="$(date +%Y%m%d-%H%M%S)"
tmp="$OUT_DIR/.gym-$stamp.dump.part"
trap 'rm -f "$tmp"' EXIT

docker exec "$CONTAINER" pg_dump -U gym -d gym -Fc -Z 6 > "$tmp"
# sanity check: a readable archive with at least one table
docker exec -i "$CONTAINER" pg_restore -l < "$tmp" | grep -q "TABLE DATA" || { echo "backup looks empty" >&2; exit 1; }
chmod 600 "$tmp"
mv "$tmp" "$OUT_DIR/gym-$stamp.dump"
trap - EXIT

# retention: newest $KEEP only
ls -1t "$OUT_DIR"/gym-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -f
echo "backup ok: $OUT_DIR/gym-$stamp.dump ($(du -h "$OUT_DIR/gym-$stamp.dump" | cut -f1)), kept $(ls -1 "$OUT_DIR"/gym-*.dump | wc -l)"
