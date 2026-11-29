#!/usr/bin/env bash
# Pull the latest DTGym from GitHub, build it, sync the database schema and restart the services.
# Runs on the server as the app user. Secrets stay in $DATA_DIR/.env (never in the repo).
#   usage: ~/DTGym/deploy/deploy.sh            (APP_DIR=~/DTGym, DATA_DIR=~/dtgym-data by default)
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/DTGym}"
DATA_DIR="${DATA_DIR:-$HOME/dtgym-data}"
ENV_FILE="$DATA_DIR/.env"

[ -f "$ENV_FILE" ] || { echo "missing $ENV_FILE" >&2; exit 1; }
cd "$APP_DIR"

echo "==> git pull"
git pull --ff-only

echo "==> install (incl. dev deps for the build)"
npm ci --no-audit --no-fund

echo "==> prisma generate + build"
npm run prisma:generate -w apps/backend
npm run build

echo "==> database schema (additive changes only)"
# Load DATABASE_URL without echoing it. db push refuses destructive changes unless told otherwise.
( set -a; . "$ENV_FILE"; set +a; cd apps/backend && npx prisma db push )

echo "==> restart"
systemctl --user restart gym-backend gym-web
sleep 3
systemctl --user is-active gym-backend gym-web
curl -fsS -o /dev/null -w "web %{http_code}\n" "http://127.0.0.1:${WEB_PORT:-9879}/"
curl -fsS -o /dev/null -w "api %{http_code}\n" "http://127.0.0.1:${WEB_PORT:-9879}/api/health" || true
echo "==> deployed $(git rev-parse --short HEAD)"
