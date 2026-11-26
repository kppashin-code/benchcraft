import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.window = { claude: undefined };

const L = await import("../lib/runlogic.js");
const calc = await import("../lib/calc.js");
const B = await import("../lib/backend.js");
const api = B.api;

test("seeding works from the count to the pipette", () => {
  const r = calc.run("seeding", { count: 500000, want: 10000, wells: 24, well_ul: 100, extra: 10 });
  assert.match(r.answer, /^20 uL of suspension per well/);
  assert.ok(r.steps.some((s) => /528 uL of suspension with 2112 uL of medium/.test(s)));
  assert.throws(() => calc.run("seeding", { count: 50000, want: 10000, wells: 1, well_ul: 100 }), /too dilute/);
  assert.equal(calc.run("count", { cells: 200, squares: 4, dilution: 2 }).value, 1000000);
});

test("the run sheet folds synonyms into its groups", () => {
  const g = L.sheetGroups({ "Cell line": "HEK293", P: "p14", "matrigel lot": "A12", colour: "pink" });
  const flat = Object.fromEntries(g.flatMap((x) => x.rows).filter((r) => r.value).map((r) => [r.canon, r.value]));
  assert.equal(flat["cell line"], "HEK293");
  assert.equal(flat.passage, "p14");
  assert.equal(flat["reagent lot"], "A12");
  assert.equal(g.find((x) => x.id === "other").rows[0].key, "colour");
});

const plateOf = (cols) => {
  const p = { format: 96, groups: [], wells: {} };
  cols.forEach((name, c) => {
    p.groups.push({ id: `g${c}`, name, colour: "#3d7cc9" });
    for (let r = 0; r < 8; r++) p.wells[L.wellName(r, c)] = `g${c}`;
  });
  return p;
};

test("plate checks catch the edge and the column-per-dose layout", () => {
  const lint = L.plateLint(plateOf(["vehicle", "0.1 uM", "1 uM", "10 uM"]));
  assert.ok(lint.some((l) => l.kind === "edge" && /vehicle/.test(l.text)));
  assert.ok(lint.some((l) => l.kind === "position"));
  assert.ok(!lint.some((l) => l.kind === "control"));
  const csv = L.plateCsv(plateOf(["vehicle"]));
  assert.equal(csv.split("\n")[1], "A1,A,1,vehicle");
  assert.equal(csv.trim().split("\n").length, 97);
});

test("echo measures how much of your text is the agent's wording", () => {
  const agent = "Edge evaporation, not the compound, explains the drop in the outer columns over 48 hours.";
  assert.ok(L.echo("I think edge evaporation, not the compound, explains the drop in the outer columns.", agent) > 0.5);
  assert.equal(L.echo("The vehicle wells were flat once the outer ring was excluded from the analysis.", agent), 0);
  assert.equal(L.echo("too short", agent), 0);
});

test("what changed, suspects first, the cause, and who called it", async () => {
  const p = await api("/projects", "POST", { name: "Organoids", description: "Why do some batches not form?" });
  const f = (await api(`/projects/${p.id}/folders`, "POST", { name: "Organoid formation" }))[0];
  const a = await api(`/projects/${p.id}/experiments`, "POST", { title: "Batch 7", question: "Do they form?", context: { "cell line": "HUES8", passage: "P12", "matrigel lot": "A1" }, folder_id: f.id });
  await api(`/experiments/${a.id}/outcome`, "PUT", { status: "worked" });
  await new Promise((r) => setTimeout(r, 5));
  let b = await api(`/projects/${p.id}/experiments`, "POST", { title: "Batch 8", question: "Do they form?", context: { "cell line": "HUES8", passage: "P22", "matrigel lot": "B4" }, folder_id: f.id });
  b = await api(`/experiments/${b.id}/runsheet`, "PUT", { context: { "cell line": "HUES8", passage: "P22", "matrigel lot": "B4", operator: "KP" }, plate: plateOf(["vehicle", "drug"]) });
  assert.equal(b.plate.groups.length, 2);
  b = await api(`/experiments/${b.id}/outcome`, "PUT", { status: "failed", note: "no organoids by day 5" });
  assert.equal(b.outcome.status, "failed");

  const cmp = await api(`/experiments/${b.id}/compare`);
  assert.equal(cmp.reference_id, a.id);
  const d = await api(`/experiments/${b.id}/diff`);
  const keys = d.rows.filter((r) => !r.same && !r.info).map((r) => r.key);
  assert.ok(keys.includes("passage") && keys.includes("reagent lot"));
  assert.ok(!keys.includes("cell line"));

  await assert.rejects(api(`/experiments/${b.id}/agent_suspects`, "POST"), /suspect of your own first/);
  b = await api(`/experiments/${b.id}/suspects`, "POST", { text: "matrigel lot B4 is softer", check: "re-plate with lot A1" });
  b = await api(`/experiments/${b.id}/suspects`, "POST", { text: L.diffLine(d.rows.find((r) => r.key === "passage")), from_diff: true });
  assert.equal(b.suspects.length, 2);
  await assert.rejects(api(`/experiments/${b.id}/agent_suspects`, "POST"), /No agent is connected/);

  b = await api(`/experiments/${b.id}/cause`, "POST", { suspect_ids: [b.suspects[0].id], how: "re-plated with A1 and they formed" });
  assert.match(b.cause.text, /matrigel lot B4/);
  await assert.rejects(api(`/experiments/${b.id}/suspects`, "POST", { text: "something else" }), /hindsight/);

  const t = await api(`/projects/${p.id}/track_record`);
  assert.equal(t.total, 1);
  assert.equal(t.you, 1);
  assert.equal(t.asked, 0);
  assert.equal(t.nobody, 0);
  assert.equal(await B.chainCheck(), null);

  // ASTRA as the astra CLI 0.2 validates it: astra.yaml, one universe file per run, the run table.
  const ax = await api(`/projects/${p.id}/astra?folder=${f.id}`);
  const y = ax.files["astra.yaml"];
  assert.match(y, /^version: "0\.0\.14"\nname: /);
  assert.match(y, /\ninputs:\n {2}- id: run_record\n {4}type: data\n {4}source: data\/runs\.csv/);
  assert.match(y, /\ndecisions:\n {2}cell_line:/);
  assert.match(y, /rationale: "Named in the confirmed cause of Batch 8\."/);
  assert.match(y, /\nfindings:\n {2}cause_batch_8:\n/);
  assert.match(y, /artifact: run_readout/);
  assert.match(ax.files["universes/batch_8.yaml"], /^id: batch_8\n[\s\S]*passage: p22/);
  assert.match(ax.files["universes/batch_7.yaml"], /operator: not_recorded/);
  assert.equal(ax.files["data/runs.csv"].trim().split("\n").length, 3);
});

test("a suspect named after the agent's list does not count as yours", () => {
  const e = {
    id: 1, title: "x", created_at: "2026-01-01",
    suspects: [
      { id: 1, by: "me", text: "temperature", created_at: "2026-01-02T10:00:00" },
      { id: 2, by: "agent", rank: 2, text: "lot", created_at: "2026-01-02T11:00:00" },
      { id: 3, by: "me", text: "lot", created_at: "2026-01-02T12:00:00", after_agent: true },
    ],
    cause: { text: "the lot", suspect_ids: [2, 3], created_at: "2026-01-03" },
  };
  const c = L.scoreCase(e);
  assert.equal(c.you, false);
  assert.equal(c.you_after, true);
  assert.equal(c.agent, true);
  assert.equal(c.agent_rank, 2);
});
