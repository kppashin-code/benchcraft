#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if curl -s -o /dev/null --max-time 2 http://localhost:8000/api/web/ai; then
  echo "Benchcraft's server is already running on http://localhost:8000"
  exit 0
fi
[ -d .venv ] || python3 -m venv .venv
./.venv/bin/pip install -q -r requirements.txt
exec ./.venv/bin/uvicorn benchcraft.app:app --reload --port 8000
