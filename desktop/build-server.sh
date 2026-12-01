#!/usr/bin/env bash
# Freezes the Python server into a folder that the desktop app ships and starts.
# Local transcription (requirements-voice.txt) is left out: it brings about 700 MB of
# torch, numba and scipy, and the app already reports voice as unavailable without it.
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-./.venv/bin/python}"
EXT=""; SEP=":"; ROOT="$PWD"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) EXT=".exe"; SEP=";"; ROOT="$(pwd -W)" ;; esac
"$PY" -m PyInstaller --noconfirm --onedir --name benchcraft-server \
  --paths "$ROOT" --add-data "$ROOT/web${SEP}web" \
  --collect-submodules uvicorn --collect-submodules benchcraft \
  --exclude-module mlx_whisper --exclude-module mlx --exclude-module torch --exclude-module numba \
  --exclude-module llvmlite --exclude-module scipy --exclude-module tiktoken --exclude-module numpy \
  --workpath build/pyinstaller --specpath build/pyinstaller --distpath build/pyinstaller/dist \
  desktop/server.py
rm -rf src-tauri/server
cp -R build/pyinstaller/dist/benchcraft-server src-tauri/server
echo "server: src-tauri/server/benchcraft-server${EXT}"
