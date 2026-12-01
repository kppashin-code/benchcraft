"""Zotero through its web API, for people without the Zotero app on this computer.

The key lives in ~/.benchcraft/accounts/zotero/key.json (mode 0600) and is never sent to the
page. benchcraft/zotero.py reads the local zotero.sqlite whenever it is there and only falls
back to these functions when it is not, so both return the same shapes."""

import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import llm
from .zotero import FIELDS, Unavailable, _clean

API = "https://api.zotero.org"
TTL = 60  # seconds a response stays in memory
PAGE = 100  # the most the API returns per request
LIBRARY_NAME = "Zotero web library"

_cache: dict[str, tuple[float, object, dict]] = {}
_lock = threading.Lock()


# ---------- the key ----------

def key_file() -> Path:
    return llm.ACCOUNTS / "zotero" / "key.json"


def saved_key() -> dict | None:
    try:
        d = json.loads(key_file().read_text())
    except (OSError, ValueError):
        return None
    if isinstance(d, dict) and d.get("key") and d.get("user_id"):
        return {"key": str(d["key"]), "user_id": str(d["user_id"])}
    return None


def save_key(key: str, user_id: str) -> None:
    p = key_file()
    p.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = p.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        if hasattr(os, "fchmod"):  # not on Windows, where the mode bits mean little anyway
            os.fchmod(fd, 0o600)
        os.write(fd, json.dumps({"key": key, "user_id": str(user_id)}).encode())
    finally:
        os.close(fd)
    os.replace(tmp, p)
    clear_cache()


def forget_key() -> None:
    try:
        key_file().unlink()
    except FileNotFoundError:
        pass
    clear_cache()


def clear_cache() -> None:
    with _lock:
        _cache.clear()


# ---------- HTTP ----------

def _http(url: str, key: str) -> tuple[int, dict, object]:
    """One GET. Returns (status, headers, parsed JSON or None). Tests replace this."""
    req = urllib.request.Request(url, headers={
        "Zotero-API-Key": key, "Zotero-API-Version": "3", "Accept": "application/json",
        "User-Agent": "Benchcraft",
    })
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read()
            return r.status, {k.lower(): v for k, v in r.headers.items()}, json.loads(body or b"null")
    except urllib.error.HTTPError as e:
        return e.code, {k.lower(): v for k, v in (e.headers or {}).items()}, None


def _get(path: str, key: str, params: dict | None = None) -> tuple[object, dict]:
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    now = time.monotonic()
    with _lock:
        hit = _cache.get(url)
        if hit and now - hit[0] < TTL:
            return hit[1], hit[2]
    try:
        code, headers, data = _http(url, key)
    except (OSError, ValueError) as e:
        raise Unavailable(f"Could not reach Zotero: {e}") from None
    if code in (401, 403):
        raise Unavailable("Zotero refused the saved API key. Add a new key in Settings.")
    if code == 404:
        return None, headers
    if code >= 400:
        raise Unavailable(f"Zotero answered {code}. Try again in a moment.")
    with _lock:
        _cache[url] = (now, data, headers)
    return data, headers


def _all(path: str, key: str, params: dict | None = None) -> list:
    out: list = []
    start = 0
    while True:
        data, headers = _get(path, key, {**(params or {}), "format": "json", "limit": PAGE, "start": start})
        page = data or []
        out.extend(page)
        total = int(headers.get("total-results") or 0)
        start += PAGE
        if len(page) < PAGE or (total and start >= total):
            return out


def _account() -> tuple[str, str]:
    k = saved_key()
    if not k:
        raise Unavailable("No Zotero library on this computer and no Zotero API key. Add one in Settings.")
    return k["key"], f"/users/{k['user_id']}"


def check_key(key: str) -> str:
    """The user ID a key belongs to, or ValueError if Zotero does not accept it."""
    key = (key or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{8,64}", key):
        raise ValueError("That does not look like a Zotero API key.")
    try:
        code, _, data = _http(f"{API}/keys/{urllib.parse.quote(key)}", key)
    except (OSError, ValueError) as e:
        raise Unavailable(f"Could not reach Zotero: {e}") from None
    if code in (400, 401, 403, 404) or not isinstance(data, dict) or not data.get("userID"):
        raise ValueError("Zotero does not know that key.")
    if code >= 400:
        raise Unavailable(f"Zotero answered {code}. Try again in a moment.")
    if not (data.get("access") or {}).get("user", {}).get("library"):
        raise ValueError("That key cannot read your library. Give it library access on zotero.org.")
    return str(data["userID"])


# ---------- the library, in the shapes benchcraft/zotero.py returns ----------

def status() -> dict:
    k = saved_key()
    if not k:
        return {"ready": False, "library": "", "detail": "", "via": None}
    try:
        _, headers = _get(f"/users/{k['user_id']}/items/top", k["key"],
                          {"format": "keys", "limit": 1, "itemType": "-attachment"})
        n = int(headers.get("total-results") or 0)
        return {"ready": True, "library": LIBRARY_NAME, "items": n, "detail": "", "via": "web"}
    except Unavailable as e:
        return {"ready": False, "library": LIBRARY_NAME, "detail": str(e), "via": "web"}


def collections() -> list[dict]:
    key, base = _account()
    out = [
        {"key": c["key"], "name": (c.get("data") or {}).get("name", ""),
         "n": (c.get("meta") or {}).get("numItems", 0)}
        for c in _all(base + "/collections", key)
    ]
    return sorted(out, key=lambda c: c["name"])


def _year(d: dict, meta: dict) -> str:
    parsed = (meta or {}).get("parsedDate") or ""
    if parsed[:4].isdigit():
        return parsed[:4]
    m = re.search(r"\b(\d{4})\b", d.get("date") or "")
    return m.group(1) if m else ""


def _creator(c: dict) -> str:
    return (c.get("lastName") or c.get("firstName") or c.get("name") or "").strip()


def _library(key: str, base: str) -> tuple[list[dict], dict[str, list[dict]]]:
    """Every item, and children (notes, attachments, annotations) grouped by parent key."""
    everything = []
    for x in _all(base + "/items", key):
        d = dict(x.get("data") or {})
        d["_meta"] = x.get("meta") or {}
        d.setdefault("key", x.get("key"))
        everything.append(d)
    children: dict[str, list[dict]] = {}
    for d in everything:
        if d.get("parentItem"):
            children.setdefault(d["parentItem"], []).append(d)
    return everything, children


def _shape(d: dict, children: dict[str, list[dict]]) -> dict:
    kids = children.get(d["key"], [])
    attachments = [k for k in kids if k.get("itemType") == "attachment"]
    notes = [k["note"] for k in kids if k.get("itemType") == "note" and k.get("note")]
    anns = [
        {"text": a.get("annotationText") or "", "comment": a.get("annotationComment") or "",
         "page": a.get("annotationPageLabel") or ""}
        for att in attachments for a in children.get(att["key"], [])
        if a.get("itemType") == "annotation"
    ]
    tags = [t["tag"] for t in d.get("tags") or [] if t.get("tag")]
    creators = [_creator(c) for c in d.get("creators") or []]
    return {
        "key": d["key"],
        "type": d.get("itemType", ""),
        "title": d.get("title", ""),
        "abstract": d.get("abstractNote", ""),
        "date": _year(d, d.get("_meta") or {}),
        "doi": d.get("DOI", ""),
        "url": d.get("url", ""),
        "journal": d.get("publicationTitle", ""),
        "pmid": d.get("PMID", ""),
        "authors": creators[:3],
        "more_authors": max(0, len(creators) - 3),
        "tags": tags,
        "notes": notes,
        "annotations": anns,
        "engaged": bool(tags or notes or anns),
        "has_pdf": any(_stored_pdf(a) for a in attachments),
    }


def _stored_pdf(att: dict) -> bool:
    return att.get("contentType") == "application/pdf" and att.get("linkMode") in (
        "imported_file", "imported_url")


def items(collection_key: str | None = None, engaged_only: bool = False) -> list[dict]:
    key, base = _account()
    everything, children = _library(key, base)
    out = []
    for d in everything:
        if d.get("parentItem") or d.get("itemType") in ("attachment", "note", "annotation"):
            continue
        if d.get("deleted"):
            continue
        if collection_key and collection_key not in (d.get("collections") or []):
            continue
        if not d.get("title"):
            continue
        it = _shape(d, children)
        if engaged_only and not it["engaged"]:
            continue
        out.append(it)
    out.sort(key=lambda x: (not x["engaged"], x["title"].lower()))
    return out


def item(key: str) -> dict | None:
    for it in items():
        if it["key"] == key:
            return it
    return None


def _plain(html: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html or "")).strip()


def source_text(key: str, max_chars: int = 60000) -> tuple[str, str]:
    api_key, base = _account()
    everything, children = _library(api_key, base)
    d = next((x for x in everything if x.get("key") == key), None)
    if not d:
        raise Unavailable("No such item in your Zotero library.")
    for att in children.get(key, []):
        if att.get("itemType") != "attachment" or att.get("contentType") != "application/pdf":
            continue
        data, _ = _get(f"{base}/items/{att['key']}/fulltext", api_key)
        text = _clean((data or {}).get("content") or "").strip() if isinstance(data, dict) else ""
        if len(text) > 400:
            return text[:max_chars], f"full text, {att.get('filename') or att.get('title') or 'PDF'}"
    abstract = (d.get("abstractNote") or "").strip()
    notes = [_plain(k.get("note", "")) for k in children.get(key, []) if k.get("itemType") == "note"]
    notes = [n for n in notes if n]
    if abstract and notes:
        return ("\n\n".join([abstract, *notes]))[:max_chars], "abstract and notes"
    if abstract:
        return abstract[:max_chars], "abstract only"
    if notes:
        return ("\n\n".join(notes))[:max_chars], "notes only"
    raise Unavailable(
        "No readable text for this item. Zotero has no indexed full text, abstract or notes for it."
    )


# ---------- routes ----------

router = APIRouter()


class KeyBody(BaseModel):
    key: str


def _status() -> dict:
    from . import zotero  # zotero imports this module, so not at the top

    return zotero.status()


@router.put("/api/web/zotero/key")
def put_key(body: KeyBody):
    try:
        user_id = check_key(body.key)
    except ValueError as e:
        raise HTTPException(400, {"code": "bad_key", "detail": str(e)})
    except Unavailable as e:
        raise HTTPException(502, {"code": "unreachable", "detail": str(e)})
    save_key(body.key.strip(), user_id)
    return _status()


@router.delete("/api/web/zotero/key")
def delete_key():
    forget_key()
    return _status()
