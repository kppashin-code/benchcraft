import test from "node:test";
import assert from "node:assert/strict";
import { words, suggestFolder, filingIndex } from "../lib/filing.js";

const FOLDERS = [
  { id: 1, name: "Hydrogel stiffness" },
  { id: 2, name: "TGF-beta dosing" },
  { id: 3, name: "KC-2 maintenance" },
];
const FILED = [
  { id: 10, folder_id: 1, title: "Stiffness and spheroid size, run 3" },
  { id: 11, folder_id: 1, title: "Rheometer sweep, lot G-0412" },
  { id: 12, folder_id: 3, title: "Passage KC-2 to P6" },
];

test("words keep hyphenated names whole and drop small words and plurals", () => {
  const w = words("TGF-beta 5 ng/mL on soft gels");
  assert.ok(w.has("tgfbeta") && w.has("tgf") && w.has("beta"));
  assert.ok(w.has("gel") && w.has("soft") && w.has("ng"));
  assert.ok(!w.has("on") && !w.has("5"));
  assert.ok(words("KC-2").has("kc2"));
  assert.ok(words("glass").has("glass"));
});

test("an entry is suggested the folder whose name it shares", () => {
  const e = { id: 20, title: "TGF-beta 5 ng/mL on soft gels", context: { "cell line": "KC-2" } };
  assert.equal(suggestFolder(e, FOLDERS, FILED).id, 2);
  const thaw = { id: 21, title: "Thaw vial B3", context: { "cell line": "KC-2", passage: "P3" } };
  assert.equal(suggestFolder(thaw, FOLDERS, FILED).id, 3);
});

test("titles already filed count, but one shared word is not enough", () => {
  const e = { id: 22, title: "Rheometer sweep, new lot" };
  assert.equal(suggestFolder(e, FOLDERS, FILED).id, 1);
  assert.equal(suggestFolder({ id: 23, title: "Rheometer check" }, FOLDERS, FILED), null);
  assert.equal(suggestFolder({ id: 24, title: "Western blot" }, FOLDERS, FILED), null);
  assert.equal(suggestFolder({ id: 25, title: "" }, FOLDERS, FILED), null);
  assert.equal(suggestFolder({ id: 26, title: "Stiffness" }, [], []), null);
});

test("one index built per render gives the same folders as building it per entry", () => {
  const all = [...FILED, { id: 20, folder_id: null, title: "Spheroid size on stiff gels" }, { id: 21, folder_id: null, title: "KC-2 passage P7" }];
  const index = filingIndex(FOLDERS, all);
  for (const e of all) assert.equal(suggestFolder(e, FOLDERS, all, index), suggestFolder(e, FOLDERS, all), e.title);
  // a filed entry's own title does not count toward its own folder
  const lone = [{ id: 30, folder_id: 2, title: "Gel swelling" }];
  assert.equal(suggestFolder(lone[0], FOLDERS, lone, filingIndex(FOLDERS, lone)), suggestFolder(lone[0], FOLDERS, lone.map((e) => ({ ...e, title: "" }))));
});
