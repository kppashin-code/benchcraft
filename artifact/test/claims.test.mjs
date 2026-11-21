import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  buildInterview, groupClaims, numberCitations, toMarkdown, marginNotes, totalsLine, followUp, evidenceOf, cleanLabel, fmtDate,
} from "../lib/interview.js";
import { checkClaimChallenge, claimChallengeInput } from "../lib/prompts.js";

const claim = (id, f = {}) => ({ id, text: `Claim ${id}.`, status: "standing", rests_on: [], basis: "own", my_account: "", question_id: null, challenges: [], events: [], experiment_id: 7, entry_title: "Run 1", ...f });
const note = (id, label = `note ${id}`) => ({ k: "note", id: String(id), label });
const qs = [{ id: 11, text: "Does drying cause the drop?", why: "It decides the plate layout." }, { id: 12, text: "Is it the lot?" }];

test("claims sit under the question they answer; the rest are other, and withdrawn ones are kept apart", () => {
  const cs = [
    claim(1, { question_id: 12 }), claim(2, { question_id: "11" }), claim(3), claim(4, { question_id: 99 }),
    claim(5, { question_id: 11, status: "withdrawn" }),
  ];
  const g = groupClaims(cs, qs);
  assert.deepEqual(g.sections.map((s) => [s.question.id, s.claims.map((c) => c.id)]), [[11, [2]], [12, [1]]]);
  assert.deepEqual(g.other.map((c) => c.id), [3, 4], "no question, or one that no longer exists, goes under other");
  assert.deepEqual(g.gone.map((c) => c.id), [5]);
});

test("citations are numbered in reading order, once per source across the whole page", () => {
  const cs = [
    claim(1, { rests_on: [note(30), note(31)] }),
    claim(2, { question_id: 12, rests_on: [note(31), { k: "dataset", id: "40", label: "plate3.csv" }, note(31)] }),
    claim(3, { question_id: 11, rests_on: [{ k: "reading", id: "50", label: "reading 2026-10-01" }, note(30)] }),
    claim(4, { status: "withdrawn", rests_on: [note(99)] }),
  ];
  const m = buildInterview({ claims: cs, questions: qs, labels: { "note:31": "outer wells lost volume overnight" } });
  // Question 11 comes first on the page, then 12, then the claims with no question.
  assert.deepEqual(m.refs.map((r) => r.key), ["reading:50", "note:30", "note:31", "dataset:40"]);
  assert.deepEqual(m.citesOf[3], [1, 2]);
  assert.deepEqual(m.citesOf[2], [3, 4], "a source cited twice in one claim is cited once");
  assert.deepEqual(m.citesOf[1], [2, 3], "a source already cited keeps its first number");
  assert.equal(m.citesOf[4], undefined, "withdrawn claims are not cited");
  assert.equal(m.refs.find((r) => r.key === "note:31").label, "outer wells lost volume overnight", "the entry as it is now wins over the stored label");
  assert.equal(m.refs[0].label, "2026-10-01", "the kind is not repeated in the label");
  assert.equal(m.refs[0].kind, "reading");
  assert.equal(m.refs[3].kind, "data");
  assert.equal(m.refs[0].entry_title, "Run 1");
  assert.equal(m.refs[0].experiment_id, 7);
});

test("a paper keeps its stored title when the entry only knows its key", () => {
  const { refs } = numberCitations([claim(1, { rests_on: [{ k: "paper", id: "ABC123", label: "Scannell 2012, Eroom's law" }] })], { "paper:ABC123": "ABC123" });
  assert.equal(refs[0].label, "Scannell 2012, Eroom's law");
  assert.equal(cleanLabel("dataset", "data: plate 3"), "plate 3");
});

test("margin notes appear only where something is missing or borrowed", () => {
  assert.deepEqual(marginNotes(claim(1)), ["no citation yet", "not yet in your own words"]);
  const full = claim(2, { rests_on: [note(1)], my_account: "the outer wells lost volume and the inner ones did not, on the same plate" });
  assert.deepEqual(marginNotes(full), []);
  assert.deepEqual(marginNotes({ ...full, basis: "relied", relied_on: "Sam's westerns" }), ["relying on Sam's westerns"]);
  assert.deepEqual(marginNotes({ ...full, basis: "agent" }), ["first suggested by AI"]);
  const asked = { ...full, events: [{ type: "asserted" }, { type: "asked", by_name: "Sam", created_at: "2026-11-03T09:00:00" }] };
  assert.deepEqual(marginNotes(asked), ["asked Sam for a view on 3 November 2026"]);
  asked.events.push({ type: "challenged", by_type: "colleague", by_name: "Sam" });
  assert.deepEqual(marginNotes(asked), [], "the note goes once their follow-up is recorded");
  assert.deepEqual(marginNotes({ ...claim(3), status: "withdrawn" }), []);
});

test("one line of totals, counting follow-ups still waiting on live claims", () => {
  const cs = [
    claim(1, { challenges: [{ id: 1, answer: null }, { id: 2, answer: { outcome: "stands" } }] }),
    claim(2, { challenges: [{ id: 3, answer: null }] }),
    claim(3, { status: "withdrawn", challenges: [{ id: 4, answer: null }] }),
  ];
  assert.equal(totalsLine(buildInterview({ claims: cs }).totals), "2 claims, 2 follow-ups waiting");
  assert.equal(totalsLine(buildInterview({ claims: [claim(1)] }).totals), "1 claim");
  assert.equal(totalsLine(buildInterview({ claims: [] }).totals), "");
});

test("an agent follow-up reads as its questions, with its notes and the answer", () => {
  const f = followUp({ id: 9, by_type: "agent", text: "What decision does this inform?\nWas the lot varied?", weakest_link: "the step from one plate to all plates", would_withdraw_if: "", on_earlier: ["settled"], created_at: "2026-11-12T10:00:00", answer: { outcome: "revised", text: "one plate only", new_text: "On this plate, X." } });
  assert.deepEqual(f.questions, ["What decision does this inform?", "Was the lot varied?"]);
  assert.equal(f.who, "the agent");
  assert.deepEqual(f.notes.map((n) => n.label), ["On the link from evidence to claim"]);
  assert.equal(f.answer.label, "Revised");
  assert.equal(followUp({ by_type: "reviewer", by_name: "Dr Lee", text: "Why this assay?" }).who, "Dr Lee, a reviewer");
  assert.equal(followUp({ by_type: "me", text: "x" }).who, "me, arguing the other side");
});

test("the markdown export reads like the page, with numbered references at the end", () => {
  const cs = [
    claim(1, { question_id: 11, rests_on: [note(30, "outer wells lost volume overnight"), { k: "dataset", id: "40", label: "plate3.csv" }],
      my_account: "The outer wells lost volume and the inner ones did not.\n\nSame plate, same day.",
      challenges: [
        { id: 5, by_type: "colleague", by_name: "Sam", text: "Could it be seeding at the edge?", created_at: "2026-11-02T10:00:00", answer: { outcome: "stands", text: "Seeding was checked." } },
        { id: 6, by_type: "agent", text: "What decision does this inform?", weakest_link: "", created_at: "2026-11-04T10:00:00", answer: null },
      ] }),
    claim(2, { rests_on: [note(30, "outer wells lost volume overnight")], basis: "relied", relied_on: "Sam" }),
    claim(3, { status: "withdrawn", withdrawn_reason: "the sealed plate dropped too" }),
  ];
  const m = buildInterview({ claims: cs, questions: qs });
  const md = toMarkdown(m, { purpose: "Find out why edge wells read low.", date: "20 November 2026", project: "Bench" });
  assert.match(md, /^# Where I stand\n\n\*Find out why edge wells read low\.\*\n\nBench, 20 November 2026\n/);
  assert.match(md, /## Q\. Does drying cause the drop\?\n\n\*Why it matters to me: It decides the plate layout\.\*/);
  assert.match(md, /\*\*Claim 1\.\*\* \[1, 2\]\n\nThe outer wells lost volume and the inner ones did not\.\n\nSame plate, same day\./);
  assert.match(md, /> \*\*Follow-up from Sam, a colleague, 2 November 2026\*\*\n>\n> Could it be seeding at the edge\?\n>\n> \*\*My answer:\*\* It stands\. Seeding was checked\./);
  assert.match(md, /> \*\*Follow-up from the agent, 4 November 2026\*\*[\s\S]*> \*Not yet answered\.\*/);
  assert.match(md, /## Q\. Is it the lot\?\n\n\*No answer yet\.\*/);
  assert.match(md, /## Other things I would stand behind\n\n\*\*Claim 2\.\*\* \[1\]/);
  assert.match(md, /_Not yet in your own words; relying on Sam\._/);
  assert.match(md, /## What I no longer claim\n\n- ~~Claim 3\.~~ Withdrawn: the sealed plate dropped too/);
  assert.match(md, /## From the record\n\n1\. Note: outer wells lost volume overnight\. From \*Run 1\*\.\n2\. Data: plate3\.csv\. From \*Run 1\*\.\n$/);
  assert.doesNotMatch(md, /—/, "no em dashes");
  assert.equal(md.match(/^1\. /gm).length, 1, "each source listed once");
});

test("with no questions, the claims are simply what I would stand behind", () => {
  const md = toMarkdown(buildInterview({ claims: [claim(1)] }), {});
  assert.match(md, /## What I would stand behind/);
  assert.doesNotMatch(md, /From the record/);
});

test("evidence labels name the thing, not its kind, and dates read as written", () => {
  const ev = evidenceOf({ notes: [{ id: 1, body: "outer wells dry" }], datasets: [{ id: 2, filename: "p.csv" }], commitments: [{ id: 3, locked_at: "2026-10-01T23:30:00Z", interpretation: "evaporation" }], papers: [{ zotero_key: "K1" }] }, { K1: { title: "Eroom's law" } });
  assert.deepEqual(ev.map((x) => `${x.k}:${x.id}:${x.label}`), ["note:1:outer wells dry", "dataset:2:p.csv", "reading:3:1 October 2026: evaporation", "paper:K1:Eroom's law"]);
  assert.equal(fmtDate("2026-10-01T23:30:00Z"), "1 October 2026");
});

test("the agent's follow-up asks about the decision and the conditions, and only asks", () => {
  const input = claimChallengeInput(
    { text: "Edge evaporation explains the low outer wells.", rests_on: [{ k: "note", id: "1", label: "dry" }], basis: "own", my_account: "" },
    { title: "Run 1", question: "Why low?", context: { "cell line": "HEK293", passage: "P12" }, reagents: [{ name: "FBS", lot: "" }, { name: "FBS", lot: "" }], cell_events: [] },
    { "note:1": "outer wells dry" }, [], "Does drying cause the drop?");
  assert.match(input, /What decision does this claim inform/);
  assert.match(input, /evidence judged against that decision/);
  assert.match(input, /conditions could the result depend on that were never varied: cell line, passage number, reagent lot, operator, plate layout/);
  assert.match(input, /Predictive validity/);
  assert.match(input, /What would have to be true for the claim to be false/);
  assert.match(input, /decided before the data came in what would count/);
  assert.match(input, /Questions only\. Never hint at the answer/);
  assert.match(input, /No praise or flattery[^.]*no urgency, no appeals to consensus, to authority/);
  assert.match(input, /cell line: HEK293\n  passage: P12\n  reagent: FBS, lot not recorded\n\n/, "conditions from the entry, listed once");
  assert.match(input, /outer wells dry/);
  assert.doesNotMatch(input, /—/);
  assert.match(claimChallengeInput({ text: "x", rests_on: [] }, null, {}, [], ""), /not tied to one entry/);
});

test("the claim check keeps the stored fields and tidies them", () => {
  assert.equal(checkClaimChallenge(null), "questions missing");
  assert.equal(checkClaimChallenge({ questions: [], weakest_link: "x" }), "questions missing");
  assert.equal(checkClaimChallenge({ questions: ["  ", ""], weakest_link: "x" }), "questions missing");
  assert.equal(checkClaimChallenge({ questions: ["Why?"] }), "questions missing");
  const d = { questions: ["What decision\ndoes it inform?", "Was the lot varied — or fixed?", "a?", "b?", "c?"], weakest_link: "From one plate to all plates?" };
  assert.equal(checkClaimChallenge(d), "");
  assert.deepEqual(d.questions, ["What decision does it inform?", "Was the lot varied, or fixed?", "a?", "b?"]);
  assert.equal(d.would_withdraw_if, "");
  assert.deepEqual(d.on_earlier, []);
  const r = { questions: ["Was 1–2 µM tested?"], weakest_link: "x", would_withdraw_if: "If X, would it stand?", on_earlier: ["settled", ""] };
  assert.equal(checkClaimChallenge(r), "");
  assert.equal(r.questions[0], "Was 1–2 µM tested?", "a range keeps its en dash");
  assert.deepEqual(r.on_earlier, ["settled"]);
});

test("the entry card escapes what people wrote and keeps the ids ui.js uses", async () => {
  if (!globalThis.crypto) globalThis.crypto = webcrypto;
  const mem = {};
  globalThis.localStorage ??= { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  globalThis.window ??= { claude: undefined };
  const { renderClaimsCard } = await import("../claims.js");
  const exp = { id: 7, title: "Run <1>", notes: [{ id: 30, body: "<b>dry</b>" }], datasets: [], commitments: [], papers: [],
    claims: [claim(1, { text: "<img src=x onerror=alert(1)>", rests_on: [note(30)], my_account: "a & b", challenges: [{ id: 5, by_type: "colleague", by_name: "<Sam>", text: "\"why\"", created_at: "2026-11-02", answer: null }] }),
      claim(2, { status: "withdrawn", text: "<i>old</i>", withdrawn_reason: "<x>" })] };
  const html = renderClaimsCard(exp, { ai: true, questions: [{ id: 11, text: "<q>" }], contacts: [] });
  assert.match(html, /id="claims-card"/);
  assert.match(html, /id="cl-add-err"/);
  assert.match(html, /Claims from this entry/);
  assert.doesNotMatch(html, /<img|<b>dry|<Sam>|<i>old|<x>|<q>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<sup class="iv-cite"><a href="#iv-c-ref-1" data-ref="1"/);
  assert.match(html, /&lt;b&gt;dry&lt;\/b&gt;/);
  assert.match(html, /Not yet answered/);
  assert.match(html, /Have the agent ask a follow-up/);
  assert.doesNotMatch(html, /you can answer for this|—/);
});
