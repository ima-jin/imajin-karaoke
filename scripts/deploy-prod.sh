#!/usr/bin/env bash
# Deploy the reviewed ref already checked out in this repository; never git pull.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[[ $# -eq 0 ]] || { printf '%s\n' 'Usage: bash scripts/deploy-prod.sh' >&2; exit 2; }
for tool in node npm pm2 git; do command -v "$tool" >/dev/null; done
[[ -f .env.local ]] || { printf '%s\n' 'Missing protected .env.local' >&2; exit 1; }
TRACKED_STATUS="$(git status --porcelain --untracked-files=no)"
[[ -z "$TRACKED_STATUS" ]] || {
  printf '%s\n' 'Refusing deploy with tracked local changes' >&2; exit 1;
}
# Fail closed on ambiguous/stale PM2 ownership; never print full process envs.
pm2 jlist | node scripts/check-prod-process.cjs preflight
npm ci --ignore-scripts
npm run build
# Direct Next listener, same process name/port as before the ownership transfer.
pm2 startOrReload ecosystem.prod.config.cjs --only prod-karaoke
pm2 jlist | node scripts/check-prod-process.cjs online
pm2 save
