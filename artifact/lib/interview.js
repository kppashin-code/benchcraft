// Where I stand, without the page: grouping claims under the questions they answer, numbering
// what they rest on as one reference list, and the same thing as markdown. No DOM, no backend.

export const KIND = { note: "note", dataset: "data", figure: "figure", reading: "reading", advice: "advice", paper: "paper", opinion: "second opinion" };
export const OUTCOME = { stands: "It stands", revised: "Revised", withdrawn: "Withdrawn" };
export const QSTATUS = ["open", "pursuing", "parked", "yielded", "dropped"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const str = (s) => String(s ?? "").trim();
const oneLine = (s) => str(s).replace(/\s*\n+\s*/g, " ");
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const cut = (t, n = 70) => { t = String(t || ""); return t.length > n ? t.slice(0, n).trimEnd() + "…" : t; };
export const wordCount = (s) => str(s).split(/\s+/).filter(Boolean).length;
export const refKey = (r) => `${r.k}:${r.id}`;
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

export function longDate(d = new Date()) { return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
// Dates are stored as ISO strings; read the date part as written so a timezone never moves it.
export function fmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : "";
}

// Everything in an entry a claim can rest on. The kind is shown beside each, so labels do not repeat it.
// Short labels suit the picker; the reference list asks for full ones.
export function evidenceOf(exp, papers = {}, { full = false } = {}) {
  if (!exp) return [];
  const n1 = full ? 400 : 70, n2 = full ? 400 : 60;
  const out = [];
  for (const n of exp.notes || []) out.push({ k: "note", id: String(n.id), label: cut(n.body, n1) });
  for (const d of exp.datasets || []) out.push({ k: "dataset", id: String(d.id), label: d.label || d.filename });
  for (const f of exp.figures || []) out.push({ k: "figure", id: String(f.id), label: f.caption || "figure" });
  for (const c of exp.commitments || []) out.push({ k: "reading", id: String(c.id), label: `${fmtDate(c.locked_at)}: ${cut(c.interpretation, n2)}` });
  for (const a of exp.advice || []) out.push({ k: "advice", id: String(a.id), label: `${a.source_name || a.source_type}: ${cut(a.said, n2)}` });
  for (const p of exp.papers || []) out.push({ k: "paper", id: p.zotero_key, label: (papers[p.zotero_key] || {}).title || p.zotero_key });
  return out;
}

// Fresh text for every source in these entries, by "k:id", for the reference list. known holds
// labels the caller already has, such as paper titles from the library, which an entry alone lacks.
export function referenceLabels(entries = [], known = []) {
  const out = {};
  for (const x of known) out[refKey(x)] = x.label;
  for (const e of entries) {
    for (const x of evidenceOf(e, {}, { full: true })) if (!(x.k === "paper" && out[refKey(x)])) out[refKey(x)] = x.label;
  }
  return out;
}

// Older labels often start with their kind ("reading 2026-10-01"); the reference list names the kind already.
export function cleanLabel(k, label) {
  let t = oneLine(label);
  for (const w of [k, KIND[k]].filter(Boolean)) {
    const lw = w.toLowerCase();
    if (t.toLowerCase().startsWith(lw + " ") || t.toLowerCase().startsWith(lw + ":")) { t = t.slice(w.length).replace(/^[:\s]+/, ""); break; }
  }
  return t;
}

// Quiet notes for what is missing or worth knowing. Nothing when the claim is complete and its own.
export function marginNotes(c) {
  if (!c || c.status === "withdrawn") return [];
  const out = [];
  if (!(c.rests_on || []).length) out.push("no citation yet");
  if (wordCount(c.my_account) < 8) out.push("not yet in your own words");
  if (c.basis === "relied") out.push(str(c.relied_on) ? `relying on ${oneLine(c.relied_on)}` : "relying on someone, not yet named");
  if (c.basis === "agent") out.push("first suggested by AI");
  // Events come oldest first. An ask stays noted until someone's follow-up is recorded after it.
  const evs = c.events || [];
  const at = evs.map((e) => e.type).lastIndexOf("asked");
  if (at >= 0 && !evs.slice(at + 1).some((e) => e.type === "challenged" && (e.by_type === "colleague" || e.by_type === "reviewer"))) {
    out.push(`asked ${oneLine(evs[at].by_name) || "a colleague"} for a view on ${fmtDate(evs[at].created_at)}`);
  }
  return out;
}

export function whoAsked(x) {
  if (x.by_type === "agent") return "the agent";
  if (x.by_type === "me") return "me, arguing the other side";
  const role = x.by_type === "reviewer" ? "a reviewer" : "a colleague";
  return str(x.by_name) ? `${oneLine(x.by_name)}, ${role}` : role;
}

// A challenge as a follow-up question: who asked, what, and the answer if there is one.
export function followUp(x) {
  const agent = x.by_type === "agent";
  const questions = (agent ? String(x.text || "").split("\n") : [x.text]).map(oneLine).filter(Boolean);
  const notes = agent ? [
    ["On the link from evidence to claim", x.weakest_link],
    ["On what would change it", x.would_withdraw_if],
  ].filter(([, t]) => str(t)).map(([label, t]) => ({ label, text: oneLine(t) })) : [];
  const a = x.answer;
  return {
    id: x.id, who: whoAsked(x), date: fmtDate(x.created_at), agent, questions, notes,
    earlier: agent ? (x.on_earlier || []).map(oneLine).filter(Boolean) : [],
    answer: a ? { outcome: a.outcome, label: OUTCOME[a.outcome] || a.outcome, text: str(a.text), new_text: str(a.new_text) } : null,
  };
}

// Live claims under the question each answers; the rest under "other"; withdrawn claims kept apart.
export function groupClaims(claims = [], questions = []) {
  const live = claims.filter((c) => c.status !== "withdrawn");
  const sections = questions.map((q) => ({ question: q, claims: live.filter((c) => sameId(c.question_id, q.id)) }));
  const other = live.filter((c) => !questions.some((q) => sameId(c.question_id, q.id)));
  const gone = claims.filter((c) => c.status === "withdrawn");
  return { sections, other, gone };
}

// One numbered list for everything cited, in reading order; a source cited twice keeps its first number.
// labels: fresh text for a source by "k:id", from the entry as it is now.
export function numberCitations(ordered = [], labels = {}) {
  const refs = [], byKey = new Map(), citesOf = {};
  for (const c of ordered) {
    const ns = [];
    for (const r of c.rests_on || []) {
      if (!r || r.k == null || r.id == null) continue;
      const key = refKey(r);
      let ref = byKey.get(key);
      if (!ref) {
        const fresh = labels[key];
        const label = fresh && fresh !== String(r.id) ? fresh : r.label || fresh || "";
        ref = {
          n: refs.length + 1, key, k: String(r.k), id: String(r.id), kind: KIND[r.k] || String(r.k),
          label: cleanLabel(r.k, label) || "no longer in the record",
          experiment_id: c.experiment_id ?? null, entry_title: c.entry_title || "", from_entry: c.from_entry || "",
        };
        byKey.set(key, ref);
        refs.push(ref);
      }
      if (!ns.includes(ref.n)) ns.push(ref.n);
    }
    citesOf[c.id] = ns.sort((a, b) => a - b);
  }
  return { refs, citesOf };
}

export function buildInterview({ claims = [], questions = [], labels = {} } = {}) {
  const g = groupClaims(claims, questions);
  const ordered = [...g.sections.flatMap((s) => s.claims), ...g.other];
  const { refs, citesOf } = numberCitations(ordered, labels);
  const waiting = ordered.reduce((n, c) => n + (c.challenges || []).filter((x) => !x.answer).length, 0);
  return { ...g, refs, citesOf, totals: { claims: ordered.length, waiting, withdrawn: g.gone.length, questions: questions.length } };
}

export function totalsLine(t) {
  if (!t || !t.claims) return "";
  const parts = [`${t.claims} claim${t.claims === 1 ? "" : "s"}`];
  if (t.waiting) parts.push(`${t.waiting} follow-up${t.waiting === 1 ? "" : "s"} waiting`);
  return parts.join(", ");
}

export const citeText = (ns) => (ns && ns.length ? ` [${ns.join(", ")}]` : "");
const paras = (t) => String(t || "").split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);

// The page as markdown, for a supervisor: same order, same numbers, references at the end.
export function toMarkdown(model, { title = "Where I stand", purpose = "", date = "", project = "" } = {}) {
  const L = [`# ${title}`, ""];
  if (str(purpose)) L.push(`*${oneLine(purpose)}*`, "");
  const by = [oneLine(project), date].filter(Boolean).join(", ");
  if (by) L.push(by, "");
  const claim = (c) => {
    L.push(`**${oneLine(c.text)}**${citeText(model.citesOf[c.id])}`, "");
    for (const p of paras(c.my_account)) L.push(p, "");
    const notes = marginNotes(c);
    if (notes.length) L.push(`_${cap(notes.join("; "))}._`, "");
    for (const x of c.challenges || []) {
      const f = followUp(x);
      L.push(`> **Follow-up from ${f.who}${f.date ? `, ${f.date}` : ""}**`, ">");
      for (const q of f.questions) L.push(`> ${q}`, ">");
      for (const n of f.notes) L.push(`> *${n.label}:* ${n.text}`, ">");
      if (f.earlier.length) L.push(`> *On its earlier questions:* ${f.earlier.join(" ")}`, ">");
      L.push(f.answer ? `> **My answer:** ${f.answer.label}. ${f.answer.text}${f.answer.new_text ? ` Now reads: "${oneLine(f.answer.new_text)}"` : ""}` : "> *Not yet answered.*", "");
    }
  };
  for (const s of model.sections) {
    L.push(`## Q. ${oneLine(s.question.text)}`, "");
    if (str(s.question.why)) L.push(`*Why it matters to me: ${oneLine(s.question.why)}*`, "");
    if (str(s.question.yielded)) L.push(`*What it gave me: ${oneLine(s.question.yielded)}*`, "");
    if (s.claims.length) s.claims.forEach(claim);
    else L.push("*No answer yet.*", "");
  }
  if (model.other.length) {
    L.push(`## ${model.sections.length ? "Other things I would stand behind" : "What I would stand behind"}`, "");
    model.other.forEach(claim);
  }
  if (model.gone.length) {
    L.push("## What I no longer claim", "");
    for (const c of model.gone) L.push(`- ~~${oneLine(c.text)}~~ ${str(c.withdrawn_reason) ? `Withdrawn: ${oneLine(c.withdrawn_reason).replace(/([^.?!])$/, "$1.")}` : "Withdrawn."}`);
    L.push("");
  }
  if (model.refs.length) {
    L.push("## From the record", "");
    for (const r of model.refs) {
      const where = r.entry_title ? ` From *${oneLine(r.entry_title)}*.` : r.from_entry ? ` From a deleted entry, ${oneLine(r.from_entry)}.` : "";
      L.push(`${r.n}. ${cap(r.kind)}: ${r.label.replace(/[.\s]+$/, "")}.${where}`);
    }
    L.push("");
  }
  return L.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
