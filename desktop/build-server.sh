#!/usr/bin/env bash
# Freezes the Python server into a folder that the desktop app ships and starts.
# Voice uses whisper.cpp (pywhispercpp, about 4 MB) and a decode-only ffmpeg (desktop/build-ffmpeg.sh,
# about 2 MB); the Whisper model is downloaded on first use, not shipped. mlx-whisper
# (requirements-voice.txt) is left out: it brings about 700 MB of torch, numba and scipy.
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${PYTHON:-./.venv/bin/python}"
EXT=""; SEP=":"; ROOT="$PWD"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) EXT=".exe"; SEP=";"; ROOT="$(pwd -W)" ;; esac
# Voice is left out, with a warning, where its pieces cannot be had (no pywhispercpp wheel, no C
# toolchain for ffmpeg); the app then reports transcription as unavailable.
VOICE=()
if ! "$PY" -c "import pywhispercpp" 2>/dev/null; then
  echo "warning: no voice: pywhispercpp is missing ($PY -m pip install -r requirements-desktop.txt)" >&2
elif ! bash desktop/build-ffmpeg.sh; then
  echo "warning: no voice: the audio decoder did not build (desktop/build-ffmpeg.sh)" >&2
else
  VOICE=(--add-binary "$ROOT/build/ffmpeg/ffmpeg${EXT}${SEP}bin"
         --hidden-import _pywhispercpp --collect-submodules pywhispercpp --copy-metadata pywhispercpp)
fi
# The Google client ships with the app when it is here, so testers only click Sign in
# (planning/connections-setup.md); without it, Settings offers Set up.
EXTRA=()
if [ -f desktop/google-client.json ]; then
  EXTRA=(--add-data "$ROOT/desktop/google-client.json${SEP}.")
else
  echo "warning: no desktop/google-client.json: Google sign-in will need Set up in Settings" >&2
fi
"$PY" -m PyInstaller --noconfirm --onedir --name benchcraft-server \
  --paths "$ROOT" --add-data "$ROOT/web${SEP}web" \
  --collect-submodules uvicorn --collect-submodules benchcraft \
  ${VOICE[@]+"${VOICE[@]}"} ${EXTRA[@]+"${EXTRA[@]}"} \
  --exclude-module mlx_whisper --exclude-module mlx --exclude-module torch --exclude-module numba \
  --exclude-module llvmlite --exclude-module scipy --exclude-module tiktoken \
  --workpath build/pyinstaller --specpath build/pyinstaller --distpath build/pyinstaller/dist \
  desktop/server.py
rm -rf src-tauri/server
cp -R build/pyinstaller/dist/benchcraft-server src-tauri/server
echo "server: src-tauri/server/benchcraft-server${EXT}"
