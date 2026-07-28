#!/usr/bin/env bash
# beforeShellExecution: block destructive commands.
# failClosed is true in hooks.json, so a crash here blocks rather than allows.
set -euo pipefail
input=$(cat)
cmd=$(printf '%s' "$input" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("command",""))')

if printf '%s' "$cmd" | grep -qE 'rm[[:space:]]+-rf[[:space:]]+/|git[[:space:]]+push[[:space:]]+--force|npm[[:space:]]+publish'; then
  printf '{"permission":"deny","user_message":"Blocked by .cursor/hooks/guard.sh","agent_message":"That command is blocked by repo policy. Propose a safer alternative."}\n'
  exit 0
fi
printf '{"permission":"allow"}\n'
