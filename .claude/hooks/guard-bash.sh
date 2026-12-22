#!/usr/bin/env bash
# PreToolUse guard for Bash: blocks commands that break the repo rules in CLAUDE.md.
# Claude Code passes the tool call as JSON on stdin; exit code 2 blocks it and
# shows the message on stderr to the agent.
set -euo pipefail
command_text=$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("command",""))')

block() { echo "Blocked by .claude/hooks/guard-bash.sh: $1" >&2; exit 2; }

if echo "$command_text" | grep -Eq 'git push([^|;&]*[ :])main( |$|;|&)'; then block "never push to main; push your feature branch and open a pull request."; fi
if echo "$command_text" | grep -Eq 'git push[^|;&]*(--force|-f\b|--force-with-lease)'; then block "never force-push; add a new commit instead."; fi
if echo "$command_text" | grep -Eq 'gh pr merge|/pulls/[0-9]+/merge|/merges\b'; then block "merging deploys to production; merge only with scripts/agents/ship.sh <number>, which checks that verify passed on the pull request's code and CI is green."; fi
if echo "$command_text" | grep -Eiq 'co-authored-by:.*claude|generated (with|by) claude'; then block "no AI attribution in commits or pull requests."; fi
if echo "$command_text" | grep -Eq 'git (reset --hard|rebase|filter-branch|commit --amend)'; then
  block "don't rewrite history on shared branches; make a new commit."
fi
exit 0
