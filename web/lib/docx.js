// A minimal .docx writer in the browser, the same document benchcraft/docx_export.py writes.
//
// buildDocx(title, blocks) -> Uint8Array. The title is the first line, in the Title style.
// Blocks, in order:
//   { h: 1|2|3, text }   a heading
//   { p }                a paragraph
//   { ul: [...] }        a bullet list, one item per entry
// Wherever text goes, a plain string, a link { text, href }, or a list mixing the two
// (runs of one paragraph) is accepted.
import { zip } from "./zip.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const HYPERLINK = REL + "/hyperlink";

// Characters XML 1.0 forbids even when escaped.
const BAD = /[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${PKG_RELS}">
<Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const headingStyle = (level, size) =>
  `<w:style w:type="paragraph" w:styleId="Heading${level}">` +
  `<w:name w:val="heading ${level}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>` +
  `<w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>` +
  `<w:outlineLvl w:val="${level - 1}"/></w:pPr>` +
  `<w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
<w:sz w:val="22"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/>
<w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr>
<w:rPr><w:sz w:val="48"/></w:rPr></w:style>
${headingStyle(1, 36)}
${headingStyle(2, 30)}
${headingStyle(3, 26)}
<w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/>
<w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr>
<w:spacing w:after="60"/></w:pPr></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/>
<w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>
</w:styles>`;

const NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="${W}">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>
<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/>
<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>
</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
</w:numbering>`;

const clean = (t) => String(t ?? "").replace(BAD, "");
const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => escape(s).replace(/"/g, "&quot;");

function run(text, style = "") {
  const rpr = style ? `<w:rPr><w:rStyle w:val="${style}"/></w:rPr>` : "";
  // Line breaks inside one paragraph become <w:br/>; tabs become <w:tab/>.
  const parts = [];
  clean(text).split("\n").forEach((line, i) => {
    if (i) parts.push("<w:br/>");
    line.split("\t").forEach((chunk, j) => {
      if (j) parts.push("<w:tab/>");
      if (chunk) parts.push(`<w:t xml:space="preserve">${escape(chunk)}</w:t>`);
    });
  });
  return `<w:r>${rpr}${parts.join("")}</w:r>`;
}

class Doc {
  constructor() { this.links = []; }
  link(text, href) {
    href = clean(href).trim();
    if (!href) return run(text);
    this.links.push(href);
    return `<w:hyperlink r:id="rIdL${this.links.length}" w:history="1">${run(text || href, "Hyperlink")}</w:hyperlink>`;
  }
  inline(content) {
    if (Array.isArray(content)) return content.map((c) => this.inline(c)).join("");
    if (content && typeof content === "object") return this.link(content.text || "", content.href || "");
    return run(content);
  }
  para(content, style = "") {
    const ppr = style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : "";
    return `<w:p>${ppr}${this.inline(content)}</w:p>`;
  }
  block(b) {
    if ("h" in b) return this.para(b.text ?? "", `Heading${Math.min(3, Math.max(1, Number(b.h) || 1))}`);
    if ("ul" in b) return (b.ul || []).map((item) => this.para(item, "ListBullet")).join("");
    if ("p" in b) return this.para(b.p);
    throw new Error(`Unknown block: ${Object.keys(b).sort().join(", ")}`);
  }
  rels() {
    const rows = [
      `<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/>`,
      `<Relationship Id="rIdNumbering" Type="${REL}/numbering" Target="numbering.xml"/>`,
      ...this.links.map((href, i) => `<Relationship Id="rIdL${i + 1}" Type="${HYPERLINK}" Target="${escAttr(href)}" TargetMode="External"/>`),
    ];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${PKG_RELS}">${rows.join("")}</Relationships>`;
  }
}

// The document's XML parts, in the order Word and the spec expect ([Content_Types].xml first).
export function docxParts(title, blocks) {
  const doc = new Doc();
  const body = [];
  if (title) body.push(doc.para(title, "Title"));
  for (const b of blocks || []) body.push(doc.block(b));
  // US Letter with one-inch margins; Word fills in the rest.
  const sect = '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>' +
    '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" ' +
    'w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>';
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${body.join("")}${sect}</w:body></w:document>`;
  return [
    { name: "[Content_Types].xml", data: CONTENT_TYPES },
    { name: "_rels/.rels", data: ROOT_RELS },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: STYLES },
    { name: "word/numbering.xml", data: NUMBERING },
    { name: "word/_rels/document.xml.rels", data: doc.rels() },
  ];
}

export const buildDocx = (title, blocks) => zip(docxParts(title, blocks));

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
