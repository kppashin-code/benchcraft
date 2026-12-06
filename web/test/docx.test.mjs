// The Week page's Download .docx: a stored zip built in the browser, the same parts as
// benchcraft/docx_export.py. Checked by reading the zip back here, and with Python's zipfile when present.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { zip, crc32 } = await import("../lib/zip.js");
const { buildDocx, docxParts } = await import("../lib/docx.js");

const dec = new TextDecoder();

// Read every entry back through the central directory, checking each local header and CRC.
function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50, "end of central directory");
  const count = v.getUint16(eocd + 10, true), cdSize = v.getUint32(eocd + 12, true), cdAt = v.getUint32(eocd + 16, true);
  assert.equal(cdAt + cdSize, eocd, "central directory ends where the end record starts");
  const out = [];
  let p = cdAt;
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50, "central header");
    assert.equal(v.getUint16(p + 10, true), 0, "stored");
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), nlen = v.getUint16(p + 28, true);
    const at = v.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    assert.equal(v.getUint32(at, true), 0x04034b50, "local header");
    assert.equal(v.getUint16(at + 26, true), nlen);
    const data = bytes.subarray(at + 30 + nlen, at + 30 + nlen + size);
    assert.equal(crc32(data), crc, `crc of ${name}`);
    out.push({ name, text: dec.decode(data) });
    p += 46 + nlen;
  }
  return out;
}

test("crc32 matches the standard check value", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test("a stored zip reads back entry for entry", () => {
  const files = [{ name: "a.txt", data: "hello" }, { name: "dir/b.bin", data: new Uint8Array([0, 1, 2, 255]) }, { name: "ü.txt", data: "µg" }];
  const got = unzip(zip(files));
  assert.deepEqual(got.map((f) => f.name), ["a.txt", "dir/b.bin", "ü.txt"]);
  assert.equal(got[0].text, "hello");
  assert.equal(got[2].text, "µg");
});

const BLOCKS = [
  { h: 2, text: "Entries" }, { ul: ["Hydrogel stiffness, 8 kPa (notes, figure)", "A & B <tested>"] },
  { h: 2, text: "Used" }, { ul: ["Gelatin, 2.5 g", ["See ", { text: "the paper", href: "https://example.org/?a=1&b=2" }]] },
  { p: "Line one\nline two\tafter a tab\u0001" },
];

test("the .docx holds the same parts as docx_export.py, content types first", () => {
  const got = unzip(buildDocx("Week, Mon 30 Nov – Sun 6 Dec", BLOCKS));
  assert.deepEqual(got.map((f) => f.name), ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]);
  const doc = got.find((f) => f.name === "word/document.xml").text;
  assert.match(doc, /<w:pStyle w:val="Title"\/><\/w:pPr><w:r><w:t xml:space="preserve">Week, Mon 30 Nov – Sun 6 Dec<\/w:t>/);
  assert.match(doc, /<w:pStyle w:val="Heading2"\/>/);
  assert.equal((doc.match(/ListBullet/g) || []).length, 4);
  assert.match(doc, /A &amp; B &lt;tested&gt;/);
  assert.match(doc, /<w:br\/>/);
  assert.match(doc, /<w:tab\/>/);
  assert.doesNotMatch(doc, /\u0001/);
  assert.match(doc, /<w:hyperlink r:id="rIdL1"/);
  const rels = got.find((f) => f.name === "word/_rels/document.xml.rels").text;
  assert.match(rels, /Id="rIdL1"[^>]*Target="https:\/\/example.org\/\?a=1&amp;b=2" TargetMode="External"/);
});

test("Python's zipfile opens it and every part is well-formed XML", (t) => {
  const py = ["python3", "-I", "-c", `
import sys, zipfile
from xml.dom.minidom import parseString
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
for n in z.namelist(): parseString(z.read(n))
print(len(z.namelist()))
`];
  const dir = mkdtempSync(join(tmpdir(), "bc-docx-"));
  const file = join(dir, "week.docx");
  writeFileSync(file, buildDocx("Week", BLOCKS));
  const r = spawnSync(py[0], [...py.slice(1), file], { encoding: "utf8" });
  if (r.error) return t.skip("python3 is not here");
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "6");
});

test("an empty week still makes a document", () => {
  assert.equal(docxParts("Week", []).length, 6);
  assert.throws(() => docxParts("Week", [{ table: [] }]), /Unknown block/);
});
