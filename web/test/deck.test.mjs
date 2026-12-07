// Slides: templates, rows and the suggestions prompt.
import test from "node:test";
import assert from "node:assert/strict";

const D = await import("../lib/deck.js");

test("decks made before templates keep the lab meeting look", () => {
  assert.equal(D.templateOf({}), "lab");
  assert.equal(D.templateOf({ template: "plain" }), "plain");
  assert.equal(D.templateOf({ template: "nope" }), "lab");
  assert.equal(D.templateName("plain"), "Plain");
  assert.equal(D.templateName("lab"), "Lab meeting");
});

test("a slide's line is its figure, its chart or its first bullet; the cover counts", () => {
  assert.equal(D.slideLine({ figure: { caption: "Day 3" }, bullets: ["x"] }), "Figure: Day 3");
  assert.equal(D.slideLine({ chart: { dataset: "rheology.csv" }, bullets: ["x"] }), "Chart from rheology.csv");
  assert.equal(D.slideLine({ bullets: ["Repeat at 12 kPa"] }), "Repeat at 12 kPa");
  assert.equal(D.slideLine({}), "");
  assert.equal(D.slideCount({ slides: [{}, {}, {}] }), 4);
});

test("short dates leave out this year", () => {
  const today = new Date(2026, 11, 6);
  assert.equal(D.shortDate(new Date(2026, 11, 2, 10).toISOString(), today), "Dec 2");
  assert.equal(D.shortDate(new Date(2025, 10, 24, 10).toISOString(), today), "Nov 24, 2025");
  assert.equal(D.shortDate("nonsense", today), "");
});

test("the suggestions prompt carries the deck only, and the answer is tidied", () => {
  const deck = { title: "Gel stiffness", subtitle: "Folder A", slides: [{ title: "Method", bullets: ["Gel 5%"], chart: { kind: "bar", columns: ["kPa"], dataset: "r.csv" } }] };
  const input = D.suggestionsInput(deck);
  assert.match(input, /SLIDE 1: Method/);
  assert.match(input, /CHART: bar of kPa from r\.csv/);
  assert.match(input, /"visualisations"/);
  assert.equal(D.checkSuggestions({}), "suggestions missing");
  assert.equal(D.checkSuggestions({ questions: [] }), "");
  const s = D.readSuggestions({ visualisations: ["Points  not means", "points not means", "", "a — b", "c", "d"], questions: "x" });
  assert.deepEqual(s.visualisations, ["Points not means", "a, b", "c"]);
  assert.deepEqual(s.questions, []);
});
