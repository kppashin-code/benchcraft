"""The services the Benchcraft web app needs from its server.

The app in web/ keeps all of its logic in the browser. It needs four things from a host:
somewhere to keep records, somewhere to keep files, a model to call, and the page itself.
This module provides them. Records and files live in one SQLite file next to the old
database; see planning/ for moving them to a hosted database with sign-in.
"""

import json
import mimetypes
import re
import sqlite3
import uuid
from pathlib import Path

import anthropic
from fastapi import APIRouter, File, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel

from . import db, llm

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


@router.get("/api/web/ai")
def ai_status(x_anthropic_key: str | None = Header(default=None)):
    if x_anthropic_key:
        return {"source": "your API key", "ready": True}
    if llm.BACKEND == "claude-code":
        return {"source": "the Claude plan signed in on this computer", "ready": bool(llm.CLAUDE_BIN)}
    return {"source": "the server's API key", "ready": bool(llm.os.environ.get("ANTHROPIC_API_KEY"))}


@router.post("/api/web/sample")
def sample(body: SampleIn, x_anthropic_key: str | None = Header(default=None)):
    if len(body.prompt) > 400_000:
        _fail("prompt_too_large", "This is too much to send at once. Nothing was saved.", 413)
    try:
        text = llm.complete(body.prompt, want_json=body.json, api_key=x_anthropic_key)
    except llm.Refused:
        _fail("refused", "The model declined to answer this request. Nothing was saved.")
    except anthropic.AuthenticationError:
        _fail("bad_key", "That Anthropic API key was rejected. Check it and try again.", 401)
    except RuntimeError as e:
        _fail("model_error", str(e))
    if not body.json:
        return {"text": text}
    try:
        return {"json": llm.json_from_text(text)}
    except ValueError:
        _fail("invalid_json", "The answer could not be read as structured output. Nothing was saved. Try again.")
