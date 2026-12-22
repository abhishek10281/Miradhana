#!/usr/bin/env bash
# The test-and-fix loop without a person in it (CLAUDE.md, "Harness and loop"):
# runs `npm run verify`; when it fails, hands the failures to Claude Code in
# headless mode to find the root cause and fix the code, then verifies again.
# Stops when verify passes, after 5 rounds, or when the same failure comes back
# twice in a row (it reports instead of looping). It never commits, pushes or
# merges: the agent or person running it reviews the diff, commits, opens the
# pull request and ships with scripts/agents/ship.sh.
#
# Inside a Claude Code session the agent is the fixer and runs verify itself;
# this script is for running the loop from a terminal or a scheduled job.
#
# Usage: scripts/agents/loop.sh [app port] [rounds]   (defaults 3200 and 5)
set -uo pipefail
app_port=${1:-3200}
rounds=${2:-5}
repo_root=$(git rev-parse --show-toplevel)
cd "$repo_root"
log_folder="/tmp/verify-$app_port"
previous_failure=""

for round in $(seq 1 "$rounds"); do
  echo "── loop round $round of $rounds: npm run verify"
  summary=$(scripts/agents/verify.sh "$app_port" 2>&1)
  echo "$summary" | grep -E '^(ok|FAIL|VERIFY)' || true
  if echo "$summary" | grep -q "^VERIFY PASSED"; then
    echo "LOOP PASSED in round $round. Review the diff, commit, open the pull request, then scripts/agents/ship.sh <number>."
    exit 0
  fi
  failure=$(echo "$summary" | grep -E '^(FAIL|SMOKE:|FEATURE:|DOCS:)' | sort)
  if [ -n "$previous_failure" ] && [ "$failure" = "$previous_failure" ]; then
    echo "LOOP STOPPED: the same failure came back after a fix. Report it with the logs in $log_folder."
    exit 1
  fi
  previous_failure=$failure
  if ! command -v claude > /dev/null; then
    echo "LOOP STOPPED: Claude Code (claude) isn't installed here. Fix the failures above and run the loop again."
    exit 1
  fi
  prompt="Round $round of $rounds of Miradhana's test-and-fix loop (CLAUDE.md, \"Harness and loop\").
npm run verify -- $app_port failed:

$summary

Logs are in $log_folder/*.log, page screenshots in $log_folder/screens and feature-check screenshots in $log_folder/features.
Find the root cause of each failure and fix it in the code, following CLAUDE.md and the owning agent in .claude/agents/.
Never skip, disable, loosen or delete a test or check to make it pass, and never change a feature check's expectation unless the feature's design record (docs/specs/) says the old one was wrong.
Don't commit, push or merge. Finish by listing what you changed and why."
  claude -p "$prompt" \
    --permission-mode acceptEdits \
    --allowedTools "Read" "Edit" "Write" "Glob" "Grep" "Bash(npm run lint*)" "Bash(npm test*)" "Bash(npm run knip*)" "Bash(npm run docs:*)" "Bash(npx tsx *)" "Bash(git diff*)" "Bash(git status*)" \
    --max-turns 60 || echo "(claude exited with an error; verifying anyway)"
done

echo "LOOP STOPPED after $rounds rounds without a pass. Report the failures with the logs in $log_folder."
exit 1
