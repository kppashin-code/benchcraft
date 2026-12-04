import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import fs from "node:fs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.window = {};

const B = await import("../lib/backend.js");

// One row of each table beyond the notebook, with ids that only make sense inside the file.
const FIXTURE = {
  benchcraft_export: 1,
  projects: [{ id: 7, name: "Fixture", description: "", created_at: "2026-01-01T09:00:00+00:00" }],
  experiments: [{ id: 3, project_id: 7, folder_id: null, parent_experiment_id: null, title: "Run A", mode: "cycle", question: "", context_json: "{}", created_at: "2026-01-02T09:00:00+00:00" }],
  reagents: [{ id: 4, project_id: 7, name: "Buffer", unit: "mL", amount_total: 10, amount_left: 10, low_at: 2, archived: 0 }],
  datasets: [{ id: 6, project_id: 7, experiment_id: 3, label: "Plate", filename: "plate.csv", columns_json: "[]" }],
  commitments: [{ id: 2, experiment_id: 3, observed: "o", interpretation: "i", confidence: 60, locked_at: "2026-01-03T09:00:00+00:00" }],
  purposes: [{ id: 1, project_id: 7, text: "Why", why_changed: "" }],
  advice: [{ id: 1, experiment_id: 3, source_type: "peer", source_name: "A colleague", said: "Add a control." }],
  storages: [{ id: 5, project_id: 7, name: "Freezer", type: "-80", location: "" }],
  boxes: [{ id: 8, storage_id: 5, label: "Box 1", position: "", rows: 9, cols: 9 }],
  cell_lines: [
    { id: 9, project_id: 7, name: "Child", parent_id: 11, species: "", source: "", myco_tested: "", notes: "" },
    { id: 11, project_id: 7, name: "Parent", parent_id: null, species: "", source: "", myco_tested: "", notes: "" },
  ],
  vials: [
    { id: 1, box_id: 8, row: 0, col: 0, cell_line_id: 9, reagent_id: null, contents: "", passage: "3", frozen_on: "2026-01-02", removed_at: null },
    { id: 2, box_id: 8, row: 0, col: 1, cell_line_id: null, reagent_id: 4, contents: "", passage: "", frozen_on: "2026-01-02", removed_at: null },
  ],
  line_events: [{ id: 1, cell_line_id: 9, type: "passaged", passage: "4", date: "2026-01-03", experiment_id: 3, note: "" }],
  trainings: [{ id: 1, project_id: 7, name: "Induction", status: "done" }],
  rotas: [{ id: 1, project_id: 7, task: "Top up LN2", who: "", due: "2026-01-05", done: false }],
  approvals: [{ id: 1, project_id: 7, what: "Order", approver: "", status: "pending" }],
  contacts: [{ id: 1, project_id: 7, role: "Lab manager", name: "", email: "lm@example.org" }],
  plans: [{ id: 1, project_id: 7, weekday: 1, start: "09:00", end: "12:00", type: "maker", label: "" }],
  bookings: [{ id: 1, project_id: 7, resource: "Hood", start: "2026-01-04T09:00", end: "2026-01-04T10:00", buffer_min: 0, purpose: "Seed", experiment_id: 3 }],
  checklists: [{ id: 12, project_id: 7, name: "Close down", items: ["UV on"], when: "daily" }],
  check_logs: [{ id: 1, checklist_id: 12, date: "2026-01-04", done: true, note: "" }],
  questions: [{ id: 13, project_id: 7, text: "Does it hold?", why: "", status: "open", yielded: "" }],
  todos: [{ id: 1, title: "Repeat run A", body: "", due: "", status: "progress", position: 1, experiment_id: 3, favorite: false, trashed_at: null }],
  todo_notes: [{ id: 1, body: "Board note" }],
  claims: [{ id: 14, project_id: 7, experiment_id: 3, text: "It holds.", status: "standing", basis: "own", my_account: "", relied_on: "", why_trust: "", question_id: 13,
    rests_on: [{ k: "reading", id: "2", label: "reading" }, { k: "dataset", id: "6", label: "plate" }], created_at: "2026-01-03T10:00:00+00:00" }],
  claim_events: [
    { id: 1, claim_id: 14, type: "asserted", text: "It holds.", basis: "own", created_at: "2026-01-03T10:00:00+00:00" },
    { id: 2, claim_id: 14, type: "challenged", by_type: "colleague", by_name: "A colleague", text: "Why?", created_at: "2026-01-03T11:00:00+00:00" },
    { id: 3, claim_id: 14, type: "answered", answers: 2, outcome: "stands", text: "Because.", created_at: "2026-01-03T12:00:00+00:00" },
  ],
};

test("every table beyond the notebook imports with its links to the new ids", async () => {
  await B.importOldNotebook(FIXTURE);
  const p = (await B.api("/projects")).find((x) => x.imported);
  const [e] = await B.api(`/projects/${p.id}/experiments`);
  const [reagent] = await B.api(`/projects/${p.id}/reagents`);

  const [s] = await B.api(`/projects/${p.id}/freezer`);
  assert.equal(s.name, "Freezer");
  assert.equal(s.boxes.length, 1);
  const vials = s.boxes[0].vials;
  assert.deepEqual(vials.map((v) => v.label).sort(), ["Buffer", "Child P3"]);
  assert.equal(vials.find((v) => v.reagent_id).reagent_id, reagent.id);

  const lines = await B.api(`/projects/${p.id}/lines`);
  const child = lines.find((l) => l.name === "Child");
  assert.equal(child.parent_name, "Parent");
  assert.equal(child.vials_left, 1);
  assert.equal(child.events.find((x) => x.type === "passaged").experiment_id, e.id);

  for (const path of ["trainings", "rotas", "approvals", "contacts", "plans", "bookings", "checklists", "questions"]) {
    assert.equal((await B.api(`/projects/${p.id}/${path}`)).length, 1, path);
  }
  assert.equal((await B.api(`/projects/${p.id}/bookings`))[0].experiment_id, e.id);
  const [cl] = await B.api(`/projects/${p.id}/checklists`);
  const [q] = await B.api(`/projects/${p.id}/questions`);
  const today = await B.api(`/projects/${p.id}/purpose`);
  assert.equal(today.current.text, "Why");

  const bundle = await B.api(`/experiments/${e.id}`);
  assert.equal(bundle.advice.length, 1);
  const [todo] = (await B.api("/todos")).filter((t) => t.title === "Repeat run A");
  assert.equal(todo.experiment_id, e.id);
  assert.equal(todo.status, "progress");
  assert.equal((await B.api("/todo_notes")).body, "Board note");

  const [c] = await B.api(`/projects/${p.id}/claims`);
  assert.equal(c.experiment_id, e.id);
  assert.equal(c.question_id, q.id);
  assert.equal(c.rests_on.find((r) => r.k === "reading").id, String(bundle.commitments[0].id));
  assert.equal(c.rests_on.find((r) => r.k === "dataset").id, String(bundle.datasets[0].id));
  assert.deepEqual(c.events.map((x) => x.type), ["asserted", "challenged", "answered"]);
  assert.equal(c.challenges.length, 1);
  assert.ok(c.challenges[0].answer, "the answer still points at its challenge");
  assert.equal(await B.chainCheck(), null);
  assert.ok(cl.id !== 12 && q.id !== 13, "ids are the store's, not the file's");
});

test("the example lab fills every page and moves its dates to this week", async () => {
  const dump = JSON.parse(fs.readFileSync(new URL("../lib/example.json", import.meta.url), "utf8"));
  assert.ok(Buffer.byteLength(JSON.stringify(dump)) < 200000);
  const out = await B.importOldNotebook(dump, { example: true });
  assert.equal(out.experiments, 13);
  const p = (await B.api("/projects")).find((x) => x.example);
  assert.ok(p.name.startsWith("Example: "));
  assert.equal(await B.chainCheck(), null);

  const g = await B.api(`/projects/${p.id}/graph`);
  assert.equal(g.nodes.length, 13);
  assert.equal(g.edges.length, 11);
  assert.equal((await B.api(`/projects/${p.id}/folders`)).length, 3);
  assert.equal((await B.api(`/projects/${p.id}/reagents`)).length, 11);
  assert.equal((await B.api(`/projects/${p.id}/restock`)).length, 3);
  const fz = await B.api(`/projects/${p.id}/freezer`);
  assert.deepEqual([fz.length, fz.flatMap((s) => s.boxes).length, fz.flatMap((s) => s.boxes.flatMap((b) => b.vials)).length], [3, 4, 16]);
  const lines = await B.api(`/projects/${p.id}/lines`);
  assert.equal(lines.length, 3);
  assert.equal(lines.find((l) => l.name === "FB-7 SMA-GFP").parent_name, "FB-7");
  assert.equal(lines.flatMap((l) => l.events).length, 13);
  for (const [path, n] of [["trainings", 4], ["bookings", 5], ["rotas", 4], ["checklists", 2], ["approvals", 3], ["contacts", 4], ["questions", 4]]) {
    assert.equal((await B.api(`/projects/${p.id}/${path}`)).length, n, path);
  }
  const claims = await B.api(`/projects/${p.id}/claims`);
  assert.equal(claims.length, 4);
  assert.equal(claims.filter((c) => c.status === "withdrawn").length, 1);
  assert.ok(claims.some((c) => c.basis === "relied"));
  assert.ok(claims.some((c) => c.challenges.some((x) => x.by_type === "colleague")));
  const todos = (await B.api("/todos")).filter((t) => dump.todos.some((d) => d.title === t.title));
  assert.deepEqual(["general", "progress", "done"].map((s) => todos.filter((t) => t.status === s).length), [4, 3, 4]);

  // The example's last day becomes today, so the week and the brief have something in them.
  const week = await B.api(`/projects/${p.id}/week`);
  assert.ok(week.entries.length >= 3);
  assert.ok(week.readings.length >= 1);
  assert.ok(week.cells.length >= 1);
  assert.ok(week.done.length >= 1);
  await assert.rejects(B.importOldNotebook(dump, { example: true }), /already here/);
});
