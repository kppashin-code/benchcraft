"""Sign in with Google, for reading Calendar and sending Gmail.

The OAuth client is the "installed" JSON Google gives for a Desktop app: the one chosen in Settings
(saved as ~/.benchcraft/google-client.json), else the one shipped with the app
(desktop/google-client.json, see planning/connections-setup.md). Sign-in is OAuth 2.0 with
PKCE and a state check; Google redirects back to this server's own port on 127.0.0.1. The tokens
live in ~/.benchcraft/accounts/google/token.json, mode 0600, and never leave this module except as
an Authorization header to Google.
"""
import base64
import datetime as dt
import hashlib
import json
import os
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from email.message import EmailMessage
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse

from . import llm

router = APIRouter()

SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly",
          "https://www.googleapis.com/auth/gmail.send"]
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
CALENDAR = "https://www.googleapis.com/calendar/v3/"
GMAIL_SEND = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
CALLBACK = "/api/web/google/callback"
PENDING_FOR = 600  # seconds a started sign-in waits for Google's redirect

_LOCK = threading.Lock()
_PENDING: dict[str, dict] = {}  # state -> {verifier, redirect_uri, at}


class NotSignedIn(RuntimeError):
    """No Google sign-in, or it was revoked or ran out; sign in again from Settings."""


def client_file() -> Path:
    return llm.ACCOUNTS.parent / "google-client.json"


def bundled_client_file() -> Path:
    """The client shipped with the app: next to the frozen server, else desktop/ in a checkout."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", "")) / "google-client.json"
    return Path(__file__).resolve().parent.parent / "desktop" / "google-client.json"


def token_file() -> Path:
    return llm.ACCOUNTS / "google" / "token.json"


def _parse_client(data, desktop_only: bool = False) -> dict | None:
    c = data.get("installed") if isinstance(data, dict) else None
    if c is None and not desktop_only and isinstance(data, dict):
        c = data.get("web")
    if not isinstance(c, dict) or not isinstance(c.get("client_id"), str) or not c["client_id"].strip():
        return None
    return {"client_id": c["client_id"].strip(), "client_secret": str(c.get("client_secret") or "")}


def _client() -> dict | None:
    for path in (client_file(), bundled_client_file()):
        try:
            got = _parse_client(json.loads(path.read_text()))
        except (OSError, ValueError):
            continue
        if got:
            return got
    return None


def _read_token() -> dict | None:
    try:
        tok = json.loads(token_file().read_text())
    except (OSError, ValueError):
        return None
    return tok if isinstance(tok, dict) and (tok.get("access_token") or tok.get("refresh_token")) else None


def _write_token(tok: dict) -> None:
    path = token_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    _write_private(path, tok)


def _post_form(url: str, fields: dict) -> dict:
    req = urllib.request.Request(url, data=urllib.parse.urlencode(fields).encode(), method="POST",
                                 headers={"Content-Type": "application/x-www-form-urlencoded"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        try:
            err = json.loads(e.read() or b"{}")
        except ValueError:
            err = {}
        raise RuntimeError(str(err.get("error") or f"HTTP {e.code}")) from None
    return json.loads(body or b"{}")


def _email_from_id_token(id_token: str) -> str:
    # The ID token came straight from Google's token endpoint over TLS, so its claims are read
    # without checking the signature (OpenID Connect Core 3.1.3.7).
    try:
        part = id_token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
        return str(claims.get("email") or "")
    except (IndexError, ValueError):
        return ""


def _stamp(got: dict, old: dict | None = None) -> dict:
    tok = dict(old or {})
    tok["access_token"] = got["access_token"]
    tok["expires_at"] = time.time() + int(got.get("expires_in") or 3600)
    if got.get("refresh_token"):
        tok["refresh_token"] = got["refresh_token"]
    if got.get("scope"):
        tok["scope"] = got["scope"]
    if got.get("id_token"):
        tok["email"] = _email_from_id_token(got["id_token"]) or tok.get("email", "")
    return tok


def access_token() -> str:
    """A current access token, refreshed when it is about to run out."""
    with _LOCK:
        tok = _read_token()
        if not tok:
            raise NotSignedIn("Sign in with Google in Settings first.")
        if tok.get("access_token") and float(tok.get("expires_at") or 0) > time.time() + 60:
            return tok["access_token"]
        client = _client()
        if not client or not tok.get("refresh_token"):
            raise NotSignedIn("Google sign-in ran out. Sign in again in Settings.")
        try:
            got = _post_form(TOKEN_URL, {"grant_type": "refresh_token", "refresh_token": tok["refresh_token"], **client})
        except RuntimeError as e:
            if str(e) == "invalid_grant":  # revoked, or the 7-day Testing limit
                raise NotSignedIn("Google sign-in ran out. Sign in again in Settings.") from None
            raise
        tok = _stamp(got, tok)
        _write_token(tok)
        return tok["access_token"]


def _api(url: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method="POST" if body is not None else "GET",
                                 headers={"Authorization": f"Bearer {access_token()}",
                                          **({"Content-Type": "application/json"} if data else {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            msg = (json.loads(e.read() or b"{}").get("error") or {}).get("message") or ""
        except (ValueError, AttributeError):
            msg = ""
        if e.code == 401:
            raise NotSignedIn("Google sign-in ran out. Sign in again in Settings.") from None
        raise RuntimeError(f"Google said no ({e.code}{': ' + msg[:200] if msg else ''}).") from None


def signed_in() -> bool:
    return _read_token() is not None


def status() -> dict:
    tok = _read_token()
    return {"configured": _client() is not None, "connected": tok is not None,
            "email": (tok or {}).get("email") or None,
            "scopes": (tok or {}).get("scope", "").split() if tok else []}


# ----------------------------------------------------------------- calendar

def _local(value: dict) -> tuple[str, bool]:
    if value.get("dateTime"):
        return dt.datetime.fromisoformat(value["dateTime"].replace("Z", "+00:00")).astimezone().isoformat(), False
    return dt.date.fromisoformat(value["date"]).isoformat(), True


def calendar_events(date: str) -> list[dict]:
    """The day's events from the calendars shown in Google Calendar, in the .ics feeds' shape."""
    day = dt.date.fromisoformat(date)
    start = dt.datetime.combine(day, dt.time.min).astimezone()
    end = start + dt.timedelta(days=1)
    cals = _api(CALENDAR + "users/me/calendarList?minAccessRole=reader&maxResults=50").get("items") or []
    cals = [c for c in cals if c.get("selected") or c.get("primary")][:15]
    q = urllib.parse.urlencode({"timeMin": start.isoformat(), "timeMax": end.isoformat(),
                                "singleEvents": "true", "orderBy": "startTime", "maxResults": 100})
    events = []
    for c in cals:
        name = c.get("summaryOverride") or c.get("summary") or "Google Calendar"
        items = _api(CALENDAR + f"calendars/{urllib.parse.quote(c['id'], safe='')}/events?{q}").get("items") or []
        for ev in items:
            if ev.get("status") == "cancelled" or not ev.get("start"):
                continue
            if any(a.get("self") and a.get("responseStatus") == "declined" for a in ev.get("attendees") or []):
                continue
            s, all_day = _local(ev["start"])
            e, _ = _local(ev.get("end") or ev["start"])
            events.append({"calendar": name, "title": ev.get("summary") or "busy", "allDay": all_day,
                           "start": s, "end": e})
    return events


# ----------------------------------------------------------------- gmail

def send_mail(to: str | list[str], subject: str, body: str) -> dict:
    """Sends a plain-text email from the signed-in Google account. Returns Gmail's message id."""
    to = [to] if isinstance(to, str) else list(to)
    if not to or any(not isinstance(a, str) or "@" not in a or "\n" in a or "\r" in a for a in to):
        raise ValueError("That email address does not look right.")
    msg = EmailMessage()
    msg["To"] = ", ".join(a.strip() for a in to)
    msg["Subject"] = subject.replace("\r", " ").replace("\n", " ")
    msg.set_content(body)
    raw = base64.urlsafe_b64encode(msg.as_bytes()).decode().rstrip("=")
    out = _api(GMAIL_SEND, {"raw": raw})
    return {"id": out.get("id", ""), "to": to}


# ----------------------------------------------------------------- routes

def _write_private(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump(data, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def _not_configured():
    raise HTTPException(409, {"code": "not_configured",
                              "detail": "Google sign-in is not set up on this computer yet. Choose Set up "
                                        "next to Google in Settings."})


def _json_only(request: Request) -> None:
    # JSON only, so another website open in the browser cannot post here without a preflight.
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        raise HTTPException(415, {"code": "bad_request", "detail": "Send JSON."})


@router.get("/api/web/google")
def google_status():
    return status()


@router.put("/api/web/google/client")
async def google_set_client(request: Request):
    """Keeps the Desktop client JSON chosen in Settings, so Sign in works on this computer."""
    _json_only(request)
    raw = await request.body()
    try:
        data = json.loads(raw) if len(raw) <= 65536 else None
    except ValueError:
        data = None
    c = _parse_client(data, desktop_only=True)
    if not c or not c["client_id"].endswith(".apps.googleusercontent.com"):
        raise HTTPException(400, {"code": "bad_client",
                                  "detail": "That is not a Google Desktop app client. Download the JSON "
                                            "for a Desktop app client and choose it again."})
    with _LOCK:
        _write_private(client_file(), {"installed": data["installed"]})
    return status()


@router.post("/api/web/google/login")
def google_login(request: Request):
    _json_only(request)
    client = _client()
    if not client:
        _not_configured()
    port = request.url.port or 80
    redirect_uri = f"http://127.0.0.1:{port}{CALLBACK}"
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = secrets.token_urlsafe(32)
    now = time.time()
    with _LOCK:
        for k in [k for k, v in _PENDING.items() if now - v["at"] > PENDING_FOR]:
            del _PENDING[k]
        _PENDING[state] = {"verifier": verifier, "redirect_uri": redirect_uri, "at": now}
    url = AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": client["client_id"], "redirect_uri": redirect_uri, "response_type": "code",
        "scope": " ".join(SCOPES), "state": state, "code_challenge": challenge,
        "code_challenge_method": "S256", "access_type": "offline", "prompt": "consent",
    })
    webbrowser.open(url)
    return {"started": True}


_PAGE = """<!doctype html><meta charset="utf-8"><title>Benchcraft</title>
<body style="font:15px system-ui,sans-serif;margin:15vh auto;max-width:28em;text-align:center;color:#333">
<p>{msg}</p></body>"""


def _page(msg: str, status_code: int = 200) -> HTMLResponse:
    return HTMLResponse(_PAGE.format(msg=msg), status_code=status_code)


@router.get(CALLBACK)
def google_callback(state: str = "", code: str = "", error: str = ""):
    with _LOCK:
        pending = _PENDING.pop(state, None) if state else None
    if not pending or time.time() - pending["at"] > PENDING_FOR:
        return _page("This sign-in link is not the one Benchcraft started, or it ran out. "
                     "Start again from Benchcraft's Settings.", 400)
    if error or not code:
        return _page("Google sign-in was cancelled. You can close this tab.", 400)
    client = _client()
    if not client:
        return _page("Google sign-in is not set up on this computer.", 409)
    try:
        got = _post_form(TOKEN_URL, {"grant_type": "authorization_code", "code": code,
                                     "code_verifier": pending["verifier"],
                                     "redirect_uri": pending["redirect_uri"], **client})
    except (RuntimeError, OSError):
        return _page("Google did not finish the sign-in. Start again from Benchcraft's Settings.", 502)
    if not got.get("access_token"):
        return _page("Google did not finish the sign-in. Start again from Benchcraft's Settings.", 502)
    with _LOCK:
        _write_token(_stamp(got))
    return _page("Signed in to Google. You can close this tab and go back to Benchcraft.")


@router.post("/api/web/google/logout")
def google_logout(request: Request):
    _json_only(request)
    with _LOCK:
        tok = _read_token()
        if tok:
            # Revoking the refresh token ends the whole grant; a failure (offline, already
            # revoked) still signs out here.
            try:
                _post_form(REVOKE_URL, {"token": tok.get("refresh_token") or tok.get("access_token")})
            except (RuntimeError, OSError):
                pass
        token_file().unlink(missing_ok=True)
    return {"signed_out": True}


@router.post("/api/web/google/send")
async def google_send(request: Request):
    """Sends one plain-text email from the signed-in account. The page calls it only when the user
    presses Send on a draft they can see."""
    _json_only(request)
    try:
        b = await request.json()
    except ValueError:
        b = None
    if not isinstance(b, dict) or not all(isinstance(b.get(k), str) for k in ("to", "subject", "body")):
        raise HTTPException(400, {"code": "bad_request", "detail": "Send to, subject and body."})
    if len(b["body"]) > 100_000 or len(b["subject"]) > 500 or len(b["to"]) > 2000:
        raise HTTPException(413, {"code": "too_large", "detail": "This email is too long to send."})
    if not _client():
        _not_configured()
    to = [a.strip() for a in b["to"].replace(";", ",").split(",") if a.strip()]
    try:
        out = await run_in_threadpool(send_mail, to, b["subject"], b["body"])
    except ValueError as e:
        raise HTTPException(400, {"code": "bad_address", "detail": str(e)})
    except NotSignedIn as e:
        raise HTTPException(409, {"code": "not_signed_in", "detail": str(e)})
    except (RuntimeError, OSError) as e:
        raise HTTPException(502, {"code": "send_failed", "detail": str(e)[:300] or "Gmail did not take the email."})
    return {"sent": True, "id": out["id"], "to": out["to"]}
