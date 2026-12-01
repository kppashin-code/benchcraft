import test from "node:test";
import assert from "node:assert/strict";
import { checkPlan, planInput, looksLikeAddress } from "../lib/voice.js";

const ctx = { today: "2026-11-30", entries: [{ id: 4, title: "Gel" }], commands: [{ id: "tool.calc", title: "Calculator" }] };

test("voice plans keep only actions the page can run", () => {
  const out = checkPlan({ actions: [
    { type: "new_entry", title: "p53 blot" },
    { type: "note", entry: "new", text: "start at 9" },
    { type: "note", entry: "99", text: "made-up entry" },
    { type: "todo", title: "Order anti-p53", due: "Friday" },
    { type: "command", id: "tool.nope" },
    { type: "command", id: "tool.calc" },
    { type: "delete_everything" },
    { type: "email", to: "Dana", subject: "Gel", body: "Running late." },
  ] }, ctx);
  assert.deepEqual(out.map(a => a.type), ["new_entry", "note", "todo", "command", "email"]);
  assert.equal(out[2].due, "");
});

test("a note to a new entry needs that entry made first", () => {
  assert.deepEqual(checkPlan({ actions: [{ type: "note", entry: "new", text: "x" }] }, ctx), []);
  assert.equal(checkPlan({ actions: [{ type: "note", entry: 4, text: "x" }] }, ctx).length, 1);
});

test("dictation is a memo and nothing else", () => {
  assert.deepEqual(checkPlan({ actions: [{ type: "todo", title: "a" }, { type: "memo" }] }, ctx), [{ type: "memo" }]);
  assert.deepEqual(checkPlan(null, ctx), []);
});

test("the prompt names what is here and the words said", () => {
  const p = planInput("start an entry", ctx);
  assert.match(p, /4: Gel/);
  assert.match(p, /tool\.calc: Calculator/);
  assert.match(p, /start an entry$/);
});

test("an email needs real addresses before Send", () => {
  assert.equal(looksLikeAddress("Dana"), false);
  assert.equal(looksLikeAddress(""), false);
  assert.equal(looksLikeAddress("a@b.org, c@d.io"), true);
});

import { checkTerms, vocabularyLine, vocabularyInput, signature } from "../lib/voice.js";

test("the AI's picked terms are cleaned and capped", () => {
  const out = checkTerms({ terms: ["p53", " anti-p53 ", "P53", "", "x".repeat(70), 7] });
  assert.deepEqual(out, ["p53", "anti-p53", "7"]);
  assert.deepEqual(checkTerms(null), []);
});

test("the vocabulary line puts the AI's picks first and stays short", () => {
  assert.equal(vocabularyLine(["HEK293T"], ["DMEM", "hek293t"]), "HEK293T, DMEM");
  const long = vocabularyLine([], Array.from({ length: 400 }, (_, i) => `term${i}`));
  assert.ok(long.length <= 800);
});

test("the vocabulary prompt carries the notebook and the signature notices changes", () => {
  assert.match(vocabularyInput("Entries: p53 blot"), /p53 blot/);
  assert.notEqual(signature("a"), signature("b"));
  assert.equal(signature("same"), signature("same"));
});

test("to-do status changes keep only known to-dos and statuses", () => {
  const ctx = { entries: [], commands: [], todos: [{ id: 7, title: "Order tips", status: "general" }] };
  const out = checkPlan({ actions: [
    { type: "todo_status", id: 7, status: "done" },
    { type: "todo_status", id: "7", status: "progress" },
    { type: "todo_status", id: 99, status: "done" },
    { type: "todo_status", id: 7, status: "finished" },
  ] }, ctx);
  assert.deepEqual(out, [{ type: "todo_status", id: "7", status: "done" }, { type: "todo_status", id: "7", status: "progress" }]);
  const p = planInput("mark order tips done", ctx);
  assert.match(p, /7: Order tips \[not started\]/);
  assert.match(p, /todo_status/);
});

test("edits, trash, folders and questions keep only what is really there", () => {
  const ctx = { entries: [{ id: 4, title: "Blot" }], folders: [{ id: 2, name: "Cloning" }], todos: [{ id: 9, title: "Gloves" }], commands: [] };
  const out = checkPlan({ actions: [
    { type: "todo_edit", id: 9, title: "Nitrile gloves", due: "none" },
    { type: "todo_edit", id: 9 },
    { type: "todo_edit", id: 77, title: "ghost" },
    { type: "todo_trash", id: 9 },
    { type: "todo_trash", id: 5 },
    { type: "entry_question", entry: "4", text: "Does p53 rise?" },
    { type: "entry_folder", entry: "4", folder: "2" },
    { type: "entry_folder", entry: "4", folder: "new" },
    { type: "new_folder", name: "Westerns" },
    { type: "entry_folder", entry: "4", folder: "new" },
    { type: "entry_folder", entry: "4", folder: "none" },
    { type: "open_entry", entry: "8" },
    { type: "open_entry", entry: "4" },
  ] }, ctx);
  assert.deepEqual(out, [
    { type: "todo_edit", id: "9", title: "Nitrile gloves", due: "" },
    { type: "todo_trash", id: "9" },
    { type: "entry_question", entry: "4", text: "Does p53 rise?" },
    { type: "entry_folder", entry: "4", folder: "2" },
    { type: "new_folder", name: "Westerns" },
    { type: "entry_folder", entry: "4", folder: "new" },
    { type: "entry_folder", entry: "4", folder: "none" },
    { type: "open_entry", entry: "4" },
  ]);
  assert.match(planInput("x", { ...ctx, today: "2026-11-30" }), /FOLDERS:\n2: Cloning/);
});
