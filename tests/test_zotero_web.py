"""Zotero through a web API key. No network: the HTTP call is replaced with canned answers.

Run: .venv/bin/python -m unittest discover -s tests
"""

import json
import os
import sqlite3
import stat
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

from benchcraft import llm, zotero, zotero_web

KEY = "notarealkey" * 2  # a stand-in; the server only checks 8 to 64 letters or digits
USER = "4242"
REAL_HTTP = zotero_web._http
LONG_TEXT = "Organoids grew in soft gels. " * 40


def web_library() -> dict:
    """The same two papers the local fixture holds, as api.zotero.org returns them."""
    def it(key, data, meta=None):
        return {"key": key, "data": {"key": key, **data}, "meta": meta or {}}

    items = [
        it("P1", {"itemType": "journalArticle", "title": "Soft gels", "abstractNote": "Gels.",
                  "date": "March 2021", "DOI": "10.1/x", "url": "https://x", "publicationTitle": "Cell",
                  "creators": [{"firstName": "A", "lastName": "Ng"}, {"name": "Lab Consortium"},
                               {"lastName": "Ode"}, {"lastName": "Fourth"}],
                  "tags": [{"tag": "gel"}], "collections": ["C1"]}, {"parsedDate": "2021-03"}),
        it("P2", {"itemType": "book", "title": "Another", "abstractNote": "", "date": "2019",
                  "creators": [], "tags": [], "collections": []}),
        it("N1", {"itemType": "note", "parentItem": "P1", "note": "<p>Check the <b>batch</b></p>"}),
        it("A1", {"itemType": "attachment", "parentItem": "P1", "contentType": "application/pdf",
                  "linkMode": "imported_file", "filename": "ng.pdf"}),
        it("AN1", {"itemType": "annotation", "parentItem": "A1", "annotationText": "key line",
                   "annotationComment": "why", "annotationPageLabel": "3"}),
    ]
    return {
        f"/users/{USER}/items": items,
        f"/users/{USER}/items/top": items[:2],
        f"/users/{USER}/collections": [{"key": "C1", "data": {"name": "Gels"}, "meta": {"numItems": 1}}],
        f"/users/{USER}/items/A1/fulltext": {"content": LONG_TEXT},
    }


class FakeZotero:
    """Stands in for zotero_web._http. Pages lists by limit/start like the real API."""

    def __init__(self, library=None, keys=None):
        self.library = library if library is not None else web_library()
        self.keys = keys if keys is not None else {
            KEY: {"userID": int(USER), "access": {"user": {"library": True}}}}
        self.calls = []

    def __call__(self, url, key):
        from urllib.parse import parse_qs, urlparse

        self.calls.append(url)
        u = urlparse(url)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.startswith("/keys/"):
            k = u.path.split("/")[-1]
            return (200, {}, self.keys[k]) if k in self.keys else (403, {}, None)
        if key not in self.keys:
            return 403, {}, None
        if u.path not in self.library:
            return 404, {}, None
        data = self.library[u.path]
        if isinstance(data, list):
            total = len(data)
            start, limit = int(q.get("start", 0)), int(q.get("limit", 100))
            return 200, {"total-results": str(total)}, data[start:start + limit]
        return 200, {}, data


def make_local_db(path: Path) -> None:
    """A minimal zotero.sqlite holding the same two papers."""
    c = sqlite3.connect(path)
    c.executescript("""
        CREATE TABLE itemTypes (itemTypeID INTEGER PRIMARY KEY, typeName TEXT);
        CREATE TABLE items (itemID INTEGER PRIMARY KEY, itemTypeID INT, key TEXT);
        CREATE TABLE deletedItems (itemID INT);
        CREATE TABLE fields (fieldID INTEGER PRIMARY KEY, fieldName TEXT);
        CREATE TABLE itemDataValues (valueID INTEGER PRIMARY KEY, value TEXT);
        CREATE TABLE itemData (itemID INT, fieldID INT, valueID INT);
        CREATE TABLE creators (creatorID INTEGER PRIMARY KEY, firstName TEXT, lastName TEXT);
        CREATE TABLE itemCreators (itemID INT, creatorID INT, orderIndex INT);
        CREATE TABLE tags (tagID INTEGER PRIMARY KEY, name TEXT);
        CREATE TABLE itemTags (itemID INT, tagID INT);
        CREATE TABLE itemNotes (itemID INT, parentItemID INT, note TEXT);
        CREATE TABLE itemAttachments (itemID INT, parentItemID INT, contentType TEXT, path TEXT);
        CREATE TABLE itemAnnotations (itemID INT, parentItemID INT, text TEXT, comment TEXT, pageLabel TEXT);
        CREATE TABLE collections (collectionID INTEGER PRIMARY KEY, collectionName TEXT, key TEXT);
        CREATE TABLE collectionItems (collectionID INT, itemID INT);
        INSERT INTO itemTypes VALUES (1,'journalArticle'),(2,'book'),(3,'note'),(4,'attachment');
        INSERT INTO items VALUES (1,1,'P1'),(2,2,'P2'),(3,3,'N1'),(4,4,'A1');
        INSERT INTO fields VALUES (1,'title'),(2,'abstractNote'),(3,'date'),(4,'DOI'),(5,'url'),(6,'publicationTitle');
        INSERT INTO itemDataValues VALUES (1,'Soft gels'),(2,'Gels.'),(3,'2021-03-00 March 2021'),
            (4,'10.1/x'),(5,'https://x'),(6,'Cell'),(7,'Another'),(8,''),(9,'2019-00-00 2019');
        INSERT INTO itemData VALUES (1,1,1),(1,2,2),(1,3,3),(1,4,4),(1,5,5),(1,6,6),(2,1,7),(2,3,9);
        INSERT INTO creators VALUES (1,'A','Ng'),(2,'','Lab Consortium'),(3,'','Ode'),(4,'','Fourth');
        INSERT INTO itemCreators VALUES (1,1,0),(1,2,1),(1,3,2),(1,4,3);
        INSERT INTO tags VALUES (1,'gel');
        INSERT INTO itemTags VALUES (1,1);
        INSERT INTO itemNotes VALUES (3,1,'<p>Check the <b>batch</b></p>');
        INSERT INTO itemAttachments VALUES (4,1,'application/pdf','storage:ng.pdf');
        INSERT INTO itemAnnotations VALUES (5,4,'key line','why','3');
        INSERT INTO collections VALUES (1,'Gels','C1');
        INSERT INTO collectionItems VALUES (1,1);
    """)
    c.commit()
    c.close()
    pdf = path.parent / "storage" / "A1" / "ng.pdf"
    pdf.parent.mkdir(parents=True)
    pdf.write_bytes(b"%PDF-1.4")


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.fake = FakeZotero()
        for p in (
            mock.patch.object(llm, "ACCOUNTS", self.tmp / "accounts"),
            mock.patch.object(zotero, "LIBRARY", self.tmp / "Zotero"),
            mock.patch.object(zotero.tempfile, "gettempdir", lambda: str(self.tmp)),
            mock.patch.object(zotero_web, "_http", self.fake),
        ):
            p.start()
            self.addCleanup(p.stop)
        zotero_web.clear_cache()

    def add_local(self):
        (self.tmp / "Zotero").mkdir()
        make_local_db(self.tmp / "Zotero" / "zotero.sqlite")


class KeyEndpoints(Base):
    def test_put_writes_0600_and_delete_removes(self):
        out = zotero_web.put_key(zotero_web.KeyBody(key=KEY))
        f = zotero_web.key_file()
        self.assertTrue(f.exists())
        self.assertEqual(stat.S_IMODE(os.stat(f).st_mode), 0o600)
        self.assertEqual(json.loads(f.read_text()), {"key": KEY, "user_id": USER})
        self.assertEqual(out["via"], "web")
        self.assertTrue(out["ready"])
        self.assertNotIn(KEY, json.dumps(out))  # the key never goes back to the page

        out = zotero_web.delete_key()
        self.assertFalse(f.exists())
        self.assertIsNone(out["via"])
        self.assertFalse(out["ready"])
        zotero_web.delete_key()  # twice is fine

    def test_bad_key_is_400_bad_key(self):
        for bad in ("WrongKey0123456789", "x", "has spaces in it!!"):
            with self.assertRaises(HTTPException) as e:
                zotero_web.put_key(zotero_web.KeyBody(key=bad))
            self.assertEqual(e.exception.status_code, 400)
            self.assertEqual(e.exception.detail["code"], "bad_key")
        self.assertFalse(zotero_web.key_file().exists())

    def test_key_without_library_access_is_bad_key(self):
        self.fake.keys[KEY]["access"] = {"user": {"library": False}}
        with self.assertRaises(HTTPException) as e:
            zotero_web.put_key(zotero_web.KeyBody(key=KEY))
        self.assertEqual(e.exception.detail["code"], "bad_key")

    def test_unreachable_is_502(self):
        def down(url, key):
            raise OSError("no network")

        with mock.patch.object(zotero_web, "_http", down), self.assertRaises(HTTPException) as e:
            zotero_web.put_key(zotero_web.KeyBody(key=KEY))
        self.assertEqual(e.exception.status_code, 502)
        self.assertEqual(e.exception.detail["code"], "unreachable")


class Via(Base):
    def test_nothing(self):
        s = zotero.status()
        self.assertEqual((s["ready"], s["via"]), (False, None))

    def test_local(self):
        self.add_local()
        s = zotero.status()
        self.assertEqual((s["ready"], s["via"]), (True, "local"))

    def test_web(self):
        zotero_web.save_key(KEY, USER)
        s = zotero.status()
        self.assertEqual((s["ready"], s["via"], s["items"]), (True, "web", 2))

    def test_local_wins_over_key(self):
        self.add_local()
        zotero_web.save_key(KEY, USER)
        self.fake.calls.clear()
        self.assertEqual(zotero.status()["via"], "local")
        zotero.items()
        self.assertEqual(self.fake.calls, [])

    def test_revoked_key(self):
        zotero_web.save_key("Revoked0123456789", USER)
        s = zotero.status()
        self.assertEqual((s["ready"], s["via"]), (False, "web"))
        with self.assertRaises(zotero.Unavailable):
            zotero.items()


class Parity(Base):
    def both(self, fn):
        self.add_local()
        local = fn()
        (self.tmp / "Zotero" / "zotero.sqlite").unlink()
        zotero_web.save_key(KEY, USER)
        return local, fn()

    def test_items(self):
        local, web = self.both(zotero.items)
        self.assertEqual(len(local), 2)
        self.assertEqual(local, web)

    def test_item(self):
        local, web = self.both(lambda: zotero.item("P1"))
        self.assertIsNotNone(local)
        self.assertEqual(local, web)
        self.assertEqual(web["authors"], ["Ng", "Lab Consortium", "Ode"])
        self.assertEqual(web["more_authors"], 1)
        self.assertEqual(web["date"], "2021")
        self.assertTrue(web["has_pdf"])

    def test_collections_and_filters(self):
        local, web = self.both(lambda: (zotero.collections(), zotero.items(collection_key="C1"),
                                        zotero.items(engaged_only=True)))
        self.assertEqual(local, web)
        self.assertEqual([i["key"] for i in web[1]], ["P1"])


class WebReading(Base):
    def setUp(self):
        super().setUp()
        zotero_web.save_key(KEY, USER)

    def test_fulltext(self):
        text, source = zotero.source_text("P1")
        self.assertIn("Organoids", text)
        self.assertEqual(source, "full text, ng.pdf")

    def test_abstract_and_notes_without_fulltext(self):
        del self.fake.library[f"/users/{USER}/items/A1/fulltext"]
        text, source = zotero.source_text("P1")
        self.assertEqual(source, "abstract and notes")
        self.assertIn("Gels.", text)
        self.assertIn("Check the batch", text)

    def test_no_text(self):
        with self.assertRaises(zotero.Unavailable):
            zotero.source_text("P2")
        with self.assertRaises(zotero.Unavailable):
            zotero.source_text("NOPE")

    def test_pagination(self):
        lib = self.fake.library[f"/users/{USER}/items"]
        extra = [{"key": f"X{i}", "data": {"key": f"X{i}", "itemType": "book", "title": f"Book {i:03}"}}
                 for i in range(230)]
        self.fake.library[f"/users/{USER}/items"] = lib + extra
        self.assertEqual(len(zotero.items()), 232)

    def test_cached(self):
        zotero.items()
        n = len(self.fake.calls)
        zotero.items()
        zotero.item("P1")
        self.assertEqual(len(self.fake.calls), n)

    def test_api_key_header_sent(self):
        seen = {}

        class Resp:
            status = 200
            headers = {"Total-Results": "0"}

            def read(self):
                return b"[]"

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def urlopen(req, timeout):
            seen.update(req.headers)
            return Resp()

        with mock.patch("urllib.request.urlopen", urlopen):
            self.assertEqual(REAL_HTTP("https://api.zotero.org/users/1/items", KEY), (200, {"total-results": "0"}, []))
        self.assertEqual(seen.get("Zotero-api-key"), KEY)
        self.assertEqual(seen.get("Zotero-api-version"), "3")


if __name__ == "__main__":
    unittest.main()
