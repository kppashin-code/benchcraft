"""A minimal .docx writer: zipfile and hand-written WordprocessingML, no third-party library.

build_docx(title, blocks) -> bytes. The title is the document's first line, in the Title style.
Blocks, in order:
    {"h": 1|2|3, "text": ...}   a heading
    {"p": ...}                  a paragraph
    {"ul": [...]}               a bullet list, one item per entry
Wherever text goes, a plain string, a link {"text": ..., "href": ...}, or a list mixing the
two (runs of one paragraph) is accepted.
"""

import io
import re
import zipfile
from xml.sax.saxutils import escape

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_RELS = "http://schemas.openxmlformats.org/package/2006/relationships"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
HYPERLINK = REL + "/hyperlink"

# Characters XML 1.0 forbids even when escaped.
_BAD = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]")
_ATTR = {'"': "&quot;"}

CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>"""

ROOT_RELS = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="{PKG_RELS}">
<Relationship Id="rId1" Type="{REL}/officeDocument" Target="word/document.xml"/>
</Relationships>"""


def _heading_style(level: int, size: int) -> str:
    return (f'<w:style w:type="paragraph" w:styleId="Heading{level}">'
            f'<w:name w:val="heading {level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'
            f'<w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>'
            f'<w:outlineLvl w:val="{level - 1}"/></w:pPr>'
            f'<w:rPr><w:b/><w:sz w:val="{size}"/></w:rPr></w:style>')


STYLES = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{W}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
<w:sz w:val="22"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/>
<w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr>
<w:rPr><w:sz w:val="48"/></w:rPr></w:style>
{_heading_style(1, 36)}
{_heading_style(2, 30)}
{_heading_style(3, 26)}
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/>
<w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr>
<w:spacing w:after="60"/></w:pPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/>
<w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>"""

NUMBERING = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="{W}">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/>
<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>"""


def _clean(text) -> str:
    return _BAD.sub("", str(text if text is not None else ""))


def _run(text: str, style: str = "") -> str:
    rpr = f'<w:rPr><w:rStyle w:val="{style}"/></w:rPr>' if style else ""
    # Line breaks inside one paragraph become <w:br/>; tabs become <w:tab/>.
    parts = []
    for i, line in enumerate(_clean(text).split("\n")):
        if i:
            parts.append("<w:br/>")
        for j, chunk in enumerate(line.split("\t")):
            if j:
                parts.append("<w:tab/>")
            if chunk:
                parts.append(f'<w:t xml:space="preserve">{escape(chunk)}</w:t>')
    return f"<w:r>{rpr}{''.join(parts)}</w:r>"


class _Doc:
    def __init__(self):
        self.links: list[str] = []

    def _link(self, text: str, href: str) -> str:
        href = _clean(href).strip()
        if not href:
            return _run(text)
        self.links.append(href)
        rid = f"rIdL{len(self.links)}"
        return f'<w:hyperlink r:id="{rid}" w:history="1">{_run(text or href, "Hyperlink")}</w:hyperlink>'

    def inline(self, content) -> str:
        if isinstance(content, dict):
            return self._link(content.get("text") or "", content.get("href") or "")
        if isinstance(content, (list, tuple)):
            return "".join(self.inline(c) for c in content)
        return _run(content)

    def para(self, content, style: str = "") -> str:
        ppr = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else ""
        return f"<w:p>{ppr}{self.inline(content)}</w:p>"

    def block(self, b: dict) -> str:
        if "h" in b:
            level = min(3, max(1, int(b.get("h") or 1)))
            return self.para(b.get("text", ""), f"Heading{level}")
        if "ul" in b:
            return "".join(self.para(item, "ListBullet") for item in (b.get("ul") or []))
        if "p" in b:
            return self.para(b.get("p"))
        raise ValueError(f"Unknown block: {sorted(b)}")

    def rels(self) -> str:
        rows = [
            f'<Relationship Id="rIdStyles" Type="{REL}/styles" Target="styles.xml"/>',
            f'<Relationship Id="rIdNumbering" Type="{REL}/numbering" Target="numbering.xml"/>',
        ]
        for i, href in enumerate(self.links, 1):
            target = escape(href, _ATTR)
            rows.append(f'<Relationship Id="rIdL{i}" Type="{HYPERLINK}" Target="{target}" TargetMode="External"/>')
        return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                f'<Relationships xmlns="{PKG_RELS}">{"".join(rows)}</Relationships>')


def build_docx(title: str, blocks: list[dict]) -> bytes:
    """A complete .docx: the title, then each block in order."""
    doc = _Doc()
    body = []
    if title:
        body.append(doc.para(title, "Title"))
    body.extend(doc.block(b) for b in blocks or [])
    # US Letter with one-inch margins; Word fills in the rest.
    sect = ('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>'
            '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" '
            'w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>')
    document = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                f'<w:document xmlns:w="{W}" xmlns:r="{R}"><w:body>{"".join(body)}{sect}</w:body></w:document>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        # [Content_Types].xml first, as Word and the spec expect.
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("_rels/.rels", ROOT_RELS)
        z.writestr("word/document.xml", document)
        z.writestr("word/styles.xml", STYLES)
        z.writestr("word/numbering.xml", NUMBERING)
        z.writestr("word/_rels/document.xml.rels", doc.rels())
    return buf.getvalue()
