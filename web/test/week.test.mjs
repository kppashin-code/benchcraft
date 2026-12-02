// The week is the researcher's local Monday to Sunday. Run in a zone far from UTC with a
// daylight-saving change, so UTC slips and off-by-one days show up.
process.env.TZ = "America/Los_Angeles";

import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.window = {};

const { weekOf, inWeek } = await import("../lib/week.js");
const B = await import("../lib/backend.js");

test("a week is seven local days, Monday to Sunday, named after its Monday", () => {
  for (const day of ["2026-11-30", "2026-12-02", "2026-12-06"]) {
    const w = weekOf(day);
    assert.equal(w.from, "2026-11-30");
    assert.equal(w.to, "2026-12-06");
    assert.deepEqual(w.days, ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    assert.equal(w.title, "Week of 30 Nov 2026");
  }
  assert.equal(weekOf("2026-12-07").from, "2026-12-07");
});

test("a week across a month and a year boundary", () => {
  const w = weekOf("2027-01-01");
  assert.equal(w.from, "2026-12-28");
  assert.equal(w.to, "2027-01-03");
  assert.equal(w.days.length, 7);
  assert.equal(w.title, "Week of 28 Dec 2026");
});

test("a week across the clocks going back still has seven days and ends at local midnight", () => {
  const w = weekOf("2026-10-29"); // clocks go back on Sunday 1 November
  assert.equal(w.from, "2026-10-26");
  assert.equal(w.to, "2026-11-01");
  assert.equal(new Set(w.days).size, 7);
  assert.equal(w.stop.getHours(), 0);
  assert.equal(w.stop.getDate(), 2);
});

test("UTC times land on the local day they happened", () => {
  const w = weekOf("2026-12-02");
  assert.equal(inWeek(w, "2026-11-30T07:30:00+00:00"), false); // Sunday 29 Nov, 23:30 local
  assert.equal(inWeek(w, "2026-11-30T08:30:00+00:00"), true); // Monday 30 Nov, 00:30 local
  assert.equal(inWeek(w, "2026-12-07T06:00:00+00:00"), true); // Sunday 6 Dec, 22:00 local, already Monday in UTC
  assert.equal(inWeek(w, "2026-12-07T08:30:00+00:00"), false); // Monday 7 Dec local
  assert.equal(inWeek(w, "2026-12-06"), true); // a typed date is a local day
  assert.equal(inWeek(w, "2026-12-07"), false);
  assert.equal(inWeek(w, ""), false);
});

test("the week keeps to its project: another project's to-dos and cell lines stay out", async () => {
  const a = await B.api("/projects", "POST", { name: "mine", description: "" });
  const b = await B.api("/projects", "POST", { name: "other", description: "" });
  const ea = await B.api(`/projects/${a.id}/experiments`, "POST", { title: "Mine 1" });
  const eb = await B.api(`/projects/${b.id}/experiments`, "POST", { title: "Other 1" });
  await B.api("/todos", "POST", { title: "my task", status: "done", experiment_id: ea.id });
  await B.api("/todos", "POST", { title: "their task", status: "done", experiment_id: eb.id });
  await B.api("/todos", "POST", { title: "loose task", status: "done" });
  await B.api(`/projects/${b.id}/lines`, "POST", { name: "HeLa-other" });
  const lb = (await B.api(`/projects/${b.id}/lines`)).find((l) => l.name === "HeLa-other");
  await B.api(`/lines/${lb.id}/events`, "POST", { type: "passaged", passage: "12" });

  const w = await B.api(`/projects/${a.id}/week`);
  assert.deepEqual(w.done, ["my task"]);
  assert.deepEqual(w.cells, []);
  assert.deepEqual(w.entries.map((e) => e.title), ["Mine 1"]);
  const wb = await B.api(`/projects/${b.id}/week`);
  assert.deepEqual(wb.done, ["their task"]);
  assert.equal(wb.cells[0].line, "HeLa-other");
});

test("a note on Sunday night counts in that week, not the next, whatever UTC says", async (t) => {
  const p = await B.api("/projects", "POST", { name: "late", description: "" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-07T06:00:00Z") }); // Sunday 6 Dec, 22:00 local
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Sunday run" });
  await B.api(`/experiments/${e.id}/notes`, "POST", { body: "late read" });
  const w = await B.api(`/projects/${p.id}/week`);
  assert.equal(w.from, "2026-11-30");
  assert.equal(w.to, "2026-12-06");
  assert.deepEqual(w.entries.map((x) => x.title), ["Sunday run"]);
  assert.equal((await B.api(`/projects/${p.id}/week?end=2026-12-07`)).entries.length, 0);
  t.mock.timers.reset();
});

test("the brief covers this week only and lists my runs", async (t) => {
  const p = await B.api("/projects", "POST", { name: "brief", description: "" });
  const other = await B.api("/projects", "POST", { name: "brief-other", description: "" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-10T18:00:00Z") });
  const old = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Old run", mode: "cycle" });
  await B.api(`/experiments/${old.id}/commitments`, "POST", { observed: "flat", interpretation: "old reading", confidence: 60 });
  t.mock.timers.setTime(Date.parse("2026-12-02T18:00:00Z"));
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "This week's run" });
  await B.api(`/experiments/${e.id}/notes`, "POST", { body: "plated" });
  await B.api(`/projects/${other.id}/experiments`, "POST", { title: "Someone else's run" });
  const { markdown } = await B.api(`/projects/${p.id}/brief`);
  t.mock.timers.reset();
  // The old reading is out of range, so there is nothing for the model; the runs come from the record.
  assert.match(markdown, /Week of 30 Nov 2026/);
  assert.match(markdown, /## My runs/);
  assert.match(markdown, /This week's run/);
  assert.doesNotMatch(markdown, /Old run|Someone else's run/);
});
