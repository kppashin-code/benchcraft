"""The Benchcraft server, as the desktop app starts it: one process on 127.0.0.1."""

import argparse
import os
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
    bundled = getattr(sys, "_MEIPASS", None)
    if bundled:
        os.environ.setdefault("BENCHCRAFT_WEB", str(Path(bundled) / "web"))
    import uvicorn
    from benchcraft.app import app

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
