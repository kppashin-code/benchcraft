"""Voice memos, transcribed word for word on this computer.

Two engines:
- whisper.cpp (pywhispercpp), which the desktop app ships. Its model, large-v3-turbo quantised to
  q5_0 (about 570 MB), is not in the app: it is downloaded into ~/.benchcraft/models/ the first time
  the person turns voice on.
- mlx-whisper, when the server runs from source with requirements-voice.txt installed (developers).

Audio is decoded with the small ffmpeg that desktop/build-ffmpeg.sh builds and the app ships, or a
system ffmpeg when running from source.
"""

import hashlib
import importlib.util
import os
import shutil
import ssl
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path

MLX_REPO = os.environ.get("BENCHCRAFT_WHISPER", "mlx-community/whisper-large-v3-turbo")
MODELS = Path(os.environ.get("BENCHCRAFT_MODELS") or Path.home() / ".benchcraft" / "models")
MODEL = {
    "name": "ggml-large-v3-turbo-q5_0.bin",  # multilingual
    "url": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin",
    "sha256": "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
    "bytes": 574041195,
}
# Models an earlier version downloaded, removed once the current one is in place.
OLD_MODELS = ("ggml-base.bin",)
# Whisper reads at most about 224 tokens of hint; this keeps well inside that.
PROMPT_CHARS = 800
RATE = 16000
EXE = ".exe" if sys.platform == "win32" else ""


class Unavailable(RuntimeError):
    pass


def model_path() -> Path:
    return MODELS / MODEL["name"]


def size_mb() -> int:
    return round(MODEL["bytes"] / 1e6)


# ------------------------------------------------------------------ tools and engines

def ffmpeg() -> str | None:
    """The bundled decoder in the frozen app, else the one build-ffmpeg.sh made, else the system one."""
    here = [Path(getattr(sys, "_MEIPASS", "")) / "bin" / f"ffmpeg{EXE}"] if getattr(sys, "frozen", False) else []
    here.append(Path(__file__).resolve().parent.parent / "build" / "ffmpeg" / f"ffmpeg{EXE}")
    for p in here:
        if p.is_file():
            return str(p)
    return shutil.which("ffmpeg")


def _has(module: str) -> bool:
    try:
        return importlib.util.find_spec(module) is not None
    except Exception:
        return False


_ENGINE_ERR: list = []


def _engine_error() -> str:
    """Why whisper.cpp cannot load here, or "" when it can. Imported once, so a numpy that needs a newer
    macOS or a missing library shows up as "not available" rather than as a failed transcription."""
    if not _ENGINE_ERR:
        try:
            import pywhispercpp.model  # noqa: F401
            _ENGINE_ERR.append("")
        except Exception as e:
            _ENGINE_ERR.append(str(e)[:200] or type(e).__name__)
    return _ENGINE_ERR[0]


def _use_mlx() -> bool:
    # The developer path: from source, with mlx-whisper installed. The app never has it.
    if getattr(sys, "frozen", False) or os.environ.get("BENCHCRAFT_ENGINE") == "whisper.cpp":
        return False
    return _has("mlx_whisper") and shutil.which("ffmpeg") is not None


# ------------------------------------------------------------------ model download

_DL: dict = {"running": False, "done": 0, "total": MODEL["bytes"], "error": "", "cancel": threading.Event(),
             "thread": None}
_DL_LOCK = threading.Lock()


def _ssl_context() -> ssl.SSLContext:
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


def _download() -> None:
    dest = model_path()
    part = dest.with_name(dest.name + ".part")
    cancel = _DL["cancel"]
    try:
        MODELS.mkdir(parents=True, exist_ok=True)
        sha = hashlib.sha256()
        req = urllib.request.Request(MODEL["url"], headers={"User-Agent": "benchcraft"})
        with urllib.request.urlopen(req, timeout=30, context=_ssl_context()) as r, open(part, "wb") as f:
            _DL["total"] = int(r.headers.get("Content-Length") or MODEL["bytes"])
            while not cancel.is_set():
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)
                sha.update(chunk)
                _DL["done"] += len(chunk)
        if cancel.is_set():
            return
        if sha.hexdigest() != MODEL["sha256"]:
            _DL["error"] = "The downloaded model did not match its published checksum, so it was not kept. Try again."
            return
        os.replace(part, dest)
        for old in OLD_MODELS:
            (MODELS / old).unlink(missing_ok=True)
    except Exception as e:
        _DL["error"] = f"The model could not be downloaded: {str(e)[:200]}"
    finally:
        if not dest.exists() or cancel.is_set():
            part.unlink(missing_ok=True)
        _DL["running"] = False


def start_download() -> None:
    with _DL_LOCK:
        if _DL["running"] or model_path().exists():
            return
        _DL.update(running=True, done=0, total=MODEL["bytes"], error="", cancel=threading.Event())
        _DL["thread"] = threading.Thread(target=_download, daemon=True)
        _DL["thread"].start()


def cancel_download() -> None:
    with _DL_LOCK:
        t = _DL["thread"]
        _DL["cancel"].set()
    if t is not None:
        t.join(timeout=10)
    part = model_path().with_name(model_path().name + ".part")
    part.unlink(missing_ok=True)
    _DL["error"] = ""


# ------------------------------------------------------------------ status

def status() -> dict:
    dl = {"downloading": _DL["running"], "progress": round(_DL["done"] / _DL["total"], 3) if _DL["running"] else
          (1.0 if model_path().exists() else 0.0), "size_mb": size_mb(), "download_error": _DL["error"]}
    if _use_mlx():
        return {"ready": True, "engine": f"mlx-whisper ({MLX_REPO})", "missing": [], **dl}
    missing = []
    if not _has("pywhispercpp"):
        missing.append("local transcription, which this build does not include" if getattr(sys, "frozen", False)
                       else "pywhispercpp (./.venv/bin/pip install -r requirements-desktop.txt)")
    elif _engine_error():
        missing.append(f"the transcription engine, which did not load on this computer ({_engine_error()})")
    if not ffmpeg():
        missing.append("an audio decoder (bash desktop/build-ffmpeg.sh, or brew install ffmpeg)")
    if not model_path().exists():
        missing.append(f"the Whisper model ({size_mb()} MB download)")
    ready = not missing
    return {"ready": ready, "engine": f"whisper.cpp ({MODEL['name'].removesuffix('.bin')})" if ready else None,
            "missing": missing, **dl}


# ------------------------------------------------------------------ audio and transcription

def _decode(path: Path) -> bytes:
    exe = ffmpeg()
    if not exe:
        raise Unavailable("No audio decoder found.")
    out = subprocess.run([exe, "-nostdin", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(RATE),
                          "-f", "f32le", "-"], capture_output=True, timeout=600)
    if out.returncode != 0:
        raise Unavailable("This recording could not be read: "
                          + (out.stderr.decode(errors="replace").strip().splitlines() or ["unknown format"])[-1][:200])
    return out.stdout


def duration_seconds(path: Path) -> float | None:
    if shutil.which("ffprobe"):
        try:
            out = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration",
                 "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
                capture_output=True, text=True, timeout=30,
            )
            return round(float(out.stdout.strip()), 1)
        except Exception:
            pass
    try:  # MediaRecorder files often carry no duration, so count the decoded samples.
        return round(len(_decode(path)) / 4 / RATE, 1)
    except Exception:
        return None


_MODEL_OBJ = None
_RUN_LOCK = threading.Lock()


def clean_prompt(prompt: str | None) -> str:
    """Words to listen for, as one short line. Whisper takes it as earlier speech, so it is kept plain."""
    text = " ".join(str(prompt or "").split())
    return text[:PROMPT_CHARS].rsplit(" ", 1)[0] if len(text) > PROMPT_CHARS else text


def _whisper_cpp(path: Path, prompt: str = "") -> str:
    global _MODEL_OBJ
    import numpy as np
    from pywhispercpp.model import Model

    audio = np.frombuffer(_decode(path), dtype=np.float32)
    if audio.size == 0:
        raise Unavailable("No speech found in the file.")
    with _RUN_LOCK:
        if _MODEL_OBJ is None:
            _MODEL_OBJ = Model(str(model_path()), redirect_whispercpp_logs_to=None, print_progress=False,
                               print_realtime=False, n_threads=max(1, min(8, (os.cpu_count() or 4) - 1)))
        # Parameters stay on the model between calls, so the hint is always set, empty or not.
        segments = _MODEL_OBJ.transcribe(audio, language="auto", initial_prompt=prompt)
    return " ".join(s.text.strip() for s in segments).strip()


def transcribe(path: Path, prompt: str | None = None) -> tuple[str, str]:
    """Word for word. `prompt` is vocabulary to listen for (names, reagents, genes); it steers spelling
    and is never added to the text."""
    st = status()
    prompt = clean_prompt(prompt)
    if not st["ready"]:
        raise Unavailable("; ".join(st["missing"]))
    if _use_mlx():
        import mlx_whisper
        text = (mlx_whisper.transcribe(str(path), path_or_hf_repo=MLX_REPO, initial_prompt=prompt or None)
                .get("text") or "").strip()
    else:
        text = _whisper_cpp(path, prompt)
    if not text:
        raise Unavailable("No speech found in the file.")
    return text, st["engine"]
