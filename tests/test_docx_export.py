import io
import unittest
import zipfile
from xml.etree import ElementTree as ET

from benchcraft.docx_export import build_docx

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PR = "{http://schemas.openxmlformats.org/package/2006/relationships}"
CT = "{http://schemas.openxmlformats.org/package/2006/content-types}"

BLOCKS = [
    {"h": 1, "text": "Results"},
    {"p": "Edge wells read 18% low <outer ring> & \"plate 3\"."},
    {"h": 2, "text": "Methods"},
    {"ul": ["Humidity tray", {"text": "Protocol", "href": "https://example.org/p?a=1&b=<2>"}, "Plate 3"]},
    {"h": 3, "text": "Sources"},
    {"p": ["See ", {"text": "the paper", "href": "https://doi.org/10.1000/x\"y"}, " for details."]},
]


def parts(data: bytes) -> dict:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return {n: z.read(n) for n in z.namelist()}


def paragraphs(doc: ET.Element) -> list[tuple[str, str]]:
    """(style, text) for each paragraph in the body."""
    out = []
    for p in doc.iter(W + "p"):
        st = p.find(f"{W}pPr/{W}pStyle")
        text = "".join(t.text or "" for t in p.iter(W + "t"))
        out.append((st.get(W + "val") if st is not None else "", text))
    return out


class DocxTest(unittest.TestCase):
    def setUp(self):
        self.data = build_docx("Edge effect & humidity", BLOCKS)
        self.parts = parts(self.data)

    def test_is_a_zip_with_every_part(self):
        self.assertTrue(zipfile.is_zipfile(io.BytesIO(self.data)))
        names = list(self.parts)
        self.assertEqual(names[0], "[Content_Types].xml")
        for n in ("_rels/.rels", "word/document.xml", "word/styles.xml",
                  "word/numbering.xml", "word/_rels/document.xml.rels"):
            self.assertIn(n, names)

    def test_every_part_is_well_formed_xml(self):
        for name, raw in self.parts.items():
            with self.subTest(part=name):
                ET.fromstring(raw)

    def test_every_xml_part_has_a_content_type(self):
        ct = ET.fromstring(self.parts["[Content_Types].xml"])
        overrides = {o.get("PartName") for o in ct.iter(CT + "Override")}
        defaults = {d.get("Extension") for d in ct.iter(CT + "Default")}
        for name in self.parts:
            if name == "[Content_Types].xml":
                continue
            self.assertTrue("/" + name in overrides or name.rsplit(".", 1)[-1] in defaults, name)

    def test_content_round_trips(self):
        doc = ET.fromstring(self.parts["word/document.xml"])
        self.assertEqual(paragraphs(doc), [
            ("Title", "Edge effect & humidity"),
            ("Heading1", "Results"),
            ("", "Edge wells read 18% low <outer ring> & \"plate 3\"."),
            ("Heading2", "Methods"),
            ("ListBullet", "Humidity tray"),
            ("ListBullet", "Protocol"),
            ("ListBullet", "Plate 3"),
            ("Heading3", "Sources"),
            ("", "See the paper for details."),
        ])

    def test_links_resolve_to_their_targets(self):
        doc = ET.fromstring(self.parts["word/document.xml"])
        rels = ET.fromstring(self.parts["word/_rels/document.xml.rels"])
        by_id = {r.get("Id"): r for r in rels.iter(PR + "Relationship")}
        links = [(h.get(R + "id"), "".join(t.text or "" for t in h.iter(W + "t"))) for h in doc.iter(W + "hyperlink")]
        self.assertEqual([text for _, text in links], ["Protocol", "the paper"])
        targets = [by_id[rid].get("Target") for rid, _ in links]
        self.assertEqual(targets, ["https://example.org/p?a=1&b=<2>", "https://doi.org/10.1000/x\"y"])
        for rid, _ in links:
            self.assertEqual(by_id[rid].get("TargetMode"), "External")

    def test_styles_referenced_are_defined(self):
        styles = ET.fromstring(self.parts["word/styles.xml"])
        defined = {s.get(W + "styleId") for s in styles.iter(W + "style")}
        doc = ET.fromstring(self.parts["word/document.xml"])
        used = {s.get(W + "val") for s in doc.iter(W + "pStyle")} | {s.get(W + "val") for s in doc.iter(W + "rStyle")}
        self.assertLessEqual(used, defined)

    def test_control_characters_are_dropped_and_lines_break(self):
        data = build_docx("", [{"p": "a\x00b\x1fc\nnext"}])
        doc = ET.fromstring(parts(data)["word/document.xml"])
        self.assertEqual(paragraphs(doc), [("", "abcnext")])
        self.assertEqual(len(list(doc.iter(W + "br"))), 1)

    def test_heading_level_is_clamped(self):
        doc = ET.fromstring(parts(build_docx("", [{"h": 7, "text": "Deep"}, {"h": 0, "text": "Top"}]))["word/document.xml"])
        self.assertEqual(paragraphs(doc), [("Heading3", "Deep"), ("Heading1", "Top")])

    def test_lone_surrogates_are_removed(self):
        doc = ET.fromstring(parts(build_docx("", [{"p": "a\ud800b"}]))["word/document.xml"])
        self.assertEqual(paragraphs(doc), [("", "ab")])

    def test_unknown_block_is_refused(self):
        with self.assertRaises(ValueError):
            build_docx("x", [{"table": []}])


if __name__ == "__main__":
    unittest.main()
