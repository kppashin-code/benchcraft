"""Sign in with GitHub through the OAuth device flow, so `gh` is not needed.

The OAuth App's client ID is read from ~/.benchcraft/github-client.json (see
planning/connections-setup.md). The token lives in ~/.benchcraft/accounts/github/token.json, mode 0600,
and never leaves this module except as an Authorization header to api.github.com.
"""
import json
import os
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

from fastapi import APIRouter, HTTPException

from . import llm

router = APIRouter()

SCOPE = "repo"  # read private repositories for figures
DEVICE_URL = "https://github.com/login/device/code"
TOKEN_URL = "https://github.com/login/oauth/access_token"
API = "https://api.github.com/"
GRANT = "urn:ietf:params:oauth:grant-type:device_code"

_LOCK = threading.Lock()
_PENDING: dict = {}  # {user_code, verification_uri, expires_at, device_code, interval, stop}
_LOGIN: list[str] = []  # cached login of the stored token


def client_file() -> Path:
    return llm.ACCOUNTS.parent / "github-client.json"


def token_file() -> Path:
    return llm.ACCOUNTS / "github" / "token.json"


def client_id() -> str | None:
    try:
        cid = json.loads(client_file().read_text()).get("client_id")
    except (OSError, ValueError, AttributeError):
        return None
    return cid.strip() if isinstance(cid, str) and cid.strip() else None


def token() -> str | None:
    try:
        tok = json.loads(token_file().read_text()).get("access_token")
    except (OSError, ValueError, AttributeError):
        return None
    return tok if isinstance(tok, str) and tok else None


def _save_token(tok: str, scope: str) -> None:
    path = token_file()
    path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        json.dump({"access_token": tok, "scope": scope, "saved_at": int(time.time())}, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)
    _forget_login()


def _forget_login() -> None:
    _LOGIN.clear()
    from . import helper  # its owner cache belongs to whichever account was signed in
    helper._OWNER.clear()


def _post_form(url: str, data: dict) -> dict:
    req = urllib.request.Request(url, data=urllib.parse.urlencode(data).encode(),
                                 headers={"Accept": "application/json", "User-Agent": "Benchcraft"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def api(path: str, tok: str | None = None):
    """GET api.github.com/<path> with the stored token. Raises RuntimeError with GitHub's message."""
    tok = tok or token()
    if not tok:
        raise RuntimeError("Not signed in to GitHub.")
    req = urllib.request.Request(API + path.lstrip("/"), headers={
        "Accept": "application/vnd.github+json", "Authorization": f"Bearer {tok}",
        "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Benchcraft"})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read().decode()).get("message") or ""
        except (ValueError, AttributeError, OSError):
            msg = ""
        raise RuntimeError(f"GitHub answered {e.code}" + (f": {msg}" if msg else "")) from None
    except urllib.error.URLError as e:
        raise RuntimeError("Could not reach GitHub.") from e


def _gh_bin() -> str | None:
    return shutil.which("gh") or next((p for p in ("/opt/homebrew/bin/gh", "/usr/local/bin/gh") if Path(p).exists()), None)


def _gh_login() -> str | None:
    gh = _gh_bin()
    if not gh:
        return None
    try:
        out = subprocess.run([gh, "api", "user", "--jq", ".login"], capture_output=True, text=True, timeout=20,
                             stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return None
    return out.stdout.strip() or None if out.returncode == 0 else None


def _app_login() -> str | None:
    if not _LOGIN:
        try:
            _LOGIN.append(api("user")["login"])
        except (RuntimeError, KeyError, TypeError):
            return None
    return _LOGIN[0]


def _public_pending() -> dict | None:
    with _LOCK:
        if not _PENDING or _PENDING["expires_at"] <= time.time():
            return None
        return {k: _PENDING[k] for k in ("user_code", "verification_uri", "expires_at")}


def poll(device_code: str, cid: str, interval: int, expires_at: float, stop: threading.Event,
         sleep=time.sleep) -> str:
    """Polls the token endpoint until GitHub answers. Returns 'ok', 'expired', 'denied', 'stopped' or 'error'."""
    while time.time() < expires_at and not stop.is_set():
        sleep(interval)
        if stop.is_set():
            return "stopped"
        try:
            r = _post_form(TOKEN_URL, {"client_id": cid, "device_code": device_code, "grant_type": GRANT})
        except (urllib.error.URLError, OSError, ValueError):
            continue  # a dropped connection: try again next interval
        if r.get("access_token"):
            _save_token(r["access_token"], r.get("scope", ""))
            return "ok"
        err = r.get("error")
        if err == "authorization_pending":
            continue
        if err == "slow_down":
            interval = int(r.get("interval") or interval + 5)
            continue
        if err == "expired_token":
            return "expired"
        if err == "access_denied":
            return "denied"
        return "error"
    return "stopped" if stop.is_set() else "expired"


def _run_poll(p: dict, cid: str) -> None:
    poll(p["device_code"], cid, p["interval"], p["expires_at"], p["stop"])
    with _LOCK:
        if _PENDING.get("device_code") == p["device_code"]:
            _PENDING.clear()


def _not_configured():
    raise HTTPException(409, {"code": "not_configured",
                              "detail": "GitHub sign-in is not set up: add ~/.benchcraft/github-client.json "
                                        "(see planning/connections-setup.md)."})


@router.get("/api/web/github")
def status() -> dict:
    configured = client_id() is not None
    login, via = None, None
    if token():
        login = _app_login()
        via = "app" if login else None
    if not via:
        login = _gh_login()
        via = "gh" if login else None
    return {"configured": configured, "connected": via is not None, "login": login, "via": via,
            "pending": _public_pending()}


@router.post("/api/web/github/login")
def login() -> dict:
    cid = client_id()
    if not cid:
        _not_configured()
    pend = _public_pending()
    if pend:
        return {"user_code": pend["user_code"], "verification_uri": pend["verification_uri"],
                "expires_in": max(0, int(pend["expires_at"] - time.time()))}
    try:
        r = _post_form(DEVICE_URL, {"client_id": cid, "scope": SCOPE})
    except (urllib.error.URLError, OSError, ValueError):
        raise HTTPException(502, {"code": "unreachable", "detail": "Could not reach GitHub."}) from None
    if not r.get("device_code"):
        raise HTTPException(502, {"code": "github_error",
                                  "detail": r.get("error_description") or r.get("error") or "GitHub refused the sign-in."})
    expires_in = int(r.get("expires_in") or 900)
    p = {"user_code": r["user_code"], "verification_uri": r["verification_uri"],
         "expires_at": time.time() + expires_in, "device_code": r["device_code"],
         "interval": int(r.get("interval") or 5), "stop": threading.Event()}
    with _LOCK:
        if _PENDING:
            _PENDING["stop"].set()
        _PENDING.clear()
        _PENDING.update(p)
        p = _PENDING
    threading.Thread(target=_run_poll, args=(dict(p), cid), daemon=True).start()
    try:
        webbrowser.open(r["verification_uri"])
    except Exception:  # no browser: the page shows the link and code anyway
        pass
    return {"user_code": r["user_code"], "verification_uri": r["verification_uri"], "expires_in": expires_in}


@router.post("/api/web/github/logout")
def logout() -> dict:
    with _LOCK:
        if _PENDING:
            _PENDING["stop"].set()
        _PENDING.clear()
    try:
        token_file().unlink()
    except FileNotFoundError:
        pass
    _forget_login()
    return {"signed_out": True}
