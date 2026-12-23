#!/usr/bin/env bash
# The last step of the loop (CLAUDE.md, "Harness and loop"): merges a pull request once it has earned it.
#
#   1. `npm run verify` passed on exactly the code the pull request carries (verify.sh leaves a stamp).
#   2. The pull request is open, not a draft, targets main and has no merge conflict.
#   3. CI ran (all four jobs) and every check and status is green.
#   4. When it changes the screen (components, pages, styles), its description shows screenshots attached on
#      GitHub, or says "No UI changes".
#   5. Squash-merges it, which deploys main to production.
#
# Without --wait it checks once and exits 3 while CI is still running, so an agent can come back later;
# --wait polls every 30 seconds for up to 30 minutes. Exit 1 means something needs fixing: go back to the loop.
#
# Usage: scripts/agents/ship.sh <pull request number> [--wait]
set -euo pipefail
number=${1:?usage: scripts/agents/ship.sh <pull request number> [--wait]}
wait_for_checks=${2:-}
required_checks=("Type-check and build" "Database migrations" "Demo-mode smoke test" "Commit messages")

remote_url=$(git remote get-url origin)
repo=$(echo "$remote_url" | sed -E 's#(\.git)?/*$##' | awk -F'[/:]' '{print $(NF-1) "/" $NF}')
api() { gh api "$@"; }

IFS=$'\t' read -r state draft base head_sha title < <(api "repos/$repo/pulls/$number" --jq '[.state, (.draft | tostring), .base.ref, .head.sha, .title] | @tsv')
[ "$state" = "open" ] || { echo "SHIP: pull request #$number is $state."; exit 1; }
[ "$draft" = "false" ] || { echo "SHIP: #$number is a draft; mark it ready first."; exit 1; }
[ "$base" = "main" ] || { echo "SHIP: #$number targets $base. Point it at main (CI only runs there) once its base has merged."; exit 1; }

# The owner's rule: whoever opens the pull request sees what changed on screen.
screen_files=$(api "repos/$repo/pulls/$number/files?per_page=100" --jq '.[].filename | select(test("^src/(components/.*|app/.*)\\.(tsx|css)$"))')
description=$(api "repos/$repo/pulls/$number" --jq '.body // ""' | sed 's/<!--.*-->//')
if [ -n "$screen_files" ] && ! grep -qE 'github\.com/user-attachments/|^No UI changes' <<<"$description"; then
  echo "SHIP: #$number changes the screen but shows no screenshots. Attach desktop and phone ones in its description on GitHub, or write \"No UI changes\"."
  exit 1
fi

stamp_folder="$(git rev-parse --git-common-dir)/verify-passed"
head_tree=$(git rev-parse "$head_sha^{tree}" 2>/dev/null || true)
if [ -z "$head_tree" ] || [ ! -f "$stamp_folder/$head_tree" ]; then
  echo "SHIP: npm run verify hasn't passed on the code #$number carries ($head_sha). Check out its head, run verify, push, then ship."
  exit 1
fi

check_ci() {
  local runs statuses
  runs=$(api "repos/$repo/commits/$head_sha/check-runs?per_page=100")
  statuses=$(api "repos/$repo/commits/$head_sha/status")
  python3 - "$runs" "$statuses" "${required_checks[@]}" <<'PY'
import json, sys
runs = json.loads(sys.argv[1])["check_runs"]
statuses = json.loads(sys.argv[2])["statuses"]
required = sys.argv[3:]
names = {run["name"] for run in runs}
missing = [name for name in required if name not in names]
failed = [f'{run["name"]}: {run["conclusion"]} {run["html_url"]}' for run in runs if run["status"] == "completed" and run["conclusion"] not in ("success", "neutral", "skipped")]
failed += [f'{status["context"]}: {status["state"]} {status.get("target_url") or ""}' for status in statuses if status["state"] in ("failure", "error")]
running = [run["name"] for run in runs if run["status"] != "completed"] + [status["context"] for status in statuses if status["state"] == "pending"]
if failed:
    print("SHIP: CI failed. Fix it in the loop, push, and ship again:")
    print("\n".join("  - " + line for line in failed))
    sys.exit(1)
if running or missing:
    print("SHIP: CI is still running: " + ", ".join(running + [f"{name} (not started)" for name in missing]))
    sys.exit(3)
print("SHIP: CI is green: " + ", ".join(sorted(names)))
PY
}

for attempt in $(seq 1 60); do
  code=0
  check_ci || code=$?
  [ "$code" -eq 0 ] && break
  [ "$code" -eq 3 ] && [ "$wait_for_checks" = "--wait" ] && [ "$attempt" -lt 60 ] && { sleep 30; continue; }
  exit "$code"
done

mergeable_state=$(api "repos/$repo/pulls/$number" --jq .mergeable_state)
if [ "$mergeable_state" = "dirty" ]; then echo "SHIP: #$number has a merge conflict. Merge main into the branch, verify, push, ship again."; exit 1; fi

api -X PUT "repos/$repo/pulls/$number/merge" -f merge_method=squash -f sha="$head_sha" -f commit_title="$title (#$number)" --jq '"SHIP: merged #'"$number"' as " + .sha[0:7] + "; main deploys to production now."'
