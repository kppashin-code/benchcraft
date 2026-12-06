import test from "node:test";
import assert from "node:assert/strict";

const F = await import("../lib/figures.js");

test("the dialog takes pictures and microscope files only", () => {
  for (const n of ["a.png", "b.JPG", "c.jpeg", "d.tif", "e.TIFF", "f.nd2", "g.czi", "h.lif"]) assert.equal(F.fileProblem(n, 1000), "", n);
  assert.match(F.fileProblem("plate.csv", 10), /ND2/);
  assert.match(F.fileProblem("x.oib", 10), /ND2/);
});

test("the data upload's size cap applies", () => {
  assert.match(F.fileProblem("well.nd2", 412e6), /limit is 20 MB/);
  assert.equal(F.fileProblem("well.nd2", 19e6), "");
});

test("types and sizes read plainly", () => {
  assert.equal(F.typeOf("well-B4_48h.nd2"), "Nikon ND2");
  assert.equal(F.typeOf("scan.CZI"), "Zeiss CZI");
  assert.equal(F.typeOf("s.lif"), "Leica LIF");
  assert.ok(F.isMicroscopy("s.lif") && !F.isMicroscopy("s.tif"));
  assert.ok(F.isImage("s.tif") && !F.isImage("s.nd2"));
  assert.equal(F.sizeLabel(412e6), "412 MB");
  assert.equal(F.sizeLabel(2.5e9), "2.5 GB");
  assert.equal(F.sizeLabel(300), "1 kB");
  assert.equal(F.captionFrom("well-B4_48h.nd2"), "well B4 48h");
});

test("a paper reads as first author, year and journal", () => {
  assert.equal(F.paperLine({ authors: ["Ibarra, Lucia", "Chen, W"], date: "2021-03", journal: "Biomaterials" }), "Ibarra et al. 2021 · Biomaterials");
  assert.equal(F.paperLine({ authors: ["Ada Okafor"], date: "2023", journal: "" }), "Okafor 2023");
  assert.equal(F.paperLine({ authors: [], title: "Untitled", date: "" }), "Untitled");
});

const papers = [
  { key: "ABC", item: { title: "Dose", authors: ["Ibarra, L", "X"], date: "2021", journal: "Biomaterials", source: "zotero" }, digest: null },
  { key: "upload:7", item: { title: "Gels", authors: ["Okafor, A"], date: "2023", journal: "Acta", source: "upload" }, digest: { experiments: ["stiffness series"] } },
];

test("the prompt carries the entry and the reading list keys", () => {
  const exp = { title: "TGF-beta dose series", question: "Does it spread?", context: { "cell line": "KC-2" }, notes: [{ body: "spread at 2 ng", source: "typed" }, { body: "step 1", source: "protocol" }],
    figures: [{ caption: "dose curve", path: "fig/dose.png" }], datasets: [{ kind: "figure", label: "montage", filename: "m.tif" }, { kind: "qpcr", filename: "ct.csv", columns: [{ name: "Ct" }] }], commitments: [] };
  const p = F.layoutInput(exp, papers);
  for (const s of ["TGF-beta dose series", "cell line: KC-2", "spread at 2 ng", "dose curve", "montage", "Ct", "key ABC", "key upload:7", "stiffness series"]) assert.ok(p.includes(s), s);
  assert.ok(!p.includes("step 1"));
  assert.match(F.layoutInput({ title: "t" }, []), /\(empty\)/);
});

test("the answer keeps real keys only, and at most four panels", () => {
  assert.equal(F.checkLayout({ panels: [] }), "no panels");
  assert.equal(F.checkLayout({ panels: [{ text: "x" }] }), "");
  const a = F.cleanLayout({ panels: [{ text: "one" }, { text: " " }, { text: "two" }, { text: "3" }, { text: "4" }, { text: "5" }],
    papers: [{ key: "ABC", figure: "Fig. 3: curve" }, { key: "MADEUP", figure: "x" }, { key: "ABC" }, { key: "upload:7", figure: "Fig. 2" }] }, papers);
  assert.deepEqual(a.panels.map((p) => p.label + p.text), ["Aone", "Btwo", "C3", "D4"]);
  assert.deepEqual(a.papers.map((p) => [p.key, p.source]), [["ABC", "Zotero"], ["upload:7", "Reading"]]);
  assert.equal(a.papers[0].line, "Ibarra et al. 2021 · Biomaterials");
});

test("the note is one line", () => {
  const n = F.layoutNote({ panels: [{ label: "A", text: "Dose curve" }, { label: "B", text: "Images." }], papers: [{ line: "Ibarra 2021", figure: "Fig. 3" }] });
  assert.equal(n, "Figure layout, from agentic assistance: A: Dose curve. B: Images. From similar papers: Ibarra 2021 (Fig. 3).");
  assert.ok(!n.includes("\n"));
});
