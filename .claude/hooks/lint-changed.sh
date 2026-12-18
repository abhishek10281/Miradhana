#!/usr/bin/env bash
# PostToolUse check after Edit/Write: lints just the file that changed, so naming
# and documentation problems come back to the agent immediately (exit 2 = show it).
set -uo pipefail
file=$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))')
[ -f "$file" ] || exit 0
repo_root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
case "$file" in
  *.ts|*.tsx|*.mjs)
    output=$(cd "$repo_root" && npx --no-install eslint --max-warnings=0 "$file" 2>&1) || { echo "$output" >&2; exit 2; } ;;
esac
exit 0
