"""The services the Benchcraft web app needs from its server.

The app in web/ keeps all of its logic in the browser. It needs four things from a host:
somewhere to keep records, somewhere to keep files, a model to call, and the page itself.
This module provides them. Records and files live in one SQLite file next to the old
database; see planning/ for moving them to a hosted database with sign-in.
"""

import importlib
import inspect
import json
import mimetypes
import re
import sqlite3
import threading
import uuid
from pathlib import Path

import anthropic
from fastapi import APIRouter, File, Header, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from pydantic import BaseModel

from . import db, helper, llm, transcribe, zotero

WEB_DB = db.HOME / "benchcraft-web.db"
ASSETS = db.DATA_DIR / "web-assets"
# Records that form the tamper-evident chain: written once, never changed or removed.
# Mirrors CHAINED in web/lib/chain.js.
CHAINED = {"commitment", "challenge", "response", "resolution", "claim_event"}
KIND = re.compile(r"^[a-z_]{1,40}$")
DOC_ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
MAX_UPLOAD = 50 * 1024 * 1024

router = APIRouter()


def _conn() -> sqlite3.Connection:
    c = sqlite3.connect(WEB_DB)
    c.execute(
        "CREATE TABLE IF NOT EXISTS records ("
        " kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,"
        " PRIMARY KEY (kind, id))"
    )
    c.execute(
        "CREATE TABLE IF NOT EXISTS assets ("
        " id TEXT PRIMARY KEY, filename TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL)"
    )
    return c


def _check(kind: str, doc_id: str) -> None:
    if not KIND.match(kind) or not DOC_ID.match(doc_id):
        raise HTTPException(400, "Bad record address.")


# ---------------------------------------------------------------- records

@router.get("/api/web/records")
def all_records():
    with _conn() as c:
        rows = c.execute("SELECT kind, data FROM records").fetchall()
    return [{**json.loads(d), "_t": k} for k, d in rows]


@router.put("/api/web/records/{kind}/{doc_id}")
async def put_record(kind: str, doc_id: str, request: Request):
    _check(kind, doc_id)
    rec = await request.json()
    if not isinstance(rec, dict):
        raise HTTPException(400, "A record must be an object.")
    with _conn() as c:
        exists = c.execute("SELECT 1 FROM records WHERE kind=? AND id=?", (kind, doc_id)).fetchone()
        if exists and kind in CHAINED:
            raise HTTPException(409, "Locked records cannot be changed.")
        c.execute(
            "INSERT OR REPLACE INTO records (kind, id, data) VALUES (?, ?, ?)",
            (kind, doc_id, json.dumps(rec)),
        )
    return {"ok": True}


@router.delete("/api/web/records/{kind}/{doc_id}")
def delete_record(kind: str, doc_id: str):
    _check(kind, doc_id)
    if kind in CHAINED:
        raise HTTPException(409, "Locked records cannot be removed.")
    with _conn() as c:
        c.execute("DELETE FROM records WHERE kind=? AND id=?", (kind, doc_id))
    return {"ok": True}


# ----------------------------------------------------------------- files

@router.post("/api/web/assets")
async def upload_asset(file: UploadFile = File(...)):
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "That file is larger than 50 MB.")
    ASSETS.mkdir(parents=True, exist_ok=True)
    aid = uuid.uuid4().hex
    (ASSETS / aid).write_bytes(data)
    mime = file.content_type or mimetypes.guess_type(file.filename or "")[0] or "application/octet-stream"
    with _conn() as c:
        c.execute(
            "INSERT INTO assets (id, filename, mime, size) VALUES (?, ?, ?, ?)",
            (aid, file.filename or aid, mime, len(data)),
        )
    return {"id": aid, "url": f"/_blob/{aid}"}


@router.get("/_blob/{aid}")
def get_asset(aid: str):
    if not re.fullmatch(r"[0-9a-f]{32}", aid):
        raise HTTPException(404)
    with _conn() as c:
        row = c.execute("SELECT filename, mime FROM assets WHERE id=?", (aid,)).fetchone()
    path = ASSETS / aid
    if not row or not path.exists():
        raise HTTPException(404, "That file is not stored here.")
    return FileResponse(path, media_type=row[1], filename=row[0], content_disposition_type="inline")


@router.delete("/api/web/assets/{aid}")
def delete_asset(aid: str):
    if not re.fullmatch(r"[0-9a-f]{32}", aid):
        raise HTTPException(404)
    with _conn() as c:
        c.execute("DELETE FROM assets WHERE id=?", (aid,))
    (ASSETS / aid).unlink(missing_ok=True)
    return {"ok": True}


# ----------------------------------------------------------------- model

class SampleIn(BaseModel):
    prompt: str
    json: bool = True


def _fail(code: str, detail: str, status: int = 502):
    raise HTTPException(status, {"code": code, "detail": detail})


def _source(x_ai_source: str | None) -> str | None:
    if x_ai_source is None or x_ai_source == "":
        return None
    if x_ai_source not in llm.SOURCES:
        _fail("bad_request", "Unknown model source.", 400)
    return x_ai_source


def ai_choice(x_ai_source: str | None = Header(default=None),
              x_anthropic_key: str | None = Header(default=None),
              x_openai_key: str | None = Header(default=None)) -> dict:
    """The source chosen for this one request and any key that came with it, for routes that
    call the model on the server. Nothing here is stored or logged."""
    return {"source": _source(x_ai_source), "api_key": x_anthropic_key or None,
            "openai_key": x_openai_key or None}


def _account(provider: str) -> dict:
    """A plan signed in on this computer: the Claude CLI or the Codex CLI."""
    acc = llm.claude_account() if provider == "claude" else llm.codex_account()
    plan = acc["plan"]
    label = ("ChatGPT plan" if plan else "") if provider == "chatgpt" else (f"Claude {plan.capitalize()} plan" if plan else "")
    return {
        "source": label, "ready": acc["signed_in"], "installed": acc["installed"],
        "plan": plan.capitalize() if provider == "claude" else plan, "waiting": llm.login_waiting(provider),
    }


@router.get("/api/web/ai")
def ai_status(check: bool = False,
              x_anthropic_key: str | None = Header(default=None),
              x_openai_key: str | None = Header(default=None),
              x_ai_source: str | None = Header(default=None)):
    source = _source(x_ai_source)
    if source in ("claude", "chatgpt"):
        return _account(source)
    # ?check=1 asks the provider whether the key works, without running a model.
    key = x_anthropic_key if source == "api" else x_openai_key if source == "openai" else None
    if check and key:
        try:
            llm.check_key(source, key)
        except llm.BadKey as e:
            _fail("bad_key", llm._scrub(str(e)), 401)
        except RuntimeError as e:
            _fail("model_error", llm._scrub(str(e)))
    if source == "api":
        return {"source": "your API key", "ready": bool(x_anthropic_key)}
    if source == "openai":
        return {"source": "your OpenAI API key", "ready": bool(x_openai_key)}
    if x_anthropic_key:
        return {"source": "your API key", "ready": True}
    # No source chosen: the backend this server was started with answers. "default" says which,
    # so Settings can show it as the picked row.
    if llm.BACKEND == "claude-code":
        acc = llm.claude_account()
        if not acc["signed_in"]:
            return {"source": "", "ready": False, "default": "claude",
                    "detail": llm.NOT_SIGNED_IN if acc["installed"] else ""}
        plan = acc["plan"].capitalize()
        return {"source": f"your Claude {plan} plan" if plan else "Claude Code on this computer",
                "ready": True, "default": "claude"}
    return {"source": "the server's API key", "ready": bool(llm.os.environ.get("ANTHROPIC_API_KEY")),
            "default": "api"}


# Sign in to a plan from the page: starts the provider's own CLI sign-in, which opens the
# browser. The page then polls GET /api/web/ai with X-AI-Source until it reports ready.
@router.post("/api/web/ai/{provider}/login")
def ai_login(provider: str, request: Request):
    if provider not in ("claude", "chatgpt"):
        _fail("not_found", "No such account.", 404)
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        _fail("bad_request", "Send JSON.", 415)
    if not llm.start_login(provider):
        _fail("not_installed", "Not installed.", 404)
    return {"started": True, "waiting": llm.login_waiting(provider)}


# Signs the plan out of Benchcraft only: its own sign-in folder, not the rest of the computer.
@router.post("/api/web/ai/{provider}/logout")
def ai_logout(provider: str, request: Request):
    if provider not in ("claude", "chatgpt"):
        _fail("not_found", "No such account.", 404)
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        _fail("bad_request", "Send JSON.", 415)
    try:
        llm.logout(provider)
    except FileNotFoundError:
        _fail("not_installed", "Not installed.", 404)
    except RuntimeError:
        _fail("logout_failed", "Sign-out did not finish. Try again.", 502)
    return {"signed_out": True}


def _api_message(e: anthropic.APIStatusError) -> str:
    body = e.body if isinstance(e.body, dict) else {}
    err = body.get("error") if isinstance(body.get("error"), dict) else body
    return llm._scrub(str((err or {}).get("message") or ""))[:300]


@router.post("/api/web/sample")
def sample(body: SampleIn, x_anthropic_key: str | None = Header(default=None),
           x_openai_key: str | None = Header(default=None),
           x_ai_source: str | None = Header(default=None)):
    if len(body.prompt) > 400_000:
        _fail("prompt_too_large", "This is too much to send at once. Nothing was saved.", 413)
    source = _source(x_ai_source)
    try:
        text = llm.complete(body.prompt, want_json=body.json, api_key=x_anthropic_key,
                            source=source, openai_key=x_openai_key)
    except llm.Refused:
        _fail("refused", "The model declined to answer this request. Nothing was saved.")
    except anthropic.AuthenticationError as e:
        _fail("bad_key", _api_message(e) or "That Anthropic API key was rejected. Check it and try again.", 401)
    except llm.BadKey as e:
        _fail("bad_key", str(e) or "That OpenAI API key was rejected. Check it and try again.", 401)
    except RuntimeError as e:
        _fail("model_error", llm._scrub(str(e)))
    if not body.json:
        return {"text": text}
    try:
        return {"json": llm.json_from_text(text)}
    except ValueError:
        _fail("invalid_json", "The answer could not be read as structured output. Nothing was saved. Try again.")


# ----------------------------------------------------------------- this computer
# Zotero, GitHub (through `gh`), literature search and calendar links, from benchcraft/helper.py.

@router.post("/api/web/helper/{tool}")
async def call_helper(tool: str, request: Request):
    fn = helper.TOOLS.get(tool)
    if not fn:
        _fail("unknown_tool", f"Benchcraft has no {tool!r} here.", 404)
    # JSON only, so another website open in the browser cannot post here without a preflight.
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        _fail("bad_request", "Send JSON.", 415)
    args = await request.json()
    if not isinstance(args, dict):
        _fail("bad_request", "Arguments must be an object.", 400)
    # Bind first, so only wrong arguments are a 400; a TypeError inside the tool is its own error.
    try:
        inspect.signature(fn).bind(**args)
    except TypeError as e:
        _fail("bad_request", str(e), 400)
    try:
        return {"payload": await run_in_threadpool(fn, **args)}
    except helper.BadArgument as e:  # an argument the tool refused, such as a bad repository name
        _fail("bad_request", str(e)[:300], 400)
    except zotero.Unavailable as e:
        _fail("not_available", str(e), 503)
    except Exception as e:  # gh not signed in, a feed that will not load, a bad date
        _fail("helper_error", str(e)[:300])


# ----------------------------------------------------------------- transcription
# Voice memos are transcribed word for word on this computer (mlx-whisper), never summarised.

_INSTALL: dict = {"running": False, "error": ""}


def _install_engine() -> None:
    import subprocess
    import sys
    req = db.ROOT / "requirements-voice.txt"
    try:
        out = subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req)],
                             capture_output=True, text=True, timeout=1800)
        _INSTALL["error"] = "" if out.returncode == 0 else (out.stderr.strip().splitlines() or ["pip failed"])[-1][:300]
    except Exception as e:
        _INSTALL["error"] = str(e)[:300]
    finally:
        importlib.invalidate_caches()
        _INSTALL["running"] = False


def _cannot_install() -> list[str]:
    """Why "Turn on" cannot finish here, so it is not offered as if it could. pip installs only
    mlx-whisper: it needs Apple silicon and ffmpeg, and a packaged app (PyInstaller) has no pip
    and no requirements-voice.txt, where sys.executable is the app itself."""
    import platform
    import shutil
    import sys
    why = []
    if getattr(sys, "frozen", False):
        why.append("This build of Benchcraft cannot install the transcription engine itself.")
    if sys.platform != "darwin" or platform.machine() != "arm64":
        why.append("Transcription on this computer needs a Mac with Apple silicon.")
    if not shutil.which("ffmpeg"):
        why.append("ffmpeg is missing. In a terminal run: brew install ffmpeg, then try again.")
    return why


@router.get("/api/web/transcription")
def transcription_status():
    st = transcribe.status()
    err = _INSTALL["error"]
    if not st["ready"] and not _INSTALL["running"] and not err:
        err = " ".join(_cannot_install())
    return {**st, "installing": _INSTALL["running"], "install_error": err}


@router.post("/api/web/transcription/turn-on")
def transcription_turn_on(request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        _fail("bad_request", "Send JSON.", 415)
    if not transcribe.status()["ready"] and not _INSTALL["running"]:
        if not _cannot_install():
            _INSTALL.update(running=True, error="")
            threading.Thread(target=_install_engine, daemon=True).start()
    return transcription_status()


@router.post("/api/web/transcribe/{aid}")
async def transcribe_asset(aid: str, request: Request):
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        _fail("bad_request", "Send JSON.", 415)
    if not re.fullmatch(r"[0-9a-f]{32}", aid) or not (ASSETS / aid).exists():
        _fail("not_found", "That recording is not stored here.", 404)
    try:
        text, engine = await run_in_threadpool(transcribe.transcribe, ASSETS / aid)
    except transcribe.Unavailable as e:
        _fail("not_available", str(e), 503)
    return {"text": text, "engine": engine, "duration_s": transcribe.duration_seconds(ASSETS / aid)}
