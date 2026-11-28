#!/usr/bin/env bash
# Freezes the Python server into a folder that the desktop app ships and starts.
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-./.venv/bin/python}"
EXT=""; SEP=":"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) EXT=".exe"; SEP=";" ;; esac
"$PY" -m PyInstaller --noconfirm --onedir --name benchcraft-server \
  --paths "$PWD" --add-data "$PWD/web${SEP}web" \
  --collect-submodules uvicorn --collect-submodules benchcraft \
  --workpath build/pyinstaller --specpath build/pyinstaller --distpath build/pyinstaller/dist \
  desktop/server.py
rm -rf src-tauri/server
cp -R build/pyinstaller/dist/benchcraft-server src-tauri/server
echo "server: src-tauri/server/benchcraft-server${EXT}"
