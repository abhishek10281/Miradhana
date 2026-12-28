#!/usr/bin/env bash
# The one gate every agent loops on until it passes (see CLAUDE.md "Harness and loop").
# Runs the same checks as CI (lint, unused code and styles, unit tests, docs, `npm run dev`, build), then in demo mode (no sign-in,
# the built-in database with demo data) a browser smoke test of every page and the feature checks
# (scripts/agents/features/: each feature used the way a person uses it, finance numbers checked against the API),
# and last the sign-in check, which runs the same build with Google sign-in on, and the people check when CHECK_DATABASE_URL names a real server.
# Prints a short summary of what failed. When everything passes it leaves a stamp named after the git tree
# that passed (.git/verify-passed/<tree>, shared by every worktree) that scripts/agents/ship.sh requires before
# merging. Stamps are per tree, so verifying one branch never cancels another's.
#
# Usage: scripts/agents/verify.sh [app port]   (default 3200)
# Each agent uses its own port so parallel agents don't collide.
set -uo pipefail
# No Python bytecode in the tree: it would change the git tree that the stamp records.
export PYTHONDONTWRITEBYTECODE=1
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
if git rev-parse --verify --quiet origin/main > /dev/null; then step docs npm run docs:check -- --changed origin/main; else step docs npm run docs:check; fi
step dev-server scripts/agents/dev-server-check.sh "$((app_port + 2))"
step build npm run build
step traces npm run traces:check

if [ ${#failures[@]} -eq 0 ]; then
  # Demo mode: no environment at all, like a fresh clone.
  setsid env -u SUPABASE_URL -u SUPABASE_SERVICE_ROLE_KEY -u AUTH_SECRET -u AUTH_GOOGLE_ID -u AUTH_GOOGLE_SECRET \
    npx next start -p "$app_port" > "$log_folder/app.log" 2>&1 &
  app_pid=$!
  sleep 8
  step smoke python3 scripts/agents/smoke.py "$app_port" "$log_folder/screens"
  step features python3 scripts/agents/feature_checks.py "$app_port" "$log_folder/features"
  # Settings → Database against a real Postgres, when there is one to try (CI always has one).
  if [ -n "${CHECK_DATABASE_URL:-}" ]; then step database-settings npx tsx scripts/agents/database-settings-check.ts "$((app_port + 1))"; fi
  # The server runs in its own process group (setsid), so this stops next-server too, not just npx.
  kill -- "-$app_pid" 2>/dev/null
  wait "$app_pid" 2>/dev/null
  # The same build with Google sign-in switched on, on the port just freed (the check starts its own servers).
  step sign-in python3 scripts/agents/sign_in_check.py "$app_port" "$log_folder/sign-in"
  # A broker's sign-in in its pop-up and in the same tab, against a stand-in broker.
  step broker-sign-in python3 scripts/agents/broker_sign_in_check.py "$app_port" "$log_folder/broker-sign-in"
  # Invited people and their own databases, on the same real server (a SQLite file can't be one).
  case "${CHECK_DATABASE_URL:-}" in "" | sqlite:*) ;; *) step people python3 scripts/agents/people_check.py "$app_port" "$log_folder/people" ;; esac
fi

stamp_folder="$(git rev-parse --git-common-dir)/verify-passed"
if [ ${#failures[@]} -eq 0 ]; then
  # The stamp is the tree that passed, so it still matches after the change is committed as it is.
  scratch_index=$(mktemp -u)
  passed_tree=$(GIT_INDEX_FILE=$scratch_index git add -A && GIT_INDEX_FILE=$scratch_index git write-tree)
  rm -f "$scratch_index"
  [ -f "$stamp_folder" ] && rm -f "$stamp_folder"  # the single-file stamp of the first version
  mkdir -p "$stamp_folder" && date -u +%FT%TZ > "$stamp_folder/$passed_tree"
  echo "VERIFY PASSED"
else
  echo "VERIFY FAILED: ${failures[*]}"
  exit 1
fi
