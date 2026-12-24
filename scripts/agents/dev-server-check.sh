#!/usr/bin/env bash
# `npm run dev` compiles differently from `npm run build`, so the build can pass while development is broken.
# Starts it in demo mode and expects a page and an API route to answer 200.
#
# Usage: scripts/agents/dev-server-check.sh [port]   (run it before a build: both write to .next)
set -uo pipefail
port=${1:-3299}
log=$(mktemp)
setsid env -u SUPABASE_URL -u SUPABASE_SERVICE_ROLE_KEY -u AUTH_SECRET -u AUTH_GOOGLE_ID -u AUTH_GOOGLE_SECRET \
  npx next dev -p "$port" > "$log" 2>&1 &
server=$!
trap 'kill -- "-$server" 2>/dev/null; rm -f "$log"' EXIT
for attempt in $(seq 1 60); do
  grep -q "Ready in" "$log" && break
  sleep 0.5
done
for path in /api/me /settings/database; do
  status=$(curl -s -o /dev/null -w "%{http_code}" -m 90 "http://localhost:$port$path")
  if [ "$status" != 200 ]; then
    echo "npm run dev answered $status for $path"
    tail -40 "$log"
    exit 1
  fi
done
echo "npm run dev works"
