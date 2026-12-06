import test from "node:test";
import assert from "node:assert/strict";

const { decisionMap, layoutTree } = await import("../lib/cycle.js");

// Runs as /projects/{pid}/experiments returns them: only the fields the map reads.
const run = (id, parent, folder, day, verdict, extra = {}) => ({
  id, title: `Run ${id}`, parent_experiment_id: parent, folder_id: folder, created_at: `2026-11-${String(day).padStart(2, "0")}T09:00:00`,
  notes: [], datasets: [], figures: [], advice: [], papers: [],
  commitments: verdict === undefined ? [] : [{ id: id * 10, locked_at: `2026-11-${String(day).padStart(2, "0")}T12:00:00`, resolution: verdict ? { verdict } : null }],
  ...extra,
});

const experiments = [
  run(1, null, 1, 1, "held"),
  run(2, 1, 1, 2, "overturned"),
  run(3, 1, 2, 3, "partly", { datasets: [{ id: 7 }] }),
  run(4, 3, 2, 4, null),
  run(5, 3, 1, 5, "unresolved"),
  run(6, null, null, 6),
];
const folders = [{ id: 1, name: "Casting" }, { id: 2, name: "Readouts" }];
const claims = [
  { id: 1, text: "on run 2", experiment_id: 2, basis: "own", rests_on: [], status: "standing", question_id: 1 },
  { id: 2, text: "spans entries", experiment_id: null, basis: "relied", relied_on: "Chen", rests_on: [{ k: "dataset", id: "7" }, { k: "reading", id: "40" }], status: "standing" },
  { id: 3, text: "gone", experiment_id: 1, basis: "own", rests_on: [], status: "withdrawn" },
];
const questions = [
  { id: 1, text: "answered by a claim", status: "pursuing" },
  { id: 2, text: "no claim yet", status: "open" },
  { id: 3, text: "done with", status: "dropped" },
];
const map = decisionMap({ experiments, folders, claims, questions });
const byId = Object.fromEntries(map.runs.map((r) => [r.id, r]));

test("runs keep parent links, outcome and children", () => {
  assert.deepEqual(map.runs.map((r) => r.id), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(byId[1].children, [2, 3]);
  assert.equal(byId[3].parent, 1);
  assert.equal(byId[1].verdict, "held");
  assert.equal(byId[5].verdict, null, "unresolved counts as no outcome");
  assert.equal(byId[6].read, false);
  assert.equal(byId[1].folder, "Casting");
});

test("ended is an outcome with no child runs", () => {
  assert.equal(byId[2].ended, true);
  assert.equal(byId[1].ended, false, "led somewhere");
  assert.equal(byId[4].ended, false, "no outcome yet");
});

test("claims sit on their run, or on the runs of what they rest on; withdrawn claims are left out", () => {
  assert.deepEqual(map.claims.map((c) => [c.n, c.runs]), [[1, [2]], [2, [3, 4]]]);
  assert.deepEqual(byId[2].claims, [1]);
  assert.deepEqual(byId[4].claims, [2]);
  assert.equal(map.claims[1].relied_on, "Chen");
});

test("open questions hang off the runs of the claims that answer them, else the root", () => {
  assert.deepEqual(map.questions.map((q) => [q.n, q.runs, q.root]), [[1, [2], false], [2, [], true]]);
  assert.deepEqual(byId[2].questions, [1]);
});

test("folders split into connected pieces, joined where a run in one led to a run in another", () => {
  assert.deepEqual(map.pieces.map((p) => [p.id, p.name, p.parent, p.runs]), [
    [1, "Casting", null, [1, 2]], [3, "Readouts", 1, [3, 4]], [5, "Casting", 3, [5]], [6, "No folder", null, [6]],
  ]);
  assert.equal(map.piece_of[4], 3);
});

test("here is the given run, else the one with the newest activity", () => {
  assert.equal(map.here, 6);
  assert.equal(decisionMap({ experiments, folders }, 3).here, 3);
  assert.equal(decisionMap({}).here, null);
});

test("layoutTree centres parents over their children and keeps leaves in order", () => {
  const { pos, width, depth } = layoutTree(map.runs);
  assert.deepEqual(pos[2], { x: 0, y: 1 });
  assert.deepEqual(pos[4], { x: 1, y: 2 });
  assert.deepEqual(pos[5], { x: 2, y: 2 });
  assert.equal(pos[3].x, 1.5);
  assert.equal(pos[1].x, 0.75);
  assert.deepEqual(pos[6], { x: 3, y: 0 });
  assert.equal(width, 4);
  assert.equal(depth, 3);
  assert.deepEqual(layoutTree([]), { pos: {}, width: 0, depth: 0 });
});

test("folder pieces do not depend on creation order: a child created before its parent", () => {
  // Run 21 is dated before its parent 20, as an imported notebook can have it; 22 is in another folder.
  const exps = [run(20, null, 1, 10, "held"), run(21, 20, 1, 5, null), run(23, 21, 1, 3, null), run(22, 21, 2, 12, null)];
  const m = decisionMap({ experiments: exps, folders });
  assert.equal(m.piece_of[21], 20);
  assert.equal(m.piece_of[23], 20, "grandchild dated before both");
  assert.equal(m.piece_of[22], 22);
  assert.deepEqual(m.pieces.map((p) => [p.id, p.parent, [...p.runs].sort((a, b) => a - b)]), [[20, null, [20, 21, 23]], [22, 20, [22]]]);
});

test("a claim's basis is one of the known values, whatever an import carries", () => {
  const m = decisionMap({ experiments, claims: [{ id: 9, text: "x", experiment_id: 1, basis: '"><script>', rests_on: [], status: "standing" }] });
  assert.equal(m.claims[0].basis, "own");
});
