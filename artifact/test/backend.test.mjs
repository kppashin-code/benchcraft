import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.window = { claude: undefined };

const B = await import("../lib/backend.js");
const api = B.api;

test("the old routes work end to end against local storage", async () => {
  const p = await api("/projects", "POST", { name: "Bench", description: "" });
  const projects = await api("/projects");
  assert.equal(projects.length, 1);

  const folders = await api(`/projects/${p.id}/folders`, "POST", { name: "viability" });
  const e = await api(`/projects/${p.id}/experiments`, "POST", { title: "Plate 3", question: "Why low?", context: { plate: "96-well", passage: "P12" }, folder_id: folders[0].id, mode: "notebook", template: "wet-assay" });
  assert.equal(e.title, "Plate 3");
  assert.ok((await api(`/projects/${p.id}/glossary`)).some((g) => g.term === "technical replicate"));

  let x = await api(`/experiments/${e.id}/notes`, "POST", { body: "outer ring looked drier" });
  assert.equal(x.notes.length, 1);
  x = await api(`/notes/${x.notes[0].id}/annotations`, "POST", { body: "did 5 min not 10" });
  assert.equal(x.notes[0].annotations.length, 1);
  x = await api(`/experiments/${e.id}/highlights`, "POST", { body: "drier" });
  assert.equal(x.highlights.length, 1);
  x = await api(`/experiments/${e.id}/ink`, "POST", { strokes: [{ colour: "#000", size: 2, points: [[1, 1, 0.5]] }], width: 100, height: 50 });
  assert.equal(x.ink.length, 1);

  const list = await api(`/projects/${p.id}/experiments`);
  assert.equal(list[0].stage, "entry");
  const sugg = await api(`/projects/${p.id}/suggestions`);
  assert.deepEqual(sugg.context_values.passage, ["P12"]);

  x = await api(`/experiments/${e.id}/mode`, "PUT", { mode: "cycle" });
  const out = await api(`/experiments/${e.id}/commitments`, "POST", { observed: "18% low", interpretation: "evaporation", confidence: 70 });
  assert.equal(out.experiment.commitments.length, 1);
  await assert.rejects(api(`/experiments/${e.id}/mode`, "PUT", { mode: "notebook" }), /locked commitment/);
  await assert.rejects(api(`/commitments/${out.commitment_id}/challenge`, "POST"), /No agent is connected/);
  x = await api(`/commitments/${out.commitment_id}/resolution`, "POST", { verdict: "held", notes: "" });
  assert.equal(x.commitments[0].resolution.verdict, "held");
  const cal = await api(`/projects/${p.id}/calibration`);
  assert.equal(cal.brier_score, 0.09);
  const g = await api(`/projects/${p.id}/graph`);
  assert.equal(g.nodes.length, 1);
  assert.equal(await B.chainCheck(), null);

  const r = await api(`/projects/${p.id}/reagents`, "POST", { name: "FBS", unit: "mL", amount_total: 50, low_at: 10 });
  assert.equal(r.amount_left, 50);
  let rb = await api(`/reagents/${r.id}/use`, "POST", { experiment_id: e.id, amount: 45, note: "" });
  assert.equal(rb.amount_left, 5);
  assert.equal(rb.status, "low");
  assert.equal((await api(`/projects/${p.id}/restock`)).length, 1);
  assert.equal((await api(`/experiments/${e.id}`)).reagents[0].name, "FBS");
  rb = await api(`/uses/${rb.uses[0].id}`, "DELETE");
  assert.equal(rb.amount_left, 50);
  const media = await api(`/projects/${p.id}/reagents`, "POST", { name: "Medium" });
  rb = await api(`/reagents/${media.id}/components`, "POST", { name: "FBS", final_conc: "10%", source_reagent_id: r.id });
  assert.equal(rb.components[0].source_name, "FBS");
  assert.equal((await api(`/reagents/${r.id}`)).used_in[0].name, "Medium");

  const c = await api("/calc", "POST", { kind: "dilution", args: { c1: 1, c1_unit: "M", c2: 100, c2_unit: "mM", v2: 50, v2_unit: "mL" } });
  assert.equal(c.answer, "5 mL of stock, made up to 50 mL");
  await assert.rejects(api("/calc", "POST", { kind: "dilution", args: { c1: 1, c1_unit: "mM", c2: 1, c2_unit: "M", v2: 1, v2_unit: "mL" } }), /more concentrated/);

  const q = await api(`/experiments/${e.id}/literature/suggest`);
  assert.ok(q.query.length > 0);

  const prev = await api(`/experiments/${e.id}/deletion_preview`);
  assert.equal(prev.commitments, 1);
  await api(`/experiments/${e.id}`, "DELETE");
  assert.equal((await api(`/projects/${p.id}/experiments`)).length, 0);
  assert.equal(await B.chainCheck(), null, "deleting an entry must not break the chain");
  assert.equal((await api(`/projects/${p.id}/calibration`)).resolved_n, 0);
});

test("the old notebook export comes across with folders and a sound chain", async () => {
  const fs = await import("node:fs");
  const path = new URL("../../data/benchcraft-export.json", import.meta.url);
  if (!fs.existsSync(path)) return;
  const dump = JSON.parse(fs.readFileSync(path, "utf8"));
  const out = await B.importOldNotebook(dump);
  assert.equal(out.experiments, dump.experiments.length);
  const p = (await B.api("/projects")).find((x) => x.imported);
  assert.equal((await B.api(`/projects/${p.id}/folders`)).length, dump.folders.length);
  const exps = await B.api(`/projects/${p.id}/experiments`);
  assert.equal(exps.length, dump.experiments.length);
  assert.equal(exps.reduce((s, e) => s + e.notes.length, 0), dump.notes.length);
  assert.equal(exps.reduce((s, e) => s + e.commitment_count, 0), dump.commitments.length);
  assert.equal(await B.chainCheck(), null);
  await assert.rejects(B.importOldNotebook(dump), /already/);
});

test("to-do tasks move, trash and restore", async () => {
  let t = await B.api("/todos", "POST", { title: "Order FBS", status: "general" });
  const id = t[t.length - 1].id;
  t = await B.api(`/todos/${id}`, "PUT", { status: "progress", favorite: true, icon: "🧪" });
  assert.equal(t.find((x) => x.id === id).status, "progress");
  t = await B.api(`/todos/${id}`, "PUT", { trashed: true });
  assert.ok(t.find((x) => x.id === id).trashed_at);
  t = await B.api(`/todos/${id}`, "PUT", { trashed: false });
  assert.equal(t.find((x) => x.id === id).trashed_at, null);
  const n = await B.api("/todo_notes", "PUT", { body: "email the core" });
  assert.equal(n.body, "email the core");
});

test("ai help is off until switched on, and an early challenge needs claude, not a locked view", async () => {
  assert.equal((await B.api("/settings")).ai, false);
  assert.equal((await B.api("/settings", "PUT", { ai: true })).ai, true);
  const p = await B.api("/projects", "POST", { name: "early", description: "" });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Rosettes", mode: "notebook" });
  await assert.rejects(B.api(`/experiments/${e.id}/challenge`, "POST"), /note or two/);
  await B.api(`/experiments/${e.id}/notes`, "POST", { body: "rosettes looked smaller" });
  await assert.rejects(B.api(`/experiments/${e.id}/challenge`, "POST"), /No agent is connected/);
  assert.deepEqual((await B.api(`/experiments/${e.id}`)).early_challenges, []);
});

test("a reagent or dataset with its own kind field stays what it is", async () => {
  const p = await B.api("/projects", "POST", { name: "kinds", description: "" });
  const r = await B.api(`/projects/${p.id}/reagents`, "POST", { name: "PBS 10x", kind: "buffer" });
  assert.equal(r.kind, "buffer");
  assert.ok((await B.api(`/projects/${p.id}/reagents`)).some((x) => x.name === "PBS 10x"));
});

test("amounts written in a note come off the shelf, and come back if the note goes", async () => {
  const p = await B.api("/projects", "POST", { name: "usage", description: "" });
  const dmem = await B.api(`/projects/${p.id}/reagents`, "POST", { name: "DMEM/F-12", unit: "mL", amount_total: 500, low_at: 100 });
  await B.api(`/projects/${p.id}/reagents`, "POST", { name: "FBS", unit: "mL", amount_total: 50 });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Feed", mode: "notebook" });
  let x = await B.api(`/experiments/${e.id}/notes`, "POST", { body: "Fed both plates, used 10 mL of DMEM/F-12 and 500 uL FBS." });
  assert.equal((await B.api(`/reagents/${dmem.id}`)).amount_left, 490);
  const fbs = (await B.api(`/projects/${p.id}/reagents`)).find((r) => r.name === "FBS");
  assert.equal(fbs.amount_left, 49.5);
  assert.equal(x.notes[0].used.length, 2);
  assert.equal(x.reagents.length, 2);
  x = await B.api(`/notes/${x.notes[0].id}`, "DELETE");
  assert.equal((await B.api(`/reagents/${dmem.id}`)).amount_left, 500);
  assert.equal(x.reagents.length, 0);
});

test("vials go into boxes, thaw against an entry, and show up in the line's history", async () => {
  const p = await B.api("/projects", "POST", { name: "freezer", description: "" });
  const ls = await B.api(`/projects/${p.id}/lines`, "POST", { name: "SFC840-03-03", species: "human iPSC" });
  await B.api(`/projects/${p.id}/lines`, "POST", { name: "SFC840 TH-reporter", parent_id: ls[0].id });
  let f = await B.api(`/projects/${p.id}/storages`, "POST", { name: "-80 A", type: "-80" });
  f = await B.api(`/storages/${f[0].id}/boxes`, "POST", { label: "iPSC box 1", position: "shelf 2", rows: 9, cols: 9 });
  const box = f[0].boxes[0];
  f = await B.api(`/boxes/${box.id}/vials`, "POST", { row: 0, col: 2, cell_line_id: ls[0].id, passage: "33" });
  await assert.rejects(B.api(`/boxes/${box.id}/vials`, "POST", { row: 0, col: 2, contents: "x" }), /taken/);
  const vial = f[0].boxes[0].vials[0];
  assert.equal(vial.label, "SFC840-03-03 P33");
  assert.equal((await B.api(`/projects/${p.id}/freezer/find?q=sfc840`))[0].where, "-80 A, iPSC box 1, A3");
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Thaw for run 5", mode: "notebook" });
  f = await B.api(`/vials/${vial.id}/thaw`, "POST", { experiment_id: e.id });
  assert.equal(f[0].boxes[0].vials.length, 0);
  const line = (await B.api(`/projects/${p.id}/lines`)).find((l) => l.name === "SFC840-03-03");
  assert.deepEqual(line.events.map((x) => x.type).sort(), ["frozen", "thawed"]);
  assert.equal(line.children[0].name, "SFC840 TH-reporter");
  assert.equal((await B.api(`/experiments/${e.id}`)).cell_events[0].line_name, "SFC840-03-03");
});

test("weighing a second opinion counts reasons, not agreement", async () => {
  const { seal, ledgerOf } = await import("../lib/chain.js");
  const p = await B.api("/projects", "POST", { name: "weigh", description: "" });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Edge wells", mode: "notebook" });
  await B.api(`/experiments/${e.id}/notes`, "POST", { body: "outer ring low" });
  // A second opinion written straight in, since the model is not reachable in tests.
  const ex = { label: "l", statement: "s", kind: "technical", supports: [], contradicts: [], would_rule_out: "x" };
  const ch = await B.__insertChallengeForTest(e.id, { explanations: [ex, ex, ex], confounders: [], missing_controls: [], discriminating_experiment: { description: "d", cost: "hours", reads_out: "r" } });
  await B.api(`/challenges/${ch}/weigh`, "POST", { index: 0, stance: "moves", reason: "the drier outer ring fits evaporation" });
  await B.api(`/challenges/${ch}/weigh`, "POST", { index: 1, stance: "not", reason: "" });
  await B.api(`/challenges/${ch}/weigh`, "POST", { index: 1, stance: "not", reason: "the centre wells were fine on the same plate" });
  const j = await B.api(`/projects/${p.id}/judgment`);
  assert.equal(j.weighed, 2);
  assert.equal(j.moved_reasoned, 1);
  assert.equal(j.not_reasoned, 1);
  assert.equal(j.left_unweighed, 1);
  await assert.rejects(B.api(`/challenges/${ch}/weigh`, "POST", { index: 9, stance: "moves" }), /No such possibility/);
});

test("bookings refuse an overlap, counting the UV time after the first one", async () => {
  const p = await B.api("/projects", "POST", { name: "book", description: "" });
  await B.api(`/projects/${p.id}/bookings`, "POST", { resource: "Hood 2", start: "2026-10-28T09:00", end: "2026-10-28T10:00", buffer_min: 30, purpose: "thaw" });
  await assert.rejects(B.api(`/projects/${p.id}/bookings`, "POST", { resource: "Hood 2", start: "2026-10-28T10:15", end: "2026-10-28T11:00" }), /overlaps/);
  const ok = await B.api(`/projects/${p.id}/bookings`, "POST", { resource: "Hood 2", start: "2026-10-28T10:30", end: "2026-10-28T11:00" });
  assert.equal(ok.length, 2);
  await B.api(`/projects/${p.id}/bookings`, "POST", { resource: "Hood 1", start: "2026-10-28T10:15", end: "2026-10-28T11:00" });
});

test("today gathers next steps, open readings, short lines and admin", async () => {
  const p = await B.api("/projects", "POST", { name: "today", description: "" });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Run 5", mode: "notebook" });
  await B.api(`/experiments/${e.id}/commitments`, "POST", { observed: "gap", interpretation: "stiffness", proposed_next: "repeat with lot C", confidence: 60 });
  const ls = await B.api(`/projects/${p.id}/lines`, "POST", { name: "iPSC A" });
  await B.api(`/lines/${ls[0].id}/min`, "PUT", { min_vials: 10 });
  await B.api(`/projects/${p.id}/trainings`, "POST", { name: "Cell lab induction", status: "to do" });
  await B.api(`/projects/${p.id}/plans`, "POST", { weekday: new Date().getDay(), start: "09:00", end: "13:00", type: "maker" });
  await assert.rejects(B.api(`/projects/${p.id}/plans`, "POST", { weekday: 1, start: "14:00", end: "13:00", type: "maker" }), /end after/);
  const t = await B.api(`/projects/${p.id}/today`);
  assert.equal(t.next[0].step, "repeat with lot C");
  assert.equal(t.short_lines[0].name, "iPSC A");
  assert.equal(t.trainings[0].name, "Cell lab induction");
  assert.equal(t.blocks.length, 1);
  await assert.rejects(B.api(`/lines/${ls[0].id}/alert_draft`, "POST"), /lab manager's email/);
});

test("my own templates sit beside the built-in ones and start an entry", async () => {
  const p = await B.api("/projects", "POST", { name: "tpl", description: "" });
  await B.api(`/projects/${p.id}/templates_mine`, "POST", { name: "Matrigel coating", protocol: ["coat 1 mL per well", "30 min at 37"], caution: "pointer only" });
  const all = await B.api("/templates");
  const mine = all.find((t) => t.mine);
  assert.equal(mine.name, "Matrigel coating");
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Coat plates", template: mine.id });
  assert.equal(e.notes.filter((n) => n.source === "protocol").length, 2);
});

test("advice from any source is weighed and counted by source", async () => {
  const p = await B.api("/projects", "POST", { name: "advice", description: "" });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Run 6" });
  let x = await B.api(`/experiments/${e.id}/advice`, "POST", { source_type: "supervisor", source_name: "PI", said: "drop the outer wells", their_reason: "" });
  x = await B.api(`/experiments/${e.id}/advice`, "POST", { source_type: "paper", said: "humidify the plate", their_reason: "evaporation" });
  await B.api(`/advice/${x.advice[0].id}`, "PUT", { stance: "moves", my_reason: "" });
  await B.api(`/advice/${x.advice[1].id}`, "PUT", { stance: "moves", my_reason: "it explains the gradient across columns" });
  const j = await B.api(`/projects/${p.id}/judgment`);
  assert.equal(j.sources.supervisor.weighed, 1);
  assert.equal(j.sources.supervisor.reasoned, 0);
  assert.equal(j.sources.paper.reasoned, 1);
  await assert.rejects(B.api(`/experiments/${e.id}/advice`, "POST", { said: "" }), /what the advice was/);
});

test("purpose keeps its earlier versions", async () => {
  const p = await B.api("/projects", "POST", { name: "purpose", description: "" });
  await B.api(`/projects/${p.id}/purpose`, "POST", { text: "Find out whether stiffness drives the gap." });
  const out = await B.api(`/projects/${p.id}/purpose`, "POST", { text: "Find out what the material contributes, apart from stiffness.", why_changed: "run 4" });
  assert.match(out.current.text, /apart from stiffness/);
  assert.equal(out.history.length, 1);
});

test("the example project loads once and keeps its chain sound", async () => {
  const fs = await import("node:fs");
  const dump = JSON.parse(fs.readFileSync(new URL("../lib/example.json", import.meta.url), "utf8"));
  const out = await B.importOldNotebook(dump, { example: true });
  assert.equal(out.experiments, 5);
  assert.ok((await B.api("/projects")).some((x) => x.example && x.name.startsWith("Example: ")));
  await assert.rejects(B.importOldNotebook(dump, { example: true }), /already here/);
  assert.equal(await B.chainCheck(), null);
});

test("history keeps removed notes, search finds them only while live, the week compiles", async () => {
  const p = await B.api("/projects", "POST", { name: "audit", description: "" });
  const e = await B.api(`/projects/${p.id}/experiments`, "POST", { title: "Run 7 humidity tray" });
  let x = await B.api(`/experiments/${e.id}/notes`, "POST", { body: "tray filled with sterile water" });
  x = await B.api(`/experiments/${e.id}/notes`, "POST", { body: "a note I regret" });
  x = await B.api(`/notes/${x.notes[1].id}`, "DELETE");
  assert.equal(x.notes.length, 1);
  const h = await B.api(`/experiments/${e.id}/history`);
  assert.ok(h.some((r) => r.what === "note removed" && r.detail === "a note I regret"));
  assert.ok(h.some((r) => r.what === "entry started"));
  assert.equal((await B.api(`/projects/${p.id}/search?q=regret`)).length, 0);
  const found = await B.api(`/projects/${p.id}/search?q=sterile water`);
  assert.equal(found[0].experiment_id, e.id);
  await B.api(`/experiments/${e.id}/commitments`, "POST", { observed: "flat", interpretation: "the tray fixed the edge", proposed_next: "keep the tray" });
  const w = await B.api(`/projects/${p.id}/week`);
  assert.equal(w.entries[0].title, "Run 7 humidity tray");
  assert.equal(w.readings.length, 1);
  assert.ok(w.next.some((n) => n.step === "keep the tray"));
});

test("claims keep what they rest on, every challenge and answer, and the agent sees its own record", async () => {
  const p = await api("/projects", "POST", { name: "Claims", description: "" });
  const e = await api(`/projects/${p.id}/experiments`, "POST", { title: "Run 1", question: "Does drying cause the drop?", context: {}, mode: "notebook" });
  const x = await api(`/experiments/${e.id}/notes`, "POST", { body: "outer wells lost volume overnight" });
  let c = await api(`/projects/${p.id}/claims`, "POST", { experiment_id: e.id, text: "Edge evaporation explains the low outer wells." });
  assert.equal(c.answerable, false);
  assert.deepEqual(c.missing, ["nothing linked that it rests on", "not yet in your own words"]);
  c = await api(`/claims/${c.id}`, "PUT", { rests_on: [{ k: "note", id: x.notes[0].id, label: "outer wells" }], my_account: "the outer wells lost volume and the inner ones did not, on the same plate" });
  assert.equal(c.answerable, true);

  c = await api(`/claims/${c.id}/challenges`, "POST", { by_type: "colleague", by_name: "Sam", text: "Could it be seeding density at the edge?" });
  assert.equal(c.open, 1);
  assert.equal((await api(`/projects/${p.id}/standing`)).owed.length, 1);
  await assert.rejects(api(`/claims/${c.id}`, "DELETE"), /Withdraw it instead/);
  c = await api(`/claim_events/${c.challenges[0].id}/answer`, "POST", { outcome: "revised", reason: "seeding was checked, but only on one plate", new_text: "Edge evaporation likely explains it on this plate." });
  assert.equal(c.text, "Edge evaporation likely explains it on this plate.");
  assert.equal(c.open, 0);
  await assert.rejects(api(`/claim_events/${c.challenges[0].id}/answer`, "POST", { outcome: "stands", reason: "x" }), /already answered/);

  const seen = [];
  const prev = globalThis.window.claude;
  const sample = { json: async (input) => { seen.push(input); return { questions: ["What did the inner wells read?"], weakest_link: "one plate", would_withdraw_if: "a sealed plate shows the same drop", on_earlier: [] }; } };
  globalThis.window.claude = { use: async (n) => (n === "sample" ? sample : null) };
  try {
    c = await api(`/claims/${c.id}/agent_challenge`, "POST");
    await api(`/claim_events/${c.challenges[1].id}/answer`, "POST", { outcome: "stands", reason: "inner wells read normal, 1.0 vs 0.82" });
    c = await api(`/claims/${c.id}/agent_challenge`, "POST");
  } finally { globalThis.window.claude = prev; }
  assert.match(seen[0], /outer wells lost volume overnight/);
  assert.doesNotMatch(seen[0], /oldest first, with what the researcher answered/);
  assert.match(seen[1], /YOUR EARLIER CHALLENGES[\s\S]*inner wells read normal/);
  assert.equal(c.challenges.length, 3);

  c = await api(`/claims/${c.id}/withdraw`, "POST", { reason: "the sealed plate dropped too" });
  assert.equal(c.status, "withdrawn");
  assert.equal(c.withdrawn_reason, "the sealed plate dropped too");
  const st = await api(`/projects/${p.id}/standing`);
  assert.equal(st.withdrawn, 1);
  assert.equal(st.from_people, 1);
  assert.equal(st.from_agent, 2);
  assert.equal(await B.chainCheck(), null);
  assert.equal((await api(`/experiments/${e.id}`)).claims.length, 1);

  await api(`/experiments/${e.id}`, "DELETE");
  const kept = await api(`/projects/${p.id}/claims`);
  assert.equal(kept[0].experiment_id, null);
  assert.equal(kept[0].from_entry, "Run 1");
});

test("a second opinion is shown what it said last time and how each possibility was weighed", async () => {
  const p = await api("/projects", "POST", { name: "Opinions", description: "" });
  const e = await api(`/projects/${p.id}/experiments`, "POST", { title: "Run 2", question: "Why low?", context: {}, mode: "notebook" });
  await api(`/experiments/${e.id}/notes`, "POST", { body: "plate felt warm" });
  const ex = (l) => ({ label: l, statement: `${l} did it`, kind: "technical", supports: ["x"], contradicts: ["y"], would_rule_out: "z" });
  const seen = [];
  const sample = { json: async (input) => { seen.push(input); return { explanations: [ex("heat"), ex("drying"), ex("seeding")], confounders: [], missing_controls: [], discriminating_experiment: { description: "d", cost: "hours", reads_out: "r" }, since_last_time: seen.length > 1 ? ["still think heat"] : [] }; } };
  const prev = globalThis.window.claude;
  globalThis.window.claude = { use: async (n) => (n === "sample" ? sample : null) };
  try {
    let x = await api(`/experiments/${e.id}/challenge`, "POST");
    await api(`/challenges/${x.early_challenges[0].id}/weigh`, "POST", { index: 0, stance: "not", reason: "the incubator log was flat all night" });
    x = await api(`/experiments/${e.id}/challenge`, "POST");
    assert.deepEqual(x.early_challenges[1].blind.since_last_time, ["still think heat"]);
  } finally { globalThis.window.claude = prev; }
  assert.doesNotMatch(seen[0], /oldest first, and how the researcher weighed/);
  assert.match(seen[1], /YOUR EARLIER SECOND OPINIONS[\s\S]*heat did it[\s\S]*not, because the incubator log was flat/);
});
