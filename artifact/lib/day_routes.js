// The week, day by day. Compiled from the record without a model; the researcher writes their own plan
// for next week; and an agent, if asked, sets a few suggestions beside that plan, each showing what in
// the record it rests on. Accepting or declining is the researcher's call, and a decline keeps its reason.

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const KIND_LABEL = {
  started: "started", note: "note", reading: "reading", outcome: "turned out", result: "result", suspect: "suspect",
  cause: "cause", advice: "advice", weighed: "weighed", used: "used", cells: "cells", done: "done", protocol: "protocol",
};

// ---------- local dates: a day is the researcher's day, not UTC's ----------

const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseDay(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return ymd(d) === s ? d : null;
}
export const today = () => ymd(new Date());
export const shiftDay = (s, n) => { const d = parseDay(s) || new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)); };
// The local calendar day of a stored timestamp. A bare date is already a local day.
export function localDay(t) {
  if (!t) return "";
  const s = String(t);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return parseDay(s) ? s : "";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : ymd(d);
}
const msOf = (t) => { const s = String(t || ""); const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? parseDay(s) : new Date(s); return d && !Number.isNaN(d.getTime()) ? d.getTime() : 0; };
export const dayMonth = (s) => { const d = parseDay(s); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : s; };
const endOf = (s) => (parseDay(s) ? s : today());

// ---------- small text helpers ----------

const str = (v) => String(v ?? "").trim();
const clip = (s, n = 300) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
const wordCount = (s) => str(s).split(/\s+/).filter(Boolean).length;
const amt = (x) => +Number(x).toFixed(3);
const withNote = (head, note) => (str(note) ? `${head}: ${str(note)}` : head);
const joinS = (a, b) => (!b ? a : !a ? b : /[.!?…:]$/.test(a) ? `${a} ${b}` : `${a}. ${b}`);
// Model text is shown as written, except that em dashes become commas, as everywhere else in the notebook.
const fromModel = (s) => str(s).replace(/\s*—\s*/g, ", ");

const RESULT = { worked: "Run worked", partly: "Run partly worked", failed: "Run failed" };
const VERDICT = { held: "Reading held", partly: "Reading partly held", overturned: "Reading overturned", unresolved: "Reading still unresolved" };
const STANCE = { moves: "Moved by", not: "Not moved by", unsure: "Unsure about" };
const SOURCE = { supervisor: "your supervisor", peer: "a peer", paper: "a paper", protocol: "a protocol", model: "a model", other: "someone" };

// ---------- the week, compiled from the record ----------

export function compileWeek(h, pid, endArg) {
  pid = Number(pid);
  const to = endOf(endArg), from = shiftDay(to, -6);
  const inWeek = (d) => d && d >= from && d <= to;
  const exps = h.all("experiment").filter((e) => Number(e.project_id) === pid);
  const byId = new Map(exps.map((e) => [Number(e.id), e]));
  const mine = (eid) => eid != null && byId.has(Number(eid));
  const titleOf = (eid) => (byId.get(Number(eid)) || {}).title || "";
  const items = [];
  const push = (t, kind, eid, title, text, day, n) => {
    const d = day || localDay(t);
    if (!inWeek(d)) return false;
    items.push({ day: d, kind, experiment_id: mine(eid) ? Number(eid) : null, title: mine(eid) ? titleOf(eid) : title || "", text: clip(text, n), at: t || d });
    return true;
  };
  const facts = { results: { worked: 0, partly: 0, failed: 0 }, causes: [], suspects: 0, readings: 0, verdicts: 0, weighed: 0, unweighed: 0, uses: {}, cells: [], done: 0, protocols: [] };

  for (const e of exps) {
    push(e.created_at, "started", e.id, "", str(e.question) ? `Motivation: ${str(e.question)}` : "New entry");
    const o = e.outcome;
    if (o && RESULT[o.status] && push(o.at, "result", e.id, "", withNote(RESULT[o.status], o.note))) facts.results[o.status] += 1;
  }
  for (const n of h.all("note")) {
    if (!mine(n.experiment_id) || n.removed_at || n.source === "protocol" || !str(n.body)) continue;
    push(n.created_at, "note", n.experiment_id, "", n.body);
  }
  const commits = h.all("commitment").filter((c) => mine(c.experiment_id));
  for (const c of commits) {
    const text = joinS(joinS(str(c.observed) ? `Saw: ${str(c.observed)}` : "", str(c.interpretation) ? `Read it as: ${str(c.interpretation)}` : ""), str(c.surprise) ? `Surprised by: ${str(c.surprise)}` : "");
    if (push(c.locked_at, "reading", c.experiment_id, "", text, "", 420)) facts.readings += 1;
  }
  const commitById = new Map(commits.map((c) => [Number(c.id), c]));
  for (const r of h.all("resolution")) {
    const c = commitById.get(Number(r.commitment_id));
    if (c && push(r.created_at, "outcome", c.experiment_id, "", withNote(VERDICT[r.verdict] || `Reading ${r.verdict}`, r.notes))) facts.verdicts += 1;
  }
  for (const s of h.all("suspect")) {
    if (mine(s.experiment_id) && push(s.created_at, "suspect", s.experiment_id, "", `${s.by === "agent" ? "Suspected, first raised by the agent" : "Suspected"}: ${str(s.text)}`)) facts.suspects += 1;
  }
  for (const c of h.all("cause")) {
    if (mine(c.experiment_id) && push(c.created_at, "cause", c.experiment_id, "", `Cause found: ${str(c.text)}`)) facts.causes.push(str(c.text));
  }
  for (const a of h.all("advice")) {
    if (!mine(a.experiment_id)) continue;
    const who = str(a.source_name) || SOURCE[a.source_type] || "someone";
    if (push(a.created_at, "advice", a.experiment_id, "", `From ${who}: ${str(a.said)}${str(a.their_reason) ? `, because ${str(a.their_reason)}` : ""}`) && !a.stance) facts.unweighed += 1;
    if (a.stance && a.weighed_at && push(a.weighed_at, "weighed", a.experiment_id, "", `${STANCE[a.stance] || a.stance} “${clip(a.said, 90)}”${str(a.my_reason) ? `. Reason: ${str(a.my_reason)}` : ""}`)) facts.weighed += 1;
  }
  const reagents = new Map(h.all("reagent").filter((r) => Number(r.project_id) === pid).map((r) => [Number(r.id), r]));
  for (const u of h.all("reagent_use")) {
    const r = reagents.get(Number(u.reagent_id));
    if (!r) continue;
    const amount = Number(u.amount) || 0;
    const text = `${r.name}${amount ? `, ${amt(amount)} ${str(r.unit)}`.trimEnd() : ""}${str(u.note) && !u.from_note ? ` (${str(u.note)})` : ""}`;
    if (!push(u.created_at, "used", u.experiment_id, r.name, text)) continue;
    const f = (facts.uses[r.name] ||= { name: r.name, unit: str(r.unit), amount: 0, n: 0 });
    f.amount += amount; f.n += 1;
  }
  const cellLines = new Map(h.all("cell_line").filter((l) => Number(l.project_id) === pid).map((l) => [Number(l.id), l]));
  for (const ev of h.all("line_event")) {
    const l = cellLines.get(Number(ev.cell_line_id));
    if (!l) continue;
    const day = localDay(ev.date) || localDay(ev.created_at);
    const at = ev.created_at && localDay(ev.created_at) === day ? ev.created_at : day;
    const p = str(ev.passage);
    const text = `${l.name} ${ev.type}${p ? `, ${/^p/i.test(p) ? p : `P${p}`}` : ""}${str(ev.note) ? ` (${str(ev.note)})` : ""}`;
    if (push(at, "cells", ev.experiment_id, l.name, text, day)) facts.cells.push(`${l.name} ${ev.type}`);
  }
  for (const t of h.all("todo")) {
    if (t.trashed_at || t.status !== "done" || (t.experiment_id && !mine(t.experiment_id))) continue;
    if (push(t.updated_at, "done", t.experiment_id, t.title, str(t.title) || "A to-do")) facts.done += 1;
  }
  for (const p of h.all("protocol")) {
    if (p.project_id != null && Number(p.project_id) !== pid) continue;
    for (const v of p.versions || []) {
      if (push(v.at, "protocol", null, p.name, `${p.name}, version ${v.version}${str(v.note) ? `: ${str(v.note)}` : ""}`)) facts.protocols.push(`${p.name} v${v.version}`);
    }
  }

  const dates = Array.from({ length: 7 }, (_, i) => shiftDay(from, i));
  const days = dates.map((date) => ({
    date, weekday: DAYS[parseDay(date).getDay()],
    items: items.filter((i) => i.day === date).sort((a, b) => msOf(a.at) - msOf(b.at))
      .map(({ kind, experiment_id, title, text, at }) => ({ kind, experiment_id, title, text, at })),
  }));
  const touched = [...new Set(items.filter((i) => i.experiment_id).map((i) => i.experiment_id))];
  const next = [];
  for (const eid of touched) {
    const last = commits.filter((c) => Number(c.experiment_id) === eid).sort((a, b) => msOf(a.locked_at) - msOf(b.locked_at)).pop();
    if (last && str(last.proposed_next)) next.push({ experiment_id: eid, title: titleOf(eid), step: str(last.proposed_next) });
  }
  return { from, to, summary: summarise(items, facts, days), days, next };
}

// Three to six short lines, counted from the record. No model, no adjectives.
export function summarise(items, f, days) {
  if (!items.length) return ["Nothing in the record for these seven days."];
  const out = [];
  const entryItems = items.filter((i) => i.experiment_id);
  const entries = new Set(entryItems.map((i) => i.experiment_id)).size;
  const started = items.filter((i) => i.kind === "started").length;
  if (entries) {
    const fresh = !started ? "" : started === entries ? (entries === 1 ? ", newly started" : ", all newly started") : `, ${started} newly started`;
    out.push(`${plural(entries, "entry", "entries")} worked on across ${plural(new Set(entryItems.map((i) => i.day)).size, "day")}${fresh}`);
  } else {
    out.push(`No entries worked on; ${plural(items.length, "thing")} recorded across ${plural(new Set(items.map((i) => i.day)).size, "day")}`);
  }
  const r = f.results;
  const runs = [r.worked && `${plural(r.worked, "run")} worked`, r.partly && `${plural(r.partly, "run")} partly worked`, r.failed && `${plural(r.failed, "run")} failed`].filter(Boolean);
  if (f.causes.length) runs.push(`${plural(f.causes.length, "cause")} found (${f.causes.slice(0, 2).map((c) => clip(c, 40)).join("; ")})`);
  else if (f.suspects) runs.push(`${plural(f.suspects, "suspected cause")}, none confirmed yet`);
  if (runs.length) out.push(runs.join(", "));
  const thinking = [
    f.readings && `${plural(f.readings, "reading")} written`,
    f.verdicts && `${plural(f.verdicts, "reading")} checked against how it turned out`,
    f.weighed && `${plural(f.weighed, "piece of advice", "pieces of advice")} weighed`,
    f.unweighed && `${plural(f.unweighed, "piece of advice", "pieces of advice")} still to weigh`,
  ].filter(Boolean);
  if (thinking.length) out.push(thinking.join("; "));
  const uses = Object.values(f.uses).sort((a, b) => b.n - a.n || b.amount - a.amount || a.name.localeCompare(b.name));
  if (uses.length) {
    const u = uses[0];
    out.push(`Most used: ${u.name}, ${u.amount ? `${amt(u.amount)} ${u.unit}`.trim() : plural(u.n, "time")}`);
  }
  if (f.cells.length) {
    const uniq = [...new Set(f.cells)];
    out.push(`Cells: ${uniq.slice(0, 3).join(", ")}${uniq.length > 3 ? ` and ${uniq.length - 3} more` : ""}`);
  }
  if (f.done) out.push(`${plural(f.done, "to-do")} done`);
  if (f.protocols.length) out.push(`${plural(f.protocols.length, "protocol version")} saved (${f.protocols.slice(0, 2).join(", ")})`);
  // Only to reach three lines on a thin week.
  const active = days.filter((d) => d.items.length);
  const [top, second] = [...active].sort((a, b) => b.items.length - a.items.length);
  if (out.length < 3 && second && top.items.length > second.items.length) out.push(`Busiest day: ${top.weekday}, ${plural(top.items.length, "thing")} recorded`);
  if (out.length < 3 && active.length < 7) out.push(`${plural(7 - active.length, "day")} with nothing recorded`);
  return out.slice(0, 6);
}

// ---------- the agent, a colleague reading the week ----------

export const WEEK_SYSTEM = "You are a colleague reading a researcher's lab week, compiled from their own notebook. You are not their manager, supervisor or coach, and you do not decide what they do next. They have already written their own plan for next week, before asking you. You are shown it so that your ideas can sit beside theirs, not replace them.\n\nYou may offer a few things they might weigh: a next step, a literature search, or a question. Each one must rest on something specific in this week's record.\n\nRules, in order of importance:\n\n1. Every item cites one numbered item from THE WEEK'S RECORD by its number, and quotes it verbatim or very nearly. If nothing in the record supports an idea, leave the idea out. The researcher's plan is not a record item: you may refer to it, but never rest a suggestion on the plan alone.\n\n2. Never invent evidence. Do not state a result, number, reagent, cell line, citation or published finding that is not in the record or general textbook knowledge you can state as such. Where the record is silent, say it is silent.\n\n3. Do not repeat the researcher's plan back to them as your idea. If their plan already covers a step, leave the step out. For every next step, say where it differs from their plan and why the difference might be worth weighing. If their plan already covers what the record supports, return fewer items, or none.\n\n4. Prefer cheap, discriminating next steps: the smallest piece of work whose result would tell two explanations apart, or would show whether something that went wrong this week will go wrong again. Say what each possible result would mean.\n\n5. For reading, give a precise literature search query of four to ten words, of the kind typed into Europe PMC or PubMed. Never give a paper title, author, journal or year: you might be wrong about them, and a query can be checked. Say how what it finds could bear on this week's work.\n\n6. Questions ask what they are assuming, or what would change their plan. Never hint at which answer is right.\n\n7. No flattery or praise, no urgency, no appeals to consensus or to what most labs or experts do, and no certainty words such as clearly, obviously, certainly, definitely or surely. Write plainly, as one colleague to another. UK spelling. Never use an em dash.\n\n8. At most three next steps, three reading queries and two questions. Fewer is better than padding; empty lists are allowed.\n\n9. If you were shown YOUR EARLIER SUGGESTIONS FOR THIS WEEK, do not offer again anything the researcher accepted, and do not offer again anything they declined unless you can say exactly what their reason leaves out.";

const CITES = "The number of the one record item this rests on, for example 7. It must be a number from THE WEEK'S RECORD.";
const QUOTE = "The words of that record item, verbatim or very nearly, so the researcher can see what you read.";
export const WEEK_SHAPE = {
  next: [{
    text: "One next step in a sentence: what to do, on what, and what it would tell them.",
    because: "Why this step, in one or two sentences, tied to the record item it rests on. Say what each possible result would mean.",
    cites: CITES,
    quote: QUOTE,
    differs: "Where this differs from the researcher's own plan, and why the difference might be worth weighing. Never empty.",
  }],
  reading: [{
    query: "A precise literature search query of four to ten words. Never a paper title, author, journal or year.",
    text: "What the search is looking for, in one sentence.",
    because: "How what it finds could bear on this week's work, in one or two sentences.",
    cites: CITES,
    quote: QUOTE,
  }],
  questions: [{
    text: "One question for the researcher, about what they are assuming or what would change their plan. Never hint at the answer.",
    because: "What in the record prompts the question, in a sentence.",
    cites: CITES,
    quote: QUOTE,
  }],
};

function shapeBlock(shape) {
  return "Reply with JSON only, no prose before or after, in exactly this shape. Each string "
    + "below describes what goes in that field; arrays may hold any number of items unless "
    + "the description says otherwise.\n\n" + JSON.stringify(shape, null, 2);
}

// Every item of the week, numbered in reading order, as the model sees it and as a suggestion cites it.
export const flatten = (week) => week.days.flatMap((d) => d.items.map((it) => ({ ...it, date: d.date, weekday: d.weekday })));
export const describe = (it) => `${it.weekday} ${dayMonth(it.date)}, ${KIND_LABEL[it.kind] || it.kind}${it.experiment_id && it.title ? ` in ${it.title}` : ""}: ${it.text}`;

export function suggestInput(week, plan, entries = [], earlier = []) {
  const flat = flatten(week).slice(0, 200);
  const parts = [`THE WEEK: ${week.from} to ${week.to}.`];
  parts.push("SUMMARY, counted from the record without a model:\n" + week.summary.map((s) => `  - ${s}`).join("\n"));
  if (entries.length) {
    parts.push("ENTRIES WORKED ON THIS WEEK:\n" + entries.slice(0, 20).map((e) => {
      const ctx = Object.entries(e.context || {}).map(([k, v]) => `${k} ${v}`).join(", ");
      return `  - ${e.title}${str(e.question) ? `. Motivation: ${clip(e.question, 200)}` : ""}${ctx ? `. Conditions: ${clip(ctx, 200)}` : ""}`;
    }).join("\n"));
  }
  parts.push("THE WEEK'S RECORD, numbered, oldest first. Cite these numbers:\n" + flat.map((it, i) => `  [${i + 1}] ${describe(it)}`).join("\n"));
  if (week.next.length) parts.push("NEXT STEPS THE RESEARCHER WROTE IN THEIR READINGS:\n" + week.next.map((n) => `  - ${n.title}: ${n.step}`).join("\n"));
  if (earlier.length) {
    parts.push("YOUR EARLIER SUGGESTIONS FOR THIS WEEK, and what the researcher did with them:\n" + earlier.map((s) =>
      `  - ${s.kind === "reading" ? `search: ${s.query}` : s.text}\n    researcher: ${s.status}${str(s.reason) ? `, because ${str(s.reason)}` : ""}`).join("\n"));
  }
  parts.push(`THE RESEARCHER'S OWN PLAN FOR NEXT WEEK, written before they asked you:\n${str(plan)}`);
  return [WEEK_SYSTEM, parts.join("\n\n"), shapeBlock(WEEK_SHAPE)].join("\n\n---\n\n");
}

const isStr = (v) => typeof v === "string";
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
export function checkSuggest(d) {
  if (!d || typeof d !== "object") return "no suggestions";
  if (!("next" in d) && !("reading" in d) && !("questions" in d)) return "no suggestion lists";
  d.next = list(d.next).filter((x) => isStr(x.text) && x.text.trim()).slice(0, 3);
  d.reading = list(d.reading).filter((x) => isStr(x.query) && x.query.trim()).slice(0, 3);
  d.questions = list(d.questions).filter((x) => isStr(x.text) && x.text.trim()).slice(0, 2);
  return "";
}

// Content words, for matching a quote to a record item and a suggestion to the researcher's plan.
const STOP = new Set("this that with from have been were what which their there they them then than into onto your about would could should when where while does done also just more most some only very each over under after before again same such".split(" "));
const contentWords = (s) => new Set(String(s || "").toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 3 && !STOP.has(w)) || []);
const overlap = (a, b) => { const A = contentWords(a), B = contentWords(b); if (!A.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n += 1; return n / A.size; };

// The record item a suggestion cites: by number, or failing that, the item its quote matches.
function citedItem(flat, x) {
  const m = /\d+/.exec(String(x.cites ?? ""));
  const byNumber = m ? flat[Number(m[0]) - 1] : null;
  const quote = str(x.quote);
  if (byNumber && (!quote || overlap(quote, byNumber.text) >= 0.3)) return byNumber;
  if (!quote) return byNumber || null;
  let best = null, score = 0;
  for (const it of flat) { const s = overlap(quote, it.text); if (s > score) { best = it; score = s; } }
  return score >= 0.6 ? best : byNumber || null;
}

// ---------- routes ----------

const STATUS = ["open", "accepted", "declined"];
const KIND_ORDER = { next: 0, reading: 1, question: 2 };

export function register(h) {
  const { route, all, get, need, ins, upd, del, now, fail } = h;
  const noteOf = (pid, end) => all("week_note").find((n) => Number(n.project_id) === Number(pid) && n.week_end === end) || null;
  const noteOut = (pid, end) => { const n = noteOf(pid, end); return { week_end: end, body: n ? n.body || "" : "", updated_at: n ? n.updated_at || null : null }; };
  const suggestionsFor = (pid, end) => all("suggestion").filter((s) => Number(s.project_id) === Number(pid) && s.week_end === end)
    .sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || msOf(a.created_at) - msOf(b.created_at) || a.id - b.id);

  route("GET", "/projects/{pid}/days", ({ pid }, _, q) => {
    need("project", pid, "project");
    return compileWeek(h, pid, q.get("end"));
  });

  route("GET", "/projects/{pid}/week_note", ({ pid }, _, q) => {
    need("project", pid, "project");
    return noteOut(pid, endOf(q.get("end")));
  });
  route("PUT", "/projects/{pid}/week_note", async ({ pid }, b, q) => {
    need("project", pid, "project");
    const end = endOf(q.get("end") || b.end);
    const body = String(b.body ?? "").replace(/\s+$/, "");
    const old = noteOf(pid, end);
    if (old) await upd(old, { body, updated_at: now() });
    else await ins("week_note", { project_id: Number(pid), week_end: end, body, updated_at: now() });
    return noteOut(pid, end);
  });

  route("GET", "/projects/{pid}/suggestions_for", ({ pid }, _, q) => suggestionsFor(pid, endOf(q.get("end"))));

  route("POST", "/projects/{pid}/days/suggest", async ({ pid }, b, q) => {
    need("project", pid, "project");
    const end = endOf(b.end || q.get("end"));
    const plan = str((noteOf(pid, end) || {}).body);
    if (!plan) fail("Write your own plan for next week first. The agent's ideas sit beside yours, not before them.");
    const week = compileWeek(h, pid, end);
    const flat = flatten(week).slice(0, 200);
    if (!flat.length) fail("There is nothing in this week's record for the agent to read, so it has nothing to rest a suggestion on.");
    const ids = [...new Set(flat.map((i) => i.experiment_id).filter(Boolean))];
    const entries = ids.map((id) => get("experiment", id)).filter(Boolean);
    const before = suggestionsFor(pid, end);
    const earlier = before.filter((s) => s.status !== "open");
    const out = await h.ask(suggestInput(week, plan, entries, earlier), { check: checkSuggest });
    checkSuggest(out);
    // Suggestions left open from an earlier ask are replaced; what was accepted or declined stays on the record.
    for (const s of before.filter((x) => x.status === "open")) await del(s);
    const rows = [
      ...out.next.map((x) => ["next", x]),
      ...out.reading.map((x) => ["reading", x]),
      ...out.questions.map((x) => ["question", x]),
    ];
    for (const [kind, x] of rows) {
      const ref = citedItem(flat, x);
      const text = fromModel(x.text) || (kind === "reading" ? fromModel(x.query) : "");
      await ins("suggestion", {
        project_id: Number(pid), week_end: end, kind, text,
        because: fromModel(x.because),
        rests_on: ref ? describe(ref) : fromModel(x.quote),
        cited: !!ref,
        experiment_id: ref ? ref.experiment_id : null,
        differs: kind === "reading" ? "" : fromModel(x.differs),
        echoes_plan: kind !== "reading" && wordCount(text) >= 3 && overlap(text, plan) >= 0.7,
        query: kind === "reading" ? fromModel(x.query) : "",
        status: "open", reason: "", todo_id: null, created_at: now(),
      });
    }
    return suggestionsFor(pid, end);
  });

  route("PUT", "/suggestions/{id}", async ({ id }, b) => {
    const s = need("suggestion", id, "suggestion");
    if (!STATUS.includes(b.status)) fail("Accept it, or say not now.");
    const reason = str(b.reason);
    if (b.status === "declined" && wordCount(reason) < 3) fail("Say in a few words why not. The reason stays with the suggestion.");
    const f = { status: b.status, reason: b.status === "open" ? "" : reason, decided_at: b.status === "open" ? null : now() };
    // An accepted next step becomes a to-do, marked as the agent's idea that you took on.
    if (b.status === "accepted" && s.kind === "next" && !(s.todo_id && get("todo", s.todo_id))) {
      const col = all("todo").filter((t) => t.status === "general").sort((x, y) => x.position - y.position || x.id - y.id);
      const t = await ins("todo", {
        title: clip(s.text, 200), body: `From the agent's suggestions for the week ending ${s.week_end}, accepted by you.\nBecause: ${s.because}\nRests on: ${s.rests_on}`,
        due: "", icon: "", kind_of: "task", experiment_id: s.experiment_id ? Number(s.experiment_id) : null, favorite: false, trashed_at: null,
        status: "general", position: (col.length ? Number(col[col.length - 1].position) || 0 : 0) + 1, updated_at: now(),
      });
      f.todo_id = t.id;
    }
    await upd(s, f);
    return suggestionsFor(s.project_id, s.week_end);
  });
}
