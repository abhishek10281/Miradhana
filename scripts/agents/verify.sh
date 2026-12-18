#!/usr/bin/env bash
# The one gate every agent loops on until it passes (see CLAUDE.md "Harness and loop").
# Runs the same checks as CI (lint, unused code and styles, unit tests, build), then a browser smoke test of every page in
# demo mode (no sign-in, the built-in database with demo data), and prints a short summary of what failed.
#
# Usage: scripts/agents/verify.sh [app port]   (default 3200)
# Each agent uses its own port so parallel agents don't collide.
set -uo pipefail
app_port=${1:-3200}
repo_root=$(git rev-parse --show-toplevel)
cd "$repo_root"
log_folder="/tmp/verify-$app_port"
mkdir -p "$log_folder"
failures=()

step() {
  local name=$1; shift
  if "$@" > "$log_folder/$name.log" 2>&1; then echo "ok    $name"; else echo "FAIL  $name  (log: $log_folder/$name.log)"; tail -25 "$log_folder/$name.log"; failures+=("$name"); fi
}

step lint npm run lint
step knip npm run knip
step unused-css npm run unused:css
step unit-tests npm test
step build npm run build


if [ ${#failures[@]} -eq 0 ]; then
  # Demo mode: no environment at all, like a fresh clone.
  setsid env -u SUPABASE_URL -u SUPABASE_SERVICE_ROLE_KEY -u AUTH_SECRET -u AUTH_GOOGLE_ID -u AUTH_GOOGLE_SECRET \
    npx next start -p "$app_port" > "$log_folder/app.log" 2>&1 &
  app_pid=$!
  sleep 8
  step smoke python3 scripts/agents/smoke.py "$app_port" "$log_folder/screens"
  # The server runs in its own process group (setsid), so this stops next-server too, not just npx.
  kill -- "-$app_pid" 2>/dev/null
fi

if [ ${#failures[@]} -eq 0 ]; then echo "VERIFY PASSED"; else echo "VERIFY FAILED: ${failures[*]}"; exit 1; fi
