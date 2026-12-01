"""The Benchcraft server, as the desktop app starts it: one process on 127.0.0.1."""

import argparse
import os
import subprocess
import sys
import threading
import time
from pathlib import Path


def _exit_with_parent() -> None:
    # If the app is closed or killed, the server goes with it instead of staying behind.
    parent = os.getppid()
    while True:
        time.sleep(2)
        if os.getppid() != parent:
            os._exit(0)


def _adopt_login_path() -> None:
    # An app opened from the Dock or Finder gets a bare PATH (/usr/bin:/bin:...), so tools the
    # person installed (claude, gh, ffmpeg) are not found. Take the PATH their login shell sets,
    # and the usual install folders, before anything looks a tool up.
    dirs = []
    shell = os.environ.get("SHELL") or "/bin/zsh"
    try:
        out = subprocess.run(
            [shell, "-ilc", 'printf "\\n__BC__%s__BC__" "$PATH"'],
            capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        ).stdout
        if "__BC__" in out:
            dirs += out.split("__BC__")[-2].split(os.pathsep)
    except (OSError, subprocess.SubprocessError):
        pass
    home = Path.home()
    dirs += [str(home / ".local/bin"), str(home / ".claude/local"), "/opt/homebrew/bin", "/usr/local/bin"]
    seen, path = set(), []
    for d in os.environ.get("PATH", "").split(os.pathsep) + dirs:
        if d and d not in seen:
            seen.add(d)
            path.append(d)
    os.environ["PATH"] = os.pathsep.join(path)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--home", default="")
    args = ap.parse_args()
    if args.home:
        Path(args.home).mkdir(parents=True, exist_ok=True)
        os.environ["BENCHCRAFT_HOME"] = args.home
    if os.environ.get("BENCHCRAFT_DESKTOP"):
        threading.Thread(target=_exit_with_parent, daemon=True).start()
    if sys.platform != "win32":
        _adopt_login_path()
    bundled = getattr(sys, "_MEIPASS", None)
    if bundled:
        os.environ.setdefault("BENCHCRAFT_WEB", str(Path(bundled) / "web"))
    import uvicorn
    from benchcraft.app import app

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
