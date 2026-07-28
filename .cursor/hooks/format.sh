#!/usr/bin/env bash
# afterFileEdit: format the file the agent just touched.
# Contract: JSON on stdin, JSON on stdout (or empty). Non-zero exits fail open.
set -euo pipefail
input=$(cat)
path=$(printf '%s' "$input" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("file_path",""))' 2>/dev/null || true)
case "$path" in
  *.ts|*.tsx|*.js|*.jsx|*.json|*.md)
    [ -f "$path" ] && npx --no-install prettier --write "$path" >/dev/null 2>&1 || true
    ;;
esac
echo '{}'
