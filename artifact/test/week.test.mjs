// The week, day by day, against a small in-memory fake of the backend helpers.
// Run in a time zone far from UTC, so a local day and a UTC day disagree near midnight.
process.env.TZ = "Pacific/Auckland";

import test from "node:test";
import assert from "node:assert/strict";

const mem = {};
globalThis.localStorage ??= { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.window ??= { claude: undefined };

const D = await import("../lib/day_routes.js");
const W = await import("../week.js");

class HttpError extends Error {}

// Local wall-clock time in November 2026, stored the way backend.js stores it: UTC with +00:00.
const at = (day, h, m = 0) => new Date(2026, 10, day, h, m).toISOString().slice(0, 19) + "+00:00";

function fakeH(seed) {
  let recs = seed.map((r) => ({ ...r }));
  let lastId = 5000;
  const R = [];
  const h = {
    route: (method, pattern, fn) => R.push([method, new RegExp("^" + pattern.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"), fn]),
    all: (kind) => recs.filter((r) => r._t === kind),
    get: (kind, id) => recs.find((r) => r._t === kind && r.id === Number(id)) || null,
    need: (kind, id, what) => h.get(kind, id) || h.fail(`No such ${what || kind}`),
    ins: async (kind, fields) => { const r = { created_at: h.now(), ...fields, _t: kind, id: ++lastId }; recs.push(r); return r; },
    insChained: async (kind, fields) => h.ins(kind, fields),
    upd: async (rec, fields) => { recs = recs.map((r) => (r._t === rec._t && r.id === rec.id ? { ...rec, ...fields } : r)); },
    del: async (rec) => { recs = recs.filter((r) => !(r._t === rec._t && r.id === rec.id)); },
    now: () => new Date().toISOString().slice(0, 19) + "+00:00",
    fail: (msg) => { throw new HttpError(msg); },
    exp: (id) => h.get("experiment", id),
    ask: async () => h.fail("This needs Claude."),
    zot: async () => h.fail("The local helper is not running."),
  };
  h.api = async (path, method = "GET", body) => {
    const [p, qs] = path.split("?");
    for (const [m, re, fn] of R) {
      if (m !== method) continue;
      const hit = re.exec(p);
      if (hit) return JSON.parse(JSON.stringify((await fn(hit.groups || {}, body || {}, new URLSearchParams(qs || ""))) ?? null));
    }
    throw new Error(`Not found: ${method} ${p}`);
  };
  D.register(h);
  return h;
}

// A week ending Friday 20 November 2026, so it runs from Saturday 14 to Friday 20.
const SEED = [
  { _t: "project", id: 1, name: "Bench" },
  { _t: "project", id: 2, name: "Someone else's" },
  { _t: "experiment", id: 10, project_id: 1, title: "Plate 3", question: "Why are edge wells low?", context: { plate: "96-well" }, created_at: at(16, 9),
    outcome: { status: "failed", note: "edges low again", at: at(18, 15) } },
  { _t: "experiment", id: 11, project_id: 1, title: "HeLa viability", question: "Does drug X kill HeLa?", created_at: at(2, 9),
    outcome: { status: "failed", note: "", at: at(19, 11) } },
  { _t: "experiment", id: 12, project_id: 1, title: "Western blot", question: "", created_at: at(1, 9) },
  { _t: "experiment", id: 20, project_id: 2, title: "Not mine", created_at: at(17, 9) },
  { _t: "note", id: 100, experiment_id: 10, body: "outer ring looked drier", source: "typed", created_at: at(16, 10) },
  { _t: "note", id: 101, experiment_id: 10, body: "Seed cells at 10k per well", source: "protocol", created_at: at(16, 9) },
  { _t: "note", id: 102, experiment_id: 10, body: "removed thought", source: "typed", created_at: at(16, 11), removed_at: at(16, 12) },
  { _t: "note", id: 103, experiment_id: 12, body: "just after midnight on Saturday", source: "typed", created_at: at(14, 0, 30) },
  { _t: "note", id: 104, experiment_id: 12, body: "late on the Friday before", source: "typed", created_at: at(13, 23, 30) },
  { _t: "note", id: 105, experiment_id: 12, body: "late on Friday the 20th", source: "typed", created_at: at(20, 23, 30) },
  { _t: "note", id: 106, experiment_id: 12, body: "just after midnight on Saturday the 21st", source: "typed", created_at: at(21, 0, 30) },
  { _t: "note", id: 107, experiment_id: 12, body: "transfer looked patchy", source: "typed", created_at: at(17, 14) },
  { _t: "note", id: 108, experiment_id: 20, body: "another project's note", source: "typed", created_at: at(17, 10) },
  { _t: "commitment", id: 200, experiment_id: 10, observed: "outer ring 18% lower", interpretation: "evaporation at the edges", proposed_next: "repeat with a humidity tray", surprise: "", confidence: 70, locked_at: at(17, 16) },
  { _t: "suspect", id: 300, experiment_id: 10, by: "me", text: "incubator shelf runs dry", created_at: at(18, 16) },
  { _t: "cause", id: 301, experiment_id: 11, text: "passage drift", created_at: at(19, 12) },
  { _t: "advice", id: 400, experiment_id: 12, source_type: "supervisor", source_name: "", said: "use fresh transfer buffer", their_reason: "", stance: "not", my_reason: "buffer was made on Monday", weighed_at: at(18, 9), created_at: at(17, 15) },
  { _t: "reagent", id: 500, project_id: 1, name: "DMEM high glucose", unit: "mL" },
  { _t: "reagent", id: 501, project_id: 1, name: "PBS", unit: "mL" },
  { _t: "reagent_use", id: 510, reagent_id: 500, experiment_id: 10, amount: 20, note: "", created_at: at(16, 9, 30) },
  { _t: "reagent_use", id: 511, reagent_id: 500, experiment_id: 10, amount: 25, note: "", created_at: at(18, 9, 30) },
  { _t: "reagent_use", id: 512, reagent_id: 501, experiment_id: null, amount: 5, note: "", created_at: at(18, 10) },
  { _t: "cell_line", id: 600, project_id: 1, name: "HeLa" },
  { _t: "line_event", id: 610, cell_line_id: 600, type: "passaged", passage: "14", date: "2026-11-19", experiment_id: null, note: "", created_at: at(19, 8) },
  { _t: "todo", id: 700, title: "Order tips", status: "done", updated_at: at(19, 17), trashed_at: null, position: 1 },
  { _t: "todo", id: 701, title: "Still to do", status: "general", updated_at: at(19, 17), trashed_at: null, position: 1 },
];

test("days are local days, seven of them, with the right things on each", async () => {
  const h = fakeH(SEED);
  const w = await h.api("/projects/1/days?end=2026-11-20");
  assert.equal(w.from, "2026-11-14");
  assert.equal(w.to, "2026-11-20");
  assert.deepEqual(w.days.map((d) => d.date), ["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"]);
  assert.deepEqual(w.days.map((d) => d.weekday), ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
  const texts = w.days.flatMap((d) => d.items.map((i) => i.text));
  const on = (date) => w.days.find((d) => d.date === date).items.map((i) => i.text);

  // 00:30 local on the 14th is 11:30 UTC on the 13th; it belongs to the 14th.
  assert.ok(on("2026-11-14").includes("just after midnight on Saturday"));
  assert.ok(!texts.includes("late on the Friday before"));
  // 23:30 local on the 20th is still the 20th; 00:30 on the 21st (still the 20th in UTC) is not this week.
  assert.ok(on("2026-11-20").includes("late on Friday the 20th"));
  assert.ok(!texts.includes("just after midnight on Saturday the 21st"));

  assert.deepEqual(on("2026-11-15"), [], "an empty day is kept");
  assert.ok(!texts.includes("Seed cells at 10k per well"), "protocol steps copied in at the start are left out");
  assert.ok(!texts.includes("removed thought"), "removed notes are left out");
  assert.ok(!texts.includes("another project's note"), "other projects are left out");
  assert.ok(!texts.some((t) => /70|confidence/i.test(t)), "confidence is never shown");

  const mon = w.days.find((d) => d.date === "2026-11-16").items;
  assert.deepEqual(mon.map((i) => i.kind), ["started", "used", "note"], "a day is in time order");
  assert.equal(mon[0].experiment_id, 10);
  assert.equal(mon[0].title, "Plate 3");
  assert.equal(mon[0].text, "Motivation: Why are edge wells low?");
  assert.equal(w.days.find((d) => d.date === "2026-11-18").items.find((i) => i.kind === "result").text, "Run failed: edges low again");
  const thu = w.days.find((d) => d.date === "2026-11-19").items;
  assert.deepEqual(thu.map((i) => i.kind).sort(), ["cause", "cells", "done", "result"]);
  assert.equal(thu.find((i) => i.kind === "cells").text, "HeLa passaged, P14");
  assert.equal(thu.find((i) => i.kind === "cells").experiment_id, null);
  assert.equal(w.days.find((d) => d.date === "2026-11-18").items.find((i) => i.kind === "weighed").text,
    "Not moved by “use fresh transfer buffer”. Reason: buffer was made on Monday");

  assert.deepEqual(w.next, [{ experiment_id: 10, title: "Plate 3", step: "repeat with a humidity tray" }]);
});

test("the summary is counted from the record, the same every time", async () => {
  const h = fakeH(SEED);
  const w = await h.api("/projects/1/days?end=2026-11-20");
  assert.deepEqual(w.summary, [
    "3 entries worked on across 6 days, 1 newly started",
    "2 runs failed, 1 cause found (passage drift)",
    "1 reading written; 1 piece of advice weighed",
    "Most used: DMEM high glucose, 45 mL",
    "Cells: HeLa passaged",
    "1 to-do done",
  ]);
  assert.deepEqual((await h.api("/projects/1/days?end=2026-11-20")).summary, w.summary);
});

test("an empty week is kept, quietly", async () => {
  const h = fakeH(SEED);
  const w = await h.api("/projects/1/days?end=2026-10-10");
  assert.equal(w.days.length, 7);
  assert.ok(w.days.every((d) => d.items.length === 0));
  assert.deepEqual(w.summary, ["Nothing in the record for these seven days."]);
  assert.deepEqual(w.next, []);
  const md = W.weekMarkdown(w);
  assert.match(md, /Sunday 4 to Saturday 10 October, nothing recorded/);
  await assert.rejects(h.api("/projects/99/days"), /No such project/);
});

test("a thin week still gets three lines", async () => {
  const h = fakeH([SEED[0], { _t: "todo", id: 1, title: "Clean hood", status: "done", updated_at: at(16, 9) }, { _t: "todo", id: 2, title: "Book scope", status: "done", updated_at: at(17, 9) }]);
  const w = await h.api("/projects/1/days?end=2026-11-20");
  assert.deepEqual(w.summary, ["No entries worked on; 2 things recorded across 2 days", "2 to-dos done", "5 days with nothing recorded"]);
});

test("the plan for next week round trips, one note per week", async () => {
  const h = fakeH(SEED);
  assert.deepEqual(await h.api("/projects/1/week_note?end=2026-11-20"), { week_end: "2026-11-20", body: "", updated_at: null });
  let n = await h.api("/projects/1/week_note?end=2026-11-20", "PUT", { body: "Repeat plate 3 with a humidity tray.\n" });
  assert.equal(n.body, "Repeat plate 3 with a humidity tray.");
  assert.ok(n.updated_at);
  n = await h.api("/projects/1/week_note?end=2026-11-20", "PUT", { body: "Repeat plate 3 with a humidity tray, then a new HeLa vial." });
  assert.equal((await h.api("/projects/1/week_note?end=2026-11-20")).body, "Repeat plate 3 with a humidity tray, then a new HeLa vial.");
  assert.equal(h.all("week_note").length, 1);
  assert.equal((await h.api("/projects/1/week_note?end=2026-11-13")).body, "", "another week has its own note");
  assert.equal((await h.api("/projects/2/week_note?end=2026-11-20")).body, "", "another project has its own note");
});

const PLAN = "Repeat plate 3 with a humidity tray. Thaw a new HeLa vial at a low passage.";
const ANSWER = () => ({
  next: [
    { text: "Run one plate with only the outer ring filled with medium and no cells, read the same day.", because: "If the edges still read low without cells, the plate reader or evaporation is at fault, not the cells.", cites: 4, quote: "outer ring looked drier", differs: "Your plan repeats the full plate; this isolates the edge effect for a day's work." },
    { text: "Check the passage number of the HeLa used on Thursday against the earlier runs.", because: "A cause was named as passage drift.", cites: 999, quote: "Cause found: passage drift", differs: "Your plan thaws a new vial; this checks whether the old one explains the earlier failures." },
    { text: "Repeat plate 3 with a humidity tray.", because: "Edges were low.", cites: 4, quote: "outer ring looked drier", differs: "None." },
    { text: "A fourth step that should be dropped.", because: "", cites: 1, quote: "", differs: "" },
  ],
  reading: [{ query: "edge effect evaporation 96-well plate viability assay", text: "Studies measuring evaporation at plate edges.", because: "It bears on whether the low edges are a plate artefact.", cites: 4, quote: "outer ring looked drier" }],
  questions: [
    { text: "What would you expect a humidity tray to change if the cause were the reader, not evaporation?", because: "Your reading names evaporation.", cites: 7, quote: "evaporation at the edges" },
    { text: "Second question?", because: "", cites: 1, quote: "" },
    { text: "A third question that should be dropped?", because: "", cites: 1, quote: "" },
  ],
});

test("suggestions are refused until the researcher has written a plan", async () => {
  const h = fakeH(SEED);
  let asked = 0;
  h.ask = async () => { asked += 1; return ANSWER(); };
  await assert.rejects(h.api("/projects/1/days/suggest", "POST", { end: "2026-11-20" }), /Write your own plan for next week first/);
  await h.api("/projects/1/week_note?end=2026-11-20", "PUT", { body: "   \n " });
  await assert.rejects(h.api("/projects/1/days/suggest", "POST", { end: "2026-11-20" }), /Write your own plan for next week first/);
  await h.api("/projects/1/week_note?end=2026-10-10", "PUT", { body: PLAN });
  await assert.rejects(h.api("/projects/1/days/suggest", "POST", { end: "2026-10-10" }), /nothing in this week's record/);
  assert.equal(asked, 0, "the model is never called without a plan and a record");
});

test("suggestions are stored with what they rest on, and replaced only while still open", async () => {
  const h = fakeH(SEED);
  let prompt = "";
  h.ask = async (input, { check }) => { prompt = input; const out = ANSWER(); assert.equal(check(out), ""); return out; };
  await h.api("/projects/1/week_note?end=2026-11-20", "PUT", { body: PLAN });
  const w = await h.api("/projects/1/days?end=2026-11-20");
  const flat = D.flatten(w);
  assert.equal(flat[3].text, "outer ring looked drier", "the numbering the test relies on");
  assert.equal(flat[6].kind, "reading");

  const list = await h.api("/projects/1/days/suggest", "POST", { end: "2026-11-20" });
  assert.ok(prompt.includes(PLAN), "the model sees the researcher's plan");
  assert.ok(prompt.includes("[4] Monday 16 November, note in Plate 3: outer ring looked drier"), "the record is numbered for citing");
  assert.ok(prompt.includes("repeat with a humidity tray"), "the model sees the next steps they wrote");
  assert.ok(prompt.includes("not their manager"));
  assert.ok(!/confidence/i.test(prompt.split("---")[1]), "confidence is never sent");

  assert.deepEqual(list.map((s) => s.kind), ["next", "next", "next", "reading", "question", "question"], "at most 3 next steps and 2 questions");
  const [a, b, c] = list;
  assert.equal(a.rests_on, "Monday 16 November, note in Plate 3: outer ring looked drier", "rests_on is the record's own text");
  assert.equal(a.cited, true);
  assert.equal(a.experiment_id, 10);
  assert.equal(a.status, "open");
  assert.equal(a.week_end, "2026-11-20");
  assert.equal(a.project_id, 1);
  assert.match(a.differs, /isolates the edge effect/);
  assert.equal(b.cited, true, "a wrong number is mended from the quote");
  assert.equal(b.experiment_id, 11);
  assert.match(b.rests_on, /Cause found: passage drift/);
  assert.equal(c.echoes_plan, true, "a step that repeats the plan is marked as such");
  assert.equal(a.echoes_plan, false);
  const r = list.find((s) => s.kind === "reading");
  assert.equal(r.query, "edge effect evaporation 96-well plate viability assay");
  assert.deepEqual(await h.api("/projects/1/suggestions_for?end=2026-11-20"), list);
  assert.deepEqual(await h.api("/projects/1/suggestions_for?end=2026-11-13"), []);

  await h.api(`/suggestions/${a.id}`, "PUT", { status: "declined", reason: "I ran that control last month" });
  await h.api("/projects/1/days/suggest", "POST", { end: "2026-11-20" });
  const again = await h.api("/projects/1/suggestions_for?end=2026-11-20");
  assert.equal(again.length, 7, "the declined one stays; the open ones were replaced");
  assert.equal(again.filter((s) => s.status === "declined").length, 1);
  assert.ok(prompt.includes("I ran that control last month"), "the agent is shown what was declined and why");
});

test("not now needs a reason; accepting a next step makes a to-do", async () => {
  const h = fakeH(SEED);
  h.ask = async () => ANSWER();
  await h.api("/projects/1/week_note?end=2026-11-20", "PUT", { body: PLAN });
  const list = await h.api("/projects/1/days/suggest", "POST", { end: "2026-11-20" });
  const [a, b] = list;
  const q = list.find((s) => s.kind === "question");

  await assert.rejects(h.api(`/suggestions/${a.id}`, "PUT", { status: "declined" }), /few words/);
  await assert.rejects(h.api(`/suggestions/${a.id}`, "PUT", { status: "declined", reason: "no" }), /few words/);
  await assert.rejects(h.api(`/suggestions/${a.id}`, "PUT", { status: "maybe" }), /Accept it, or say not now/);
  let out = await h.api(`/suggestions/${a.id}`, "PUT", { status: "declined", reason: "reader was serviced last week" });
  const da = out.find((s) => s.id === a.id);
  assert.equal(da.status, "declined");
  assert.equal(da.reason, "reader was serviced last week");
  assert.equal(h.all("todo").length, 2, "declining makes no to-do");

  out = await h.api(`/suggestions/${b.id}`, "PUT", { status: "accepted" });
  const todos = h.all("todo");
  assert.equal(todos.length, 3);
  const t = todos.find((x) => x.title === b.text);
  assert.ok(t, "the to-do carries the suggestion's text");
  assert.equal(t.status, "general");
  assert.equal(t.kind_of, "task");
  assert.equal(t.experiment_id, 11);
  assert.equal(t.position, 2, "it goes to the end of the column");
  assert.equal(t.trashed_at, null);
  assert.match(t.body, /From the agent's suggestions/);
  assert.match(t.body, /Rests on: .*passage drift/);
  assert.equal(out.find((s) => s.id === b.id).todo_id, t.id);
  await h.api(`/suggestions/${b.id}`, "PUT", { status: "accepted" });
  assert.equal(h.all("todo").length, 3, "accepting twice makes one to-do");

  await h.api(`/suggestions/${q.id}`, "PUT", { status: "accepted" });
  assert.equal(h.all("todo").length, 3, "only next steps become to-dos");
  await assert.rejects(h.api("/suggestions/123456", "PUT", { status: "accepted" }), /No such suggestion/);
});

test("the copy is markdown, by day, with the plan and only what was taken from the agent", async () => {
  const h = fakeH(SEED);
  const w = await h.api("/projects/1/days?end=2026-11-20");
  const md = W.weekMarkdown(w, PLAN, [
    { kind: "next", status: "accepted", text: "Run an edge-only plate", rests_on: "Monday 16 November, note in Plate 3: outer ring looked drier" },
    { kind: "next", status: "open", text: "An idea left open" },
  ]);
  assert.match(md, /^# The week, 14 to 20 November 2026\n/);
  assert.match(md, /- 2 runs failed, 1 cause found \(passage drift\)/);
  assert.match(md, /_Sunday 15 November, nothing recorded\._/);
  assert.match(md, /## Monday 16 November\n\n- \*\*Plate 3\*\*\n  - started: Motivation: Why are edge wells low\?/);
  assert.match(md, /## Thursday 19 November[\s\S]*- cells: HeLa passaged, P14/);
  assert.match(md, /## My plan for next week\n\nRepeat plate 3/);
  assert.match(md, /## Taken from the agent's suggestions\n\n- Run an edge-only plate\n  - rests on: Monday 16 November/);
  assert.ok(!md.includes("An idea left open"));
  assert.ok(!md.includes("—"), "no em dashes");
});

test("week ranges read plainly across months and years", () => {
  assert.equal(W.rangeLabel("2026-11-14", "2026-11-20"), "14 to 20 November 2026");
  assert.equal(W.rangeLabel("2026-11-28", "2026-12-04"), "28 November to 4 December 2026");
  assert.equal(W.rangeLabel("2026-12-29", "2027-01-04"), "29 December 2026 to 4 January 2027");
  assert.equal(D.shiftDay("2026-03-01", -7), "2026-02-22");
  assert.equal(D.localDay("2026-11-19"), "2026-11-19");
  assert.equal(D.localDay("not a date"), "");
});

test("the prompt keeps its rules", () => {
  for (const rule of ["not their manager", "cites one numbered item", "Do not repeat the researcher's plan", "cheap, discriminating", "search query", "Never give a paper title", "no urgency", "consensus", "certainty words", "At most three next steps, three reading queries and two questions"]) {
    assert.ok(D.WEEK_SYSTEM.includes(rule), `missing rule: ${rule}`);
  }
  assert.ok(!D.WEEK_SYSTEM.includes("—"));
  assert.equal(D.checkSuggest(null), "no suggestions");
  assert.equal(D.checkSuggest({}), "no suggestion lists");
  const d = { next: [{ text: "" }, { text: "ok" }], reading: [{ query: "" }], questions: "nope" };
  assert.equal(D.checkSuggest(d), "");
  assert.deepEqual(d, { next: [{ text: "ok" }], reading: [], questions: [] });
});
