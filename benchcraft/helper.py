"""What Benchcraft reaches on this computer: Zotero, literature search, GitHub through the
`gh` command, and calendar links. Plain functions, so the web server (benchcraft/web.py) and
the MCP helper (benchcraft/local_mcp.py) share them."""

import base64
import datetime as dt
import json
import re
import shutil
import subprocess
import urllib.request
from pathlib import Path

from benchcraft import google, literature, zotero


def zotero_status() -> dict:
    return zotero.status()


def zotero_collections() -> dict:
    return {"collections": zotero.collections()}


def zotero_items(collection: str = "", engaged_only: bool = False) -> dict:
    return {"items": zotero.items(collection_key=collection or None, engaged_only=engaged_only)}


def zotero_item(key: str) -> dict:
    return zotero.item(key) or {}


def zotero_text(key: str) -> dict:
    text, source = zotero.source_text(key)
    return {"text": text, "source": source}


def _library() -> list[dict]:
    try:
        return zotero.items() if zotero.status()["ready"] else []
    except zotero.Unavailable:
        return []


def _matches(query: str, items: list[dict], limit: int = 8) -> list[dict]:
    words = [w.lower() for w in re.findall(r"[A-Za-z0-9-]{3,}", query) if w.upper() not in {"AND", "OR", "NOT"}]
    if not words:
        return []
    scored = []
    for it in items:
        hay = " ".join([it.get("title", ""), it.get("abstract", ""), " ".join(it.get("tags", []))]).lower()
        n = sum(w in hay for w in words)
        if n:
            scored.append((n, it))
    scored.sort(key=lambda x: -x[0])
    return [it for _, it in scored[:limit]]


def literature_search(query: str, include_preprints: bool = False, reviews_only: bool = False) -> dict:
    out = literature.search(query, include_preprints=include_preprints, reviews_only=reviews_only)
    lib = _library()
    have = {i["doi"].lower() for i in lib if i.get("doi")}
    for r in out["results"]:
        r["in_my_library"] = bool(r["doi"]) and r["doi"].lower() in have
    out["library_matches"] = _matches(query, lib)
    return out


_OWNER: list[str] = []
IMAGES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".gif": "image/gif", ".webp": "image/webp"}
GH = shutil.which("gh") or "/opt/homebrew/bin/gh"


def _gh(path: str):
    # Benchcraft's own GitHub sign-in first (REST over HTTPS), then the `gh` CLI as the fallback.
    from benchcraft import github_auth
    tok = github_auth.token()
    if tok:
        return github_auth.api(path, tok)
    out = subprocess.run([GH, "api", path], capture_output=True, text=True, timeout=90)
    if out.returncode:
        raise RuntimeError(out.stderr.strip() or "gh api failed")
    return json.loads(out.stdout)


def _owner() -> str:
    if not _OWNER:
        _OWNER.append(_gh("user")["login"])
    return _OWNER[0]


def _full(repo: str) -> str:
    # Every GitHub tool goes through here: a plain owner/name, nothing that climbs to another endpoint.
    if not isinstance(repo, str) or not _REPO.match(repo) or ".." in repo.split("/"):
        raise BadArgument("That is not a repository name.")
    return repo if "/" in repo else f"{_owner()}/{repo}"


def github_repos() -> dict:
    rows = _gh("user/repos?per_page=100&sort=updated&affiliation=owner")
    return {"repos": [{"name": r["name"], "full_name": r["full_name"], "private": r["private"], "updated": r["updated_at"][:10],
                       "description": r.get("description") or "", "branch": r["default_branch"]} for r in rows]}


def github_figures(repo: str, under: str = "") -> dict:
    full = _full(repo)
    branch = _gh(f"repos/{full}")["default_branch"]
    tree = _gh(f"repos/{full}/git/trees/{branch}?recursive=1")
    under = under.strip("/")
    figs = [{"path": t["path"], "size": t.get("size", 0), "sha": t["sha"]} for t in tree.get("tree", [])
            if t["type"] == "blob" and any(t["path"].lower().endswith(x) for x in IMAGES)
            and (not under or t["path"].startswith(under + "/")) and t.get("size", 0) <= 15_000_000]
    figs.sort(key=lambda f: f["path"])
    return {"repo": full, "branch": branch, "figures": figs[:400], "truncated": len(figs) > 400}


class BadArgument(ValueError):
    """An argument a tool refuses outright; the route answers 400."""


_REPO = re.compile(r"^[\w.-]+(/[\w.-]+)?$")


def github_figure(repo: str, path: str) -> dict:
    # Both go into a GitHub API path: no climbing out of the repository, no query or fragment.
    if not isinstance(path, str) or not path or ".." in path or "?" in path or "#" in path:
        raise BadArgument("That is not a file path in the repository.")
    full = _full(repo)
    meta = _gh(f"repos/{full}/contents/{path}")
    data = meta.get("content") or _gh(f"repos/{full}/git/blobs/{meta['sha']}")["content"]
    ext = "." + path.rsplit(".", 1)[-1].lower()
    return {"repo": full, "path": path, "sha": meta["sha"], "mime": IMAGES.get(ext, "application/octet-stream"),
            "url": meta.get("html_url", ""), "base64": data.replace("\n", "")}


# Calendar links (Outlook "publish calendar", or any .ics address) are kept on this Mac only.
FEEDS = Path.home() / ".benchcraft" / "calendars.json"


def _feeds() -> list[dict]:
    try:
        return json.loads(FEEDS.read_text())["feeds"]
    except (FileNotFoundError, KeyError, json.JSONDecodeError):
        return []


def _save_feeds(feeds: list[dict]) -> None:
    FEEDS.parent.mkdir(parents=True, exist_ok=True)
    FEEDS.write_text(json.dumps({"feeds": feeds}, indent=2))
    FEEDS.chmod(0o600)


def calendar_feeds() -> dict:
    return {"feeds": [{"name": f["name"]} for f in _feeds()]}


def calendar_feed_add(name: str, url: str) -> dict:
    url = url.strip().replace("webcal://", "https://", 1)
    if not url.startswith("https://"):
        raise ValueError("Use the https or webcal link the calendar gives you.")
    feeds = [f for f in _feeds() if f["name"] != name.strip()] + [{"name": name.strip() or "Calendar", "url": url}]
    _save_feeds(feeds)
    return calendar_feeds()


def calendar_feed_remove(name: str) -> dict:
    _save_feeds([f for f in _feeds() if f["name"] != name])
    return calendar_feeds()


def calendar_feed_events(date: str) -> dict:
    day = dt.date.fromisoformat(date)
    start = dt.datetime.combine(day, dt.time.min).astimezone()
    end = start + dt.timedelta(days=1)
    events, errors = [], []
    for f in _feeds():
        try:
            # Only calendar links need these, so a missing package never hides Google Calendar.
            import icalendar
            import recurring_ical_events

            req = urllib.request.Request(f["url"], headers={"User-Agent": "Benchcraft/0.1"})
            with urllib.request.urlopen(req, timeout=30) as r:
                cal = icalendar.Calendar.from_ical(r.read())
            for ev in recurring_ical_events.of(cal).between(start, end):
                s, e = ev.get("DTSTART").dt, (ev.get("DTEND") or ev.get("DTSTART")).dt
                all_day = not isinstance(s, dt.datetime)
                if not all_day:
                    s, e = s.astimezone(), e.astimezone()
                status = str(ev.get("STATUS") or "").upper()
                if status == "CANCELLED":
                    continue
                events.append({"calendar": f["name"], "title": str(ev.get("SUMMARY") or "busy"), "allDay": all_day,
                               "start": s.isoformat(), "end": e.isoformat()})
        except Exception as err:
            errors.append({"calendar": f["name"], "error": str(err)[:200]})
    if google.signed_in():
        try:
            events += google.calendar_events(date)
        except Exception as err:
            errors.append({"calendar": "Google Calendar", "error": str(err)[:200]})
    events.sort(key=lambda x: x["start"])
    return {"events": events, "errors": errors}


# The tools the page may call, by name.
TOOLS = {"zotero_status": zotero_status, "zotero_collections": zotero_collections, "zotero_items": zotero_items, "zotero_item": zotero_item, "zotero_text": zotero_text, "literature_search": literature_search, "github_repos": github_repos, "github_figures": github_figures, "github_figure": github_figure, "calendar_feeds": calendar_feeds, "calendar_feed_add": calendar_feed_add, "calendar_feed_remove": calendar_feed_remove, "calendar_feed_events": calendar_feed_events}
