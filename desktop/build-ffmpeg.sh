#!/usr/bin/env bash
# Builds a small, decode-only ffmpeg (about 1.5 MB, no dependencies) that the frozen server ships,
# so voice memos (webm/opus from Chromium, mp4/AAC from the Mac webview, ogg, mp3, wav) can be turned
# into 16 kHz audio for Whisper without a system ffmpeg. LGPL build: no --enable-gpl, no encoders
# beyond plain PCM, no network. Output: build/ffmpeg/ffmpeg (ffmpeg.exe on Windows, under MSYS2).
set -euo pipefail
cd "$(dirname "$0")/.."
VER=8.1.4
SHA=8155bdaf6640bfcec206d543a152832d1737a225eb64edf7d9e4f912f0f04bac
OUT=build/ffmpeg
EXT=""; case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) EXT=".exe" ;; esac
[ -x "$OUT/ffmpeg$EXT" ] && { echo "ffmpeg: $OUT/ffmpeg$EXT (already built)"; exit 0; }
mkdir -p "$OUT/src"
TAR="$OUT/ffmpeg-$VER.tar.xz"
[ -f "$TAR" ] || curl -fsSL "https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz" -o "$TAR"
GOT=$( (shasum -a 256 "$TAR" 2>/dev/null || sha256sum "$TAR") | cut -d' ' -f1)
[ "$GOT" = "$SHA" ] || { echo "ffmpeg-$VER.tar.xz: checksum $GOT does not match $SHA" >&2; exit 1; }
rm -rf "$OUT/src" && mkdir -p "$OUT/src" && tar -xf "$TAR" -C "$OUT/src" --strip-components 1
cd "$OUT/src"
case "$(uname -s)" in Darwin) export MACOSX_DEPLOYMENT_TARGET="${MACOSX_DEPLOYMENT_TARGET:-11.0}" ;; esac
./configure --prefix="$PWD/../prefix" \
  --disable-everything --disable-autodetect --disable-network --disable-doc --disable-debug \
  --disable-ffplay --disable-ffprobe --disable-avdevice --disable-swscale \
  --enable-small --enable-static --disable-shared \
  --enable-protocol=file,pipe \
  --enable-demuxer=matroska,mov,ogg,wav,mp3,flac,aac,aiff \
  --enable-parser=opus,aac,mpegaudio,vorbis,flac \
  --enable-decoder=opus,aac,mp3,mp3float,vorbis,flac,alac,pcm_s16le,pcm_s24le,pcm_s32le,pcm_f32le,pcm_u8,pcm_s16be,pcm_s24be \
  --enable-encoder=pcm_s16le,pcm_f32le --enable-muxer=wav,pcm_f32le,pcm_s16le \
  --enable-filter=aresample,aformat,anull --enable-swresample
make -j"$( (sysctl -n hw.ncpu 2>/dev/null || nproc) )" ffmpeg$EXT
strip "ffmpeg$EXT" 2>/dev/null || true
cp "ffmpeg$EXT" ../ffmpeg$EXT
echo "ffmpeg: $OUT/ffmpeg$EXT"
