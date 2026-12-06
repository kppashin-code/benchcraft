import test from "node:test";
import assert from "node:assert/strict";

const { reorderDraft, reagentNames, usedProtocol, protocolLibrary, findProtocols } = await import("../lib/labrecords.js");

test("a reorder keeps the product and leaves lot, dates and amount left blank", () => {
  const d = reorderDraft({ id: 7, name: "TGF-beta 1", kind: "reagent", supplier: "Ashby", catalogue: "AP-1", lot: "TB-1",
    concentration: "10 ug/mL", unit: "uL", amount_total: 100, amount_left: 12, low_at: 20, location: "-80",
    opened_at: "2026-10-06", expires_at: "2026-12-31", notes: "thawed twice" });
  assert.equal(d.id, undefined);
  assert.deepEqual([d.name, d.supplier, d.catalogue, d.concentration, d.unit, d.amount_total, d.low_at, d.location],
    ["TGF-beta 1", "Ashby", "AP-1", "10 ug/mL", "uL", 100, 20, "-80"]);
  assert.deepEqual([d.lot, d.amount_left, d.opened_at, d.expires_at, d.notes], ["", "", "", "", ""]);
  assert.equal(reorderDraft({ name: "Gelatin", amount_total: null }).amount_total, "");
});

test("name suggestions are unique, trimmed and sorted", () => {
  assert.deepEqual(reagentNames([{ name: "Gelatin" }, { name: " gelatin " }, { name: "Agarose" }, { name: "" }, {}]), ["Agarose", "Gelatin"]);
  assert.deepEqual(reagentNames(null), []);
});

const lab = { id: "u1", mine: true, name: "Gelatin hydrogel", who: "Casting", protocol: ["Warm gelatin", "Add mTG", "Cast", "Crosslink"], context: {} };
const culture = { id: "wet-culture", name: "Cell or organoid culture", who: "Passaging", protocol: [], context: { "cell line": "", passage: "" } };
const blank = { id: "blank", name: "Blank", protocol: [], context: {} };
const entry = (id, day, notes, context = {}) => ({ id, title: `Run ${id}`, created_at: `2026-11-${day}T09:00:00`, notes, context });

test("an entry used a protocol with half its steps; context fields alone are not use", () => {
  const steps = (...b) => b.map((body) => ({ body, source: "protocol" }));
  assert.ok(usedProtocol(lab, entry(1, 10, steps("Warm gelatin", " add mTG "))));
  assert.ok(!usedProtocol(lab, entry(2, 10, steps("Warm gelatin"))));
  assert.ok(!usedProtocol(lab, entry(3, 10, [{ body: "Warm gelatin", source: "typed" }, { body: "Add mTG", source: "typed" }])));
  assert.ok(!usedProtocol(culture, entry(4, 10, [], { "Cell line": "KC-2", passage: "P6", medium: "x" })));
  assert.ok(!usedProtocol(culture, entry(5, 10, [], { "cell line": "KC-2" })));
  assert.ok(!usedProtocol(blank, entry(6, 10, [])));
});

test("the library puts the lab first, drops Blank, and finds by name, steps or kind", () => {
  const exps = [entry(1, 10, [{ body: "Cast", source: "protocol" }, { body: "Crosslink", source: "protocol" }]),
    entry(2, 20, [{ body: "Warm gelatin", source: "protocol" }, { body: "Add mTG", source: "protocol" }])];
  const lib = protocolLibrary([blank, culture, lab], exps);
  assert.deepEqual(lib.map((p) => [p.id, p.lab, p.used.map((e) => e.id)]), [["u1", true, [2, 1]], ["wet-culture", false, []]]);
  assert.deepEqual(findProtocols(lib, "mtg").map((p) => p.id), ["u1"]);
  assert.deepEqual(findProtocols(lib, "cell culture").map((p) => p.id), ["wet-culture"]);
  assert.deepEqual(findProtocols(lib, "", "builtin").map((p) => p.id), ["wet-culture"]);
  assert.deepEqual(findProtocols(lib, "", "lab").map((p) => p.id), ["u1"]);
  assert.equal(findProtocols(lib, "").length, 2);
});
