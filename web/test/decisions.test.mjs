import test from "node:test";
import assert from "node:assert/strict";

const { drivenBy, treeOrder, claimTag, badgeOf, outcomeOf, openQuestions } = await import("../map.js");
const { decisionMap } = await import("../lib/cycle.js");

const run = (id, parent, day, verdict) => ({
  id, title: `Run ${id}`, parent_experiment_id: parent, folder_id: null, created_at: `2026-11-${String(day).padStart(2, "0")}T09:00:00`,
  notes: [], datasets: [], figures: [], advice: [], papers: [],
  commitments: verdict === undefined ? [] : [{ id: id * 10, locked_at: `2026-11-${String(day).padStart(2, "0")}T12:00:00`, resolution: verdict ? { verdict } : null }],
});

test("who drove a run defaults to yours until runs carry driven_by", () => {
  assert.equal(drivenBy({ id: 1 }), "yours");
  assert.equal(drivenBy(undefined), "yours");
  assert.equal(drivenBy({ driven_by: "assisted" }), "assisted");
  assert.equal(drivenBy({ driven_by: "something else" }), "yours");
});

test("tree order is each root, then its children depth first, oldest first", () => {
  const map = decisionMap({ experiments: [run(1, null, 1, "held"), run(2, 1, 2, "held"), run(3, 2, 3), run(4, 1, 4, "overturned"), run(5, 2, 5), run(6, null, 6)] });
  assert.deepEqual(treeOrder(map.runs).map((x) => [x.run.id, x.depth]), [[1, 0], [2, 1], [3, 2], [5, 2], [4, 1], [6, 0]]);
  assert.deepEqual(treeOrder([]), []);
});

test("a loop of parent links still lists every run once", () => {
  const runs = [{ id: 1, parent: 2, children: [2] }, { id: 2, parent: 1, children: [1] }];
  assert.deepEqual(treeOrder(runs).map((x) => x.run.id).sort(), [1, 2]);
});

test("outcome line", () => {
  assert.equal(outcomeOf({ verdict: "partly" }), "Partly held");
  assert.equal(outcomeOf({ verdict: null, read: true }), "No outcome yet");
  assert.equal(outcomeOf({ verdict: null, read: false }), "Running");
});

test("claim tags name whose result it is, and stay short", () => {
  assert.equal(claimTag({ basis: "own" }), "Own result");
  assert.equal(claimTag({ basis: "relied", relied_on: "  Literature " }), "Literature");
  assert.equal(claimTag({ basis: "relied", relied_on: "" }), "Relied on");
  assert.equal(claimTag({ basis: "relied", relied_on: "Tomas K., from his 2024 thesis" }), "Tomas K., from his 2024 thesis");
  assert.equal(claimTag({ basis: "agent" }), "AI");
});

test("badges: answerable, the first thing missing, or withdrawn", () => {
  assert.deepEqual(badgeOf({ answerable: true }), { cls: "ok", text: "Answerable" });
  assert.deepEqual(badgeOf({ answerable: false, missing: ["nothing linked that it rests on"] }), { cls: "thin", text: "No evidence linked" });
  assert.deepEqual(badgeOf({ status: "withdrawn", answerable: true }), { cls: "gone", text: "Withdrawn" });
});

test("open questions are the ones still in play, so the count matches the list", () => {
  const qs = [{ id: 1, status: "open" }, { id: 2, status: "pursuing" }, { id: 3, status: "parked" }, { id: 4 }];
  assert.deepEqual(openQuestions(qs).map((q) => q.id), [1, 2, 4]);
});
