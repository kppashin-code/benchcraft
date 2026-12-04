import test from "node:test";
import assert from "node:assert/strict";
import { checkPlan, checkSave, describeSave, planInput, replyKind, parsePos } from "../lib/voice.js";

const records = {
  reagent: [{ id: 7, label: "DMEM, lot 4B21" }],
  reagent_use: [{ id: 7, label: "DMEM, lot 4B21" }],
  storage: [{ id: 2, label: "Freezer A (-80)" }],
  box: [{ id: 3, label: "Box 3 in Freezer A", rows: 9, cols: 9, taken: ["A1"] }],
  vial: [{ id: 11, label: "HEK293T P12, Freezer A, Box 3 A1", box_id: 3 }],
  line: [{ id: 5, label: "HEK293T" }],
  line_event: [{ id: 5, label: "HEK293T" }],
  contact: [{ id: 8, label: "lab manager, Sam" }],
};
const ctx = { today: "2026-12-02", entries: [], commands: [], records };

test("new records need their key field and real parents", () => {
  assert.deepEqual(checkSave({ section: "reagent", fields: { name: "PBS", amount_total: "500", unit: "mL", lot: "" } }, ctx),
    { type: "save", section: "reagent", fields: { name: "PBS", amount_total: 500, unit: "mL" } });
  assert.equal(checkSave({ section: "reagent", fields: { lot: "X1" } }, ctx), null);
  assert.equal(checkSave({ section: "box", parent: "99", fields: { label: "Box 4" } }, ctx), null);
  assert.equal(checkSave({ section: "made_up", fields: { name: "x" } }, ctx), null);
  assert.ok(checkSave({ section: "box", parent: "2", fields: { label: "Box 4", rows: 10 } }, ctx));
});

test("vials go only in free positions inside the box", () => {
  const vial = (position) => checkSave({ section: "vial", parent: "3", fields: { position, contents: "HEK293T", line: "5", passage: "12" } }, ctx);
  assert.equal(vial("A1"), null);
  assert.equal(vial("J1"), null);
  assert.equal(vial("A10"), null);
  assert.deepEqual(vial("a2").fields, { position: "A2", contents: "HEK293T", line: "5", passage: "12" });
  assert.equal(checkSave({ section: "vial", parent: "3", fields: { position: "B1", line: "77" } }, ctx).fields.line, undefined);
});

test("edits need a real record and drop fields that don't belong", () => {
  assert.deepEqual(checkSave({ section: "reagent", id: 7, fields: { location: "Shelf 2", colour: "red" } }, ctx),
    { type: "save", section: "reagent", id: "7", fields: { location: "Shelf 2" } });
  assert.equal(checkSave({ section: "reagent", id: 70, fields: { location: "Shelf 2" } }, ctx), null);
  assert.equal(checkSave({ section: "reagent", id: 7, fields: {} }, ctx), null);
  assert.equal(checkSave({ section: "line_event", id: 5, fields: { type: "passaged" } }, ctx), null);
  assert.equal(checkSave({ section: "line_event", parent: "5", fields: { type: "melted" } }, ctx), null);
  assert.deepEqual(checkSave({ section: "line_event", parent: "5", fields: { type: "passaged", passage: "13", date: "Tuesday" } }, ctx).fields, { type: "passaged", passage: "13" });
  assert.deepEqual(checkSave({ section: "vial_thaw", parent: "11", fields: {} }, ctx), { type: "save", section: "vial_thaw", fields: {}, parent: "11" });
});

test("lab records take lists, dates and set choices", () => {
  const c = checkSave({ section: "checklist", fields: { name: "Before the hood", items: ["Spray", "", "UV on"] } }, ctx);
  assert.deepEqual(c.fields.items, ["Spray", "UV on"]);
  assert.equal(checkSave({ section: "booking", fields: { resource: "Hood 2", start: "2026-12-03T09:00", end: "tomorrow" } }, ctx).fields.end, undefined);
  assert.equal(checkSave({ section: "training", fields: { name: "Hood", status: "maybe" } }, ctx).fields.status, undefined);
});

test("plans keep save actions only when they check out", () => {
  const out = checkPlan({ actions: [
    { type: "save", section: "reagent", fields: { name: "Trypsin" } },
    { type: "save", section: "reagent", id: "404", fields: { lot: "1" } },
    { type: "save", section: "contact", id: "8", fields: { email: "sam@lab.org" } },
  ] }, ctx);
  assert.deepEqual(out.map((a) => a.id || a.fields.name), ["Trypsin", "8"]);
});

test("the dialog names the record and shows each field", () => {
  const d = describeSave({ type: "save", section: "vial", parent: "3", fields: { position: "B2", line: "5", passage: "12" } }, ctx);
  assert.equal(d.head, "Freezer · new vial in Box 3 in Freezer A");
  assert.deepEqual(d.rows, [["Position", "B2"], ["Cell line", "HEK293T"], ["Passage", "12"]]);
  assert.equal(describeSave({ type: "save", section: "reagent", id: "7", fields: { location: "Shelf 2" } }, ctx).head, "Bench · DMEM, lot 4B21");
  assert.deepEqual(describeSave({ type: "save", section: "vial", parent: "3", fields: { position: "B3", contents: "HEK293T" } }, ctx).rows[1], ["Contents", "HEK293T"]);
  assert.deepEqual(describeSave({ type: "save", section: "booking", fields: { resource: "Hood 2", start: "2026-12-03T09:00" } }, ctx).rows[1], ["From", "2026-12-03 09:00"]);
  assert.deepEqual(describeSave({ type: "save", section: "reagent", fields: { name: "PBS", amount_total: 500, unit: "mL" } }, ctx).rows, [["Name", "PBS"], ["Total", "500 mL"]]);
});

test("the planner sees the sections and what is already there", () => {
  const p = planInput("freeze two vials", ctx);
  assert.match(p, /vial \(Freezer, vial, inside a box: give "parent"\): position \(like A1\)/);
  assert.match(p, /box 3: Box 3 in Freezer A/);
});

test("spoken replies read as yes, no, a correction or nothing", () => {
  assert.equal(replyKind("Yes."), "yes");
  assert.equal(replyKind("Save it, please"), "yes");
  assert.equal(replyKind("No."), "no");
  assert.equal(replyKind("Cancel that"), "no");
  assert.equal(replyKind("No, the lot is 4B22"), "fix");
  assert.equal(replyKind("Thank you."), "none");
  assert.equal(replyKind(""), "none");
  assert.deepEqual(parsePos("c 12"), { row: 2, col: 11 });
  assert.equal(parsePos("M1"), null);
});
