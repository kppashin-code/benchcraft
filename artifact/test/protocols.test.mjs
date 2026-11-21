import test from "node:test";
import assert from "node:assert/strict";

const { register, diffLines, align, toLines, toMarkdown, parseText } = await import("../lib/protocol_routes.js");
const { bundle } = await import("../lib/cycle.js");

// The same helpers backend.js hands to register(h), over an array in memory.
function fakeBackend() {
  let recs = [], id = 0, tick = 0;
  const R = [];
  class HttpError extends Error {}
  const fail = (msg) => { throw new HttpError(msg); };
  const now = () => new Date(Date.UTC(2026, 10, 20, 9, 0, tick++)).toISOString().slice(0, 19) + "+00:00";
  const all = (kind) => recs.filter((r) => r._t === kind);
  const get = (kind, x) => recs.find((r) => r._t === kind && r.id === Number(x)) || null;
  const need = (kind, x, what) => get(kind, x) || fail(`No such ${what || kind}`);
  const ins = async (kind, fields) => { const r = { created_at: now(), ...fields, _t: kind, id: ++id }; recs = [...recs, r]; return r; };
  const upd = async (rec, fields) => { recs = recs.map((r) => (r._t === rec._t && r.id === rec.id ? { ...rec, ...fields } : r)); };
  const del = async (rec) => { recs = recs.filter((r) => !(r._t === rec._t && r.id === rec.id)); };
  const exp = (x) => bundle(recs, Number(x));
  const route = (method, pattern, fn) => R.push([method, new RegExp("^" + pattern.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"), fn]);
  register({ route, all, get, need, ins, insChained: ins, upd, del, now, fail, exp, ask: () => fail("no model"), zot: () => fail("no zotero") });
  async function api(path, method = "GET", body) {
    const [p, qs] = path.split("?");
    for (const [m, re, fn] of R) {
      const hit = m === method && re.exec(p);
      if (hit) return JSON.parse(JSON.stringify((await fn(hit.groups || {}, body || {}, new URLSearchParams(qs || ""))) ?? null));
    }
    throw new Error(`Not found: ${method} ${p}`);
  }
  return { api, ins, upd, all, get };
}

const STEPS = ["Thaw cells at 37 C", "Spin 300 g for 5 min", "Incubate 10 min at room temperature", "Read absorbance at 595 nm"];

async function setup() {
  const B = fakeBackend();
  const project = await B.ins("project", { name: "Bench" });
  const p = await B.api(`/projects/${project.id}/protocols`, "POST", {
    name: "Bradford assay", category: "Protein", summary: "Total protein in lysate.",
    steps: "1. Thaw cells at 37 C\n2. Spin 300 g for 5 min\n3) Incubate 10 min at room temperature\n- Read absorbance at 595 nm\n",
    materials: ["Bradford reagent", "BSA standard"], safety: "Bradford reagent contains phosphoric acid. Gloves and goggles.",
  });
  return { B, pid: project.id, p };
}

test("a protocol is created with numbering stripped and version 1 in its history", async () => {
  const { B, pid, p } = await setup();
  assert.deepEqual(p.steps, STEPS);
  assert.equal(p.version, 1);
  assert.equal(p.versions.length, 1);
  assert.equal(p.step_info.length, 4);
  const list = await B.api(`/projects/${pid}/protocols`);
  assert.equal(list.length, 1);
  assert.equal(list[0].run_count, 0);
  await assert.rejects(B.api(`/projects/${pid}/protocols`, "POST", { name: "  " }), /Name the protocol/);
  assert.deepEqual(toLines("1.5 mL tubes\nStep 2: Add 50 uL\n-80 freezer"), ["1.5 mL tubes", "Add 50 uL", "-80 freezer"]);
});

test("editing the steps makes a new version and needs a line on what changed", async () => {
  const { B, p } = await setup();
  const steps = [STEPS[0], STEPS[1], "Incubate 5 min at room temperature", STEPS[3], "Fit the standard curve"];
  await assert.rejects(B.api(`/protocols/${p.id}`, "PUT", { steps }), /what changed/);
  const v2 = await B.api(`/protocols/${p.id}`, "PUT", { steps, note: "5 min is enough" });
  assert.equal(v2.version, 2);
  assert.equal(v2.versions.length, 2);
  assert.equal(v2.version_note, "5 min is enough");
  // Filing it differently is not a new version.
  const moved = await B.api(`/protocols/${p.id}`, "PUT", { category: "Assays" });
  assert.equal(moved.version, 2);
  assert.equal(moved.category, "Assays");
  await assert.rejects(B.api(`/protocols/${p.id}`, "PUT", { category: "Assays" }), /Nothing has changed/);
});

test("the version diff shows added, removed and changed steps, word by word", async () => {
  const { B, p } = await setup();
  await B.api(`/protocols/${p.id}`, "PUT", { steps: ["Thaw cells at 37 C", "Incubate 5 min at room temperature", "Read absorbance at 595 nm", "Fit the standard curve"], materials: ["Bradford reagent", "BSA standard", "Cuvettes"], note: "shorter" });
  const d = await B.api(`/protocols/${p.id}/diff?from=1&to=2`);
  assert.deepEqual(d.steps.map((r) => r.type), ["same", "removed", "changed", "same", "added"]);
  const ch = d.steps[2];
  assert.equal(ch.old, "Incubate 10 min at room temperature");
  assert.equal(ch.new, "Incubate 5 min at room temperature");
  assert.ok(ch.words.some(([t, w]) => t === "removed" && w === "10"));
  assert.ok(ch.words.some(([t, w]) => t === "added" && w === "5"));
  assert.deepEqual(d.counts, { added: 1, removed: 1, changed: 1 });
  assert.deepEqual(d.materials.map((r) => r.type), ["same", "same", "added"]);
  assert.equal(d.safety.changed, false);
  // Unrelated lines are never paired as a change, and the same input gives the same rows.
  assert.deepEqual(diffLines(["Wash twice in PBS"], ["Spin at 300 g"]).map((r) => r.type), ["removed", "added"]);
  assert.deepEqual(diffLines(STEPS, [...STEPS].reverse()), diffLines(STEPS, [...STEPS].reverse()));
  assert.deepEqual(align(["a", "b", "c"], ["a", "c"]), [0, null, 1]);
});

test("notes on a step follow it through a rewording, and are kept when the step goes", async () => {
  const { B, p } = await setup();
  let v = await B.api(`/protocols/${p.id}/notes`, "POST", { step_index: 2, body: "Cover the plate" });
  v = await B.api(`/protocols/${p.id}/notes`, "POST", { step_index: 1, body: "Brake off" });
  assert.equal(v.step_info[2].notes[0].body, "Cover the plate");
  await assert.rejects(B.api(`/protocols/${p.id}/notes`, "POST", { step_index: 9, body: "x" }), /not in the protocol/);
  v = await B.api(`/protocols/${p.id}`, "PUT", { steps: [STEPS[0], "Incubate 5 min at room temperature", STEPS[3]], note: "no spin" });
  assert.equal(v.step_info[1].notes[0].body, "Cover the plate");
  assert.equal(v.step_info[1].notes[0].was, STEPS[2]);
  assert.equal(v.loose_notes[0].body, "Brake off");
  v = await B.api(`/protocol_notes/${v.step_info[1].notes[0].id}`, "DELETE");
  assert.equal(v.step_info[1].notes.length, 0);
});

test("starting a run files it in the protocol's folder with the steps as protocol lines", async () => {
  const { B, pid, p } = await setup();
  const r1 = await B.api(`/protocols/${p.id}/runs`, "POST", {});
  assert.equal(r1.folder_created, true);
  assert.equal(r1.folder_name, "Bradford assay");
  assert.equal(r1.experiment.title, "Bradford assay, 20 Nov 2026");
  assert.equal(r1.experiment.protocol_id, p.id);
  assert.equal(r1.experiment.protocol_version, 1);
  assert.deepEqual(r1.experiment.notes.map((n) => [n.source, n.body]), STEPS.map((s) => ["protocol", s]));
  const r2 = await B.api(`/protocols/${p.id}/runs`, "POST", { title: "Plate 2" });
  assert.equal(r2.folder_created, false);
  assert.equal(r2.folder_id, r1.folder_id);
  assert.equal(B.all("folder").length, 1);
  await B.api(`/protocols/${p.id}`, "PUT", { name: "Bradford (micro)" });
  assert.equal((await B.api(`/protocols/${p.id}/runs`, "POST", { title: "Plate 3" })).folder_id, r1.folder_id, "a rename keeps runs together");
  const v = await B.api(`/protocols/${p.id}`);
  assert.deepEqual(v.runs.map((r) => r.title), ["Plate 3", "Plate 2", "Bradford assay, 20 Nov 2026"]);
  assert.equal((await B.api(`/projects/${pid}/protocols`))[0].run_count, 3);
  await assert.rejects(B.api(`/protocols/${p.id}`, "DELETE"), /Archive it instead/);
  await B.api(`/protocols/${p.id}/archive`, "PUT", { archived: true });
  await assert.rejects(B.api(`/protocols/${p.id}/runs`, "POST", {}), /archived/);
  assert.equal((await B.api(`/projects/${pid}/protocols`)).length, 0);
  assert.equal((await B.api(`/projects/${pid}/protocols?include_archived=true`)).length, 1);
});

test("deviations written in runs are gathered under the step they were written on", async () => {
  const { B, p } = await setup();
  const annotate = async (run, i, body) => {
    const line = run.experiment.notes[i];
    await B.ins("step_note", { note_id: line.id, body });
  };
  const runs = [];
  for (const title of ["one", "two", "three", "four"]) runs.push(await B.api(`/protocols/${p.id}/runs`, "POST", { title }));
  await annotate(runs[0], 2, "did 5 min not 10");
  await annotate(runs[1], 2, "Did 5 min  not 10");
  await annotate(runs[2], 2, "did 5 min not 10");
  await annotate(runs[2], 1, "spun at 400 g");
  let v = await B.api(`/protocols/${p.id}`);
  const s = v.step_info[2].drift;
  assert.equal(s.of, 4);
  assert.equal(s.runs, 3);
  assert.equal(s.items[0].count, 3);
  assert.equal(s.items[0].body, "did 5 min not 10");
  assert.deepEqual(s.items[0].runs.map((r) => r.title), ["one", "two", "three"]);
  assert.equal(v.step_info[1].drift.items[0].body, "spun at 400 g");
  assert.equal(v.runs.find((r) => r.title === "three").deviations, 2);
  assert.equal((await B.api(`/projects/${p.project_id}/protocols`))[0].drift_steps, 2);

  // Folding it in changes the step; the old deviations move to "before the change" and the count resets.
  v = await B.api(`/protocols/${p.id}`, "PUT", { steps: [STEPS[0], STEPS[1], "Incubate 5 min at room temperature", STEPS[3]], note: "5 min, as the runs did" });
  assert.equal(v.step_info[2].drift.items.length, 0);
  assert.equal(v.step_info[2].drift.earlier[0].count, 3);
  assert.equal(v.step_info[2].drift.of, 0);
  assert.equal(v.step_info[1].drift.items[0].body, "spun at 400 g");
  assert.ok(v.runs.every((r) => r.older));

  // A removed line in a run does not shift the others onto the wrong step.
  const r5 = await B.api(`/protocols/${p.id}/runs`, "POST", { title: "five" });
  await B.ins("step_note", { note_id: r5.experiment.notes[3].id, body: "read at 600 nm" });
  await B.upd(B.get("note", r5.experiment.notes[0].id), { removed_at: "2026-11-20T10:00:00+00:00" });
  v = await B.api(`/protocols/${p.id}`);
  assert.equal(v.step_info[3].drift.items[0].body, "read at 600 nm");
});

test("export and import round trip keeps the steps and the history", async () => {
  const { B, pid, p } = await setup();
  await B.api(`/protocols/${p.id}`, "PUT", { steps: [...STEPS, "Fit the standard curve"], note: "added the fit" });
  const out = await B.api(`/protocols/${p.id}/export`);
  assert.equal(out.benchcraft_protocol, 1);
  assert.equal(out.versions.length, 2);
  const other = fakeBackend();
  const proj = await other.ins("project", { name: "Their bench" });
  const got = await other.api(`/projects/${proj.id}/protocols/import`, "POST", { data: JSON.stringify(out) });
  assert.equal(got.name, "Bradford assay");
  assert.deepEqual(got.steps, out.steps);
  assert.deepEqual(got.materials, out.materials);
  assert.equal(got.safety, out.safety);
  assert.equal(got.version, 2);
  assert.deepEqual(got.versions.map((x) => x.note), ["First written down", "added the fit"]);
  assert.equal(got.origin.kind, "import");
  // Importing twice does not overwrite; the copy gets its own name.
  const again = await other.api(`/projects/${proj.id}/protocols/import`, "POST", { data: out });
  assert.equal(again.name, "Bradford assay (2)");
  await assert.rejects(other.api(`/projects/${proj.id}/protocols/import`, "POST", { data: "{\"name\":\"x\"}" }), /no steps/);
  await assert.rejects(other.api(`/projects/${proj.id}/protocols/import`, "POST", { data: "" }), /Paste/);

  // Copy as text reads back in as the same protocol.
  const { markdown } = await B.api(`/protocols/${p.id}/markdown`);
  assert.match(markdown, /^# Bradford assay/);
  assert.match(markdown, /## Safety and hazards\n\nBradford reagent contains phosphoric acid/);
  assert.match(markdown, /5\. Fit the standard curve/);
  const back = parseText(markdown);
  assert.equal(back.name, "Bradford assay");
  assert.equal(back.summary, "Total protein in lysate.");
  assert.equal(back.category, "Protein");
  assert.deepEqual(back.steps, [...STEPS, "Fit the standard curve"]);
  assert.deepEqual(back.materials, ["Bradford reagent", "BSA standard"]);
  const pasted = await B.api(`/projects/${pid}/protocols/import`, "POST", { data: markdown });
  assert.equal(pasted.name, "Bradford assay (2)");
  assert.equal(pasted.version, 2);
  assert.equal(toMarkdown({ ...pasted, versions: [] }).split("## Steps")[1], markdown.split("## Steps")[1]);
});

test("starters come from templates with steps, once each", async () => {
  const B = fakeBackend();
  const proj = await B.ins("project", { name: "Bench" });
  assert.deepEqual(await B.api(`/projects/${proj.id}/protocols/starters`), []);
  const t = await B.ins("user_template", { project_id: proj.id, name: "Western blot", who: "Lab standard", protocol: ["Load 20 ug", "Run at 120 V"], caution: "Acrylamide is a neurotoxin." });
  let s = await B.api(`/projects/${proj.id}/protocols/starters`);
  assert.deepEqual(s, [{ key: `u:${t.id}`, name: "Western blot", who: "Lab standard", step_count: 2, in_library: false, from_runs: false }]);
  const p = await B.api(`/projects/${proj.id}/protocols/starters`, "POST", { key: s[0].key });
  assert.deepEqual(p.steps, ["Load 20 ug", "Run at 120 V"]);
  assert.equal(p.safety, "Acrylamide is a neurotoxin.");
  s = await B.api(`/projects/${proj.id}/protocols/starters`);
  assert.equal(s[0].in_library, true);
  await assert.rejects(B.api(`/projects/${proj.id}/protocols/starters`, "POST", { key: s[0].key }), /Already in your library/);
});

test("protocols already written into runs become starters, and keep those runs", async () => {
  const B = fakeBackend();
  const proj = await B.ins("project", { name: "Bench" });
  const f = await B.ins("folder", { project_id: proj.id, name: "Organoid passaging" });
  const runs = [];
  for (const [i, title] of ["Batch 1", "Batch 2"].entries()) {
    const e = await B.ins("experiment", { project_id: proj.id, folder_id: f.id, title, context: {}, created_at: `2026-0${i + 1}-01T10:00:00+00:00` });
    runs.push(e);
    for (const step of ["Thaw Matrigel on ice", i ? "Split 1:4" : "Split 1:3"]) await B.ins("note", { experiment_id: e.id, body: step, source: "protocol" });
  }
  const s = await B.api(`/projects/${proj.id}/protocols/starters`);
  assert.equal(s.length, 1);
  assert.equal(s[0].name, "Organoid passaging");
  assert.equal(s[0].from_runs, true);
  const p = await B.api(`/projects/${proj.id}/protocols/starters`, "POST", { key: s[0].key });
  assert.deepEqual(p.steps, ["Thaw Matrigel on ice", "Split 1:4"]);
  assert.equal(p.runs.length, 2);
  assert.deepEqual(await B.api(`/projects/${proj.id}/protocols/starters`), []);
});
