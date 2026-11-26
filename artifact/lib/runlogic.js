// The arithmetic behind "what changed?": run sheets, plate maps, run diffs, echo, and who called it.
// Pure functions over plain records, so every number on the page can be checked by hand. No model.

// ---------- the run sheet ----------

// Canonical keys, grouped the way people think about a run. Synonyms fold in.
export const RUN_GROUPS = [
  { id: "cells", label: "Cells", keys: [
    ["cell line", /^(cell ?line|line|cells|organoid line|strain)$/i, "e.g. HEK293"],
    ["passage", /^(passage|p|passage number|pass\.?)$/i, "e.g. P14"],
    ["seeding density", /^(seeding( density)?|density|cells per well|cells\/well)$/i, "e.g. 10,000 per well"],
    ["confluence", /^(confluen(ce|cy)( at seeding)?)$/i, "e.g. 70% at split"],
    ["differentiation day", /^(diff(erentiation)? ?day|day)$/i, "e.g. day 12"],
  ] },
  { id: "conditions", label: "Conditions", keys: [
    ["medium", /^(medium|media|culture medium)$/i, "e.g. DMEM high glucose, 10% FBS"],
    ["compound", /^(compound|treatment|drug|dose|doses)$/i, "what was added, at what doses"],
    ["incubation", /^(incubation( time)?|time|duration|exposure)$/i, "e.g. 48 h"],
    ["temperature", /^(temp(erature)?)$/i, "e.g. 37 C"],
    ["atmosphere", /^(co2|o2|atmosphere|gas|hypoxia|oxygen)$/i, "e.g. 5% CO2, 21% O2"],
    ["reagent lot", /^(reagent lot|lot|batch|matrigel lot|serum lot|fbs lot)$/i, "the lot that matters most here"],
  ] },
  { id: "plate", label: "Plate and readout", keys: [
    ["plate", /^(plate|vessel|format|plate type)$/i, "e.g. 96-well, clear bottom"],
    ["layout", /^(layout|plate layout|map)$/i, "or draw it below"],
    ["readout", /^(readout|assay|measurement|read)$/i, "e.g. CellTiter-Glo, n = 3 wells per dose"],
  ] },
  { id: "who", label: "Who and where", keys: [
    ["operator", /^(operator|who|by|done by|user)$/i, "initials"],
    ["instrument", /^(instrument|reader|microscope|machine|printer|hood)$/i, "e.g. plate reader 2"],
    ["incubator", /^(incubator|incubator position|shelf)$/i, "e.g. incubator B, top shelf"],
  ] },
];
const CANON = RUN_GROUPS.flatMap((g) => g.keys.map(([k, re]) => [k, re, g.id]));

export function canonKey(key) {
  const k = String(key || "").trim();
  const hit = CANON.find(([c, re]) => c === k.toLowerCase() || re.test(k));
  return hit ? hit[0] : k;
}

// The run sheet as groups of [key, value] rows, with anything unrecognised under "Other".
export function sheetGroups(context = {}) {
  const used = new Set();
  const groups = RUN_GROUPS.map((g) => ({
    id: g.id, label: g.label,
    rows: g.keys.map(([k, , hint]) => {
      const src = Object.keys(context).find((x) => !used.has(x) && canonKey(x) === k);
      if (src) used.add(src);
      return { key: src || k, canon: k, value: src ? String(context[src] ?? "") : "", hint };
    }),
  }));
  const other = Object.keys(context).filter((k) => !used.has(k)).map((k) => ({ key: k, canon: k, value: String(context[k] ?? ""), hint: "" }));
  groups.push({ id: "other", label: "Other", rows: other });
  return groups;
}

export function sheetCompleteness(context = {}, plate = null) {
  const core = ["cell line", "passage", "seeding density", "medium", "incubation", "reagent lot", "operator"];
  const have = new Set(Object.entries(context).filter(([, v]) => String(v || "").trim()).map(([k]) => canonKey(k)));
  const n = core.filter((k) => have.has(k)).length + (plate && Object.keys(plate.wells || {}).length ? 1 : 0);
  return { recorded: n, of: core.length + 1, missing: core.filter((k) => !have.has(k)) };
}

// ---------- plate maps ----------

export const FORMATS = { 6: [2, 3], 12: [3, 4], 24: [4, 6], 48: [6, 8], 96: [8, 12], 384: [16, 24] };
export const COLOURS = ["#3d7cc9", "#e0793c", "#3f9a68", "#c4507b", "#8b6bd0", "#c39a1c", "#2fa3a8", "#a3664a", "#6d82a0", "#d35a5a"];
export const rowName = (r) => String.fromCharCode(65 + r);
export const wellName = (r, c) => `${rowName(r)}${c + 1}`;
export function parseWell(w) {
  const m = /^([A-P])(\d{1,2})$/.exec(String(w || "").trim().toUpperCase());
  return m ? [m[1].charCodeAt(0) - 65, Number(m[2]) - 1] : null;
}
export function dims(format) { const d = FORMATS[format] || FORMATS[96]; return { rows: d[0], cols: d[1] }; }
export const isEdge = (r, c, d) => r === 0 || c === 0 || r === d.rows - 1 || c === d.cols - 1;

export function emptyPlate(format = 96) { return { format: Number(format), groups: [], wells: {} }; }

// Per condition: wells, how many sit on the outer ring, and which rows and columns it spans.
export function plateStats(plate) {
  if (!plate) return [];
  const d = dims(plate.format);
  return (plate.groups || []).map((g) => {
    const wells = Object.entries(plate.wells || {}).filter(([, gid]) => gid === g.id).map(([w]) => parseWell(w)).filter(Boolean)
      .filter(([r, c]) => r < d.rows && c < d.cols);
    const edge = wells.filter(([r, c]) => isEdge(r, c, d)).length;
    return {
      id: g.id, name: g.name, colour: g.colour, n: wells.length, edge,
      edgeShare: wells.length ? edge / wells.length : 0,
      rows: [...new Set(wells.map(([r]) => r))].sort((a, b) => a - b),
      cols: [...new Set(wells.map(([, c]) => c))].sort((a, b) => a - b),
    };
  }).filter((s) => s.n);
}

const CONTROL = /\b(vehicle|control|ctrl|untreated|blank|dmso|mock|neg(ative)?|pos(itive)?|baseline|no ?drug|media only|medium only)\b/i;

// Layout checks a careful colleague would make before you run the plate. Deterministic, explainable.
export function plateLint(plate) {
  const s = plateStats(plate);
  const out = [];
  if (!s.length) return out;
  const d = dims(plate.format);
  const pct = (x) => `${Math.round(x * 100)}%`;
  if (s.length > 1) {
    const hi = s.reduce((a, b) => (b.edgeShare > a.edgeShare ? b : a));
    const lo = s.reduce((a, b) => (b.edgeShare < a.edgeShare ? b : a));
    if (hi.edgeShare - lo.edgeShare >= 0.3) out.push({ level: "warn", kind: "edge",
      text: `${hi.name} sits ${pct(hi.edgeShare)} on outer wells, ${lo.name} only ${pct(lo.edgeShare)}. Outer wells evaporate faster, so any difference between them is partly position.` });
  }
  // Blocked layout: no two conditions ever share a column (or a row), so position and condition are the same variable.
  const disjoint = (axis) => s.every((x, i) => s.every((y, j) => i === j || !x[axis].some((v) => y[axis].includes(v))));
  if (s.length > 2) {
    const axis = disjoint("cols") ? "columns" : disjoint("rows") ? "rows" : "";
    if (axis) out.push({ level: "warn", kind: "position",
      text: `Each condition has ${axis} of its own, so condition and position move together. Pipetting order, reader drift and edge effects would all look like a dose response. Interleave or randomise the positions.` });
  }
  for (const x of s.filter((x) => x.n < 3)) out.push({ level: "warn", kind: "replicates", text: `${x.name} has ${x.n} well${x.n === 1 ? "" : "s"}. Three is the usual minimum to see the spread.` });
  if (!s.some((x) => CONTROL.test(x.name))) out.push({ level: "note", kind: "control", text: "No condition is named as a control or vehicle. If one is, name it so, and the checks can see it." });
  const used = Object.keys(plate.wells || {}).length;
  const edgeWells = 2 * (d.rows + d.cols) - 4;
  const emptyEdge = edgeWells - s.reduce((n, x) => n + x.edge, 0);
  if (d.rows * d.cols >= 24 && emptyEdge === edgeWells && used) out.push({ level: "ok", kind: "moat", text: "The outer ring is left empty. Fill it with medium or PBS as a humidity moat." });
  return out;
}

export function plateCsv(plate) {
  const d = dims(plate.format);
  const name = new Map((plate.groups || []).map((g) => [g.id, g.name]));
  const lines = ["well,row,column,condition"];
  for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
    const gid = (plate.wells || {})[wellName(r, c)];
    const cond = gid ? name.get(gid) || "" : "";
    lines.push(`${wellName(r, c)},${rowName(r)},${c + 1},${/[",\n]/.test(cond) ? `"${cond.replace(/"/g, '""')}"` : cond}`);
  }
  return lines.join("\n") + "\n";
}

// ---------- what changed between two runs ----------

const norm = (v) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const day = (iso) => String(iso || "").slice(0, 10);

export function runDiff(a, b) {
  const rows = [];
  const push = (section, key, av, bv, extra = {}) => rows.push({ section, key, a: av, b: bv, same: norm(av) === norm(bv), ...extra });

  // Conditions on the run sheet, matched by canonical key.
  const ca = new Map(Object.entries(a.context || {}).map(([k, v]) => [canonKey(k), [k, v]]));
  const cb = new Map(Object.entries(b.context || {}).map(([k, v]) => [canonKey(k), [k, v]]));
  for (const k of new Set([...ca.keys(), ...cb.keys()])) {
    const av = (ca.get(k) || [])[1] ?? "", bv = (cb.get(k) || [])[1] ?? "";
    if (!String(av).trim() && !String(bv).trim()) continue;
    push("Run sheet", k, av, bv, { missing: !String(av).trim() || !String(bv).trim() });
  }

  // Reagents: the lot is usually the thing.
  const ra = new Map((a.reagents || []).map((u) => [norm(u.name), u]));
  const rb = new Map((b.reagents || []).map((u) => [norm(u.name), u]));
  for (const k of new Set([...ra.keys(), ...rb.keys()])) {
    const ua = ra.get(k), ub = rb.get(k);
    const name = (ua || ub).name;
    if (ua && ub) { if (norm(ua.lot) !== norm(ub.lot)) push("Reagents", `${name} lot`, ua.lot || "not recorded", ub.lot || "not recorded"); }
    else push("Reagents", name, ua ? `used${ua.lot ? `, lot ${ua.lot}` : ""}` : "not used", ub ? `used${ub.lot ? `, lot ${ub.lot}` : ""}` : "not used");
  }

  // Protocol: version, steps, and what was done differently on the day.
  if (a.protocol_version || b.protocol_version) push("Protocol", "version", a.protocol_version ? `v${a.protocol_version}` : "", b.protocol_version ? `v${b.protocol_version}` : "");
  const sa = (a.notes || []).filter((n) => n.source === "protocol").map((n) => norm(n.body));
  const sb = (b.notes || []).filter((n) => n.source === "protocol").map((n) => norm(n.body));
  const onlyA = (a.notes || []).filter((n) => n.source === "protocol" && !sb.includes(norm(n.body)));
  const onlyB = (b.notes || []).filter((n) => n.source === "protocol" && !sa.includes(norm(n.body)));
  for (const n of onlyA) push("Protocol", "step", n.body, "not in that run");
  for (const n of onlyB) push("Protocol", "step", "not in this run", n.body);
  const devs = (x) => (x.notes || []).filter((n) => n.source === "protocol").flatMap((n) => (n.annotations || []).map((d) => `${d.body} (at: ${n.body.slice(0, 60)})`));
  const da = devs(a), db = devs(b);
  for (const t of da.filter((t) => !db.map(norm).includes(norm(t)))) push("Protocol", "deviation", t, "");
  for (const t of db.filter((t) => !da.map(norm).includes(norm(t)))) push("Protocol", "deviation", "", t);

  // Plate layout, condition by condition.
  const pa = a.plate && Object.keys(a.plate.wells || {}).length ? a.plate : null;
  const pb = b.plate && Object.keys(b.plate.wells || {}).length ? b.plate : null;
  if (pa || pb) {
    if (!pa || !pb) push("Plate", "layout", pa ? "drawn" : "not drawn", pb ? "drawn" : "not drawn", { missing: true });
    else {
      if (pa.format !== pb.format) push("Plate", "format", `${pa.format}-well`, `${pb.format}-well`);
      const xa = new Map(plateStats(pa).map((s) => [norm(s.name), s])), xb = new Map(plateStats(pb).map((s) => [norm(s.name), s]));
      for (const k of new Set([...xa.keys(), ...xb.keys()])) {
        const s1 = xa.get(k), s2 = xb.get(k);
        const desc = (s) => (s ? `${s.n} wells, ${Math.round(s.edgeShare * 100)}% on the edge` : "absent");
        if (!s1 || !s2 || s1.n !== s2.n || Math.abs(s1.edgeShare - s2.edgeShare) >= 0.15) push("Plate", (s1 || s2).name, desc(s1), desc(s2));
      }
    }
  }

  // Cell line history recorded against each run.
  const pass = (x) => (x.cell_events || []).filter((e) => e.passage).map((e) => `${e.line_name} P${e.passage}`).join(", ");
  if (pass(a) || pass(b)) push("Cells", "line events", pass(a), pass(b));

  // When.
  push("When", "date", day(a.created_at), day(b.created_at), { same: false, info: true });

  const changed = rows.filter((r) => !r.same && !r.info);
  const by = {};
  for (const r of changed) by[r.section] = (by[r.section] || 0) + 1;
  return {
    a: { id: a.id, title: a.title, date: day(a.created_at), outcome: (a.outcome || {}).status || "" },
    b: { id: b.id, title: b.title, date: day(b.created_at), outcome: (b.outcome || {}).status || "" },
    rows: [...changed, ...rows.filter((r) => r.same || r.info)],
    changed: changed.length, by,
    unrecorded: changed.filter((r) => r.missing).length,
  };
}

// Which run to hold this one against: the last one in the same series that worked, else the last before it.
export function pickReference(target, runs) {
  const before = runs.filter((r) => r.id !== target.id && r.created_at <= target.created_at);
  const pool = before.length ? before : runs.filter((r) => r.id !== target.id);
  const sameSeries = pool.filter((r) => target.folder_id && r.folder_id === target.folder_id);
  const rank = (xs) => [...xs].sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
  const worked = (xs) => xs.filter((r) => (r.outcome || {}).status === "worked");
  return rank(worked(sameSeries))[0] || rank(sameSeries)[0] || rank(worked(pool))[0] || rank(pool)[0] || null;
}

export function diffLine(r) {
  if (r.section === "Protocol" && r.key === "step") return r.a === "not in this run" ? `step added in that run: ${r.b}` : `step only in this run: ${r.a}`;
  if (r.key === "deviation") return r.a ? `deviation here: ${r.a}` : `deviation there: ${r.b}`;
  return `${r.key}: ${r.b || "not recorded"} then, ${r.a || "not recorded"} now`;
}

// ---------- echo: how much of your text is the agent's wording ----------

const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9%.\s-]/g, " ").split(/\s+/).filter(Boolean);
function shingles(t, n = 4) {
  const w = words(t);
  const out = new Set();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}
// Share of your four-word runs that also appear in the agent's text. 0 is all yours.
export function echo(mine, theirs) {
  const a = shingles(mine);
  if (a.size < 4) return 0;
  const b = new Set();
  for (const t of [].concat(theirs || [])) for (const s of shingles(t)) b.add(s);
  if (!b.size) return 0;
  let hit = 0;
  for (const s of a) if (b.has(s)) hit += 1;
  return Math.round((hit / a.size) * 100) / 100;
}
export const ECHO_FLAG = 0.3;

// Every piece of agent text on an entry, for echo checks.
export function agentTextOf(e) {
  const chs = [...(e.early_challenges || []), ...(e.commitments || []).flatMap((c) => c.challenges || [])];
  const out = [];
  for (const ch of chs) {
    const b = ch.blind || {};
    for (const x of b.explanations || []) out.push({ at: ch.created_at, text: `${x.label}. ${x.statement} ${x.would_rule_out || ""}` });
    for (const q of b.questions_for_you || []) out.push({ at: ch.created_at, text: q });
    if (b.discriminating_experiment) out.push({ at: ch.created_at, text: `${b.discriminating_experiment.description} ${b.discriminating_experiment.reads_out}` });
    const d = ch.divergence;
    if (d) out.push({ at: ch.created_at, text: `${d.strongest_unexamined_alternative} ${d.how_to_dismiss_it}` });
  }
  for (const s of e.suspects || []) if (s.by === "agent") out.push({ at: s.created_at, text: `${s.text}. ${s.why || ""} ${s.check || ""}` });
  return out;
}

// ---------- who called it ----------

// Sealed records carry their place in the chain; that, not the clock, says what came first.
const before = (a, b) => (a.seq != null && b.seq != null ? a.seq < b.seq : a.created_at < b.created_at);
const firstOf = (xs) => xs.reduce((m, x) => (!m || before(x, m) ? x : m), null);

// For one run with a recorded cause: did you name it before the agent spoke, did the agent, at what rank.
export function scoreCase(e) {
  const cause = e.cause;
  if (!cause) return null;
  const sus = (e.suspects || []).filter((s) => before(s, cause));
  const picked = new Set((cause.suspect_ids || []).map(Number));
  const firstAgent = firstOf(sus.filter((s) => s.by === "agent"));
  const mine = sus.filter((s) => s.by === "me");
  const independent = mine.filter((s) => !firstAgent || before(s, firstAgent));
  const agent = sus.filter((s) => s.by === "agent");
  const agentHit = agent.filter((s) => picked.has(s.id)).sort((x, y) => (x.rank || 99) - (y.rank || 99))[0] || null;
  return {
    experiment_id: e.id, title: e.title, date: day(cause.created_at), cause: cause.text,
    you: independent.some((s) => picked.has(s.id)),
    you_after: !independent.some((s) => picked.has(s.id)) && mine.some((s) => picked.has(s.id)),
    asked_agent: agent.length > 0, agent: !!agentHit, agent_rank: agentHit ? agentHit.rank || null : null,
    own_before_agent: independent.length, blind: !picked.size,
  };
}

export function trackRecord(runs, { weighs = null, since = null } = {}) {
  const cases = runs.map(scoreCase).filter(Boolean).sort((a, b) => (a.date < b.date ? 1 : -1));
  const asked = cases.filter((c) => c.asked_agent);
  const n = (f, xs = cases) => xs.filter(f).length;
  const recent = since ? runs.filter((r) => r.created_at >= since) : runs;
  const thin = recent.filter((r) => sheetCompleteness(r.context, r.plate).recorded < 3);
  // Lazy signals: each one names what it saw.
  const echoes = runs.flatMap((e) => (e.commitments || []).filter((c) => (c.echo || 0) >= ECHO_FLAG)
    .map((c) => ({ experiment_id: e.id, title: e.title, date: day(c.locked_at), echo: c.echo })));
  const adopted = runs.flatMap((e) => {
    const agentText = (e.suspects || []).filter((s) => s.by === "agent");
    if (!agentText.length) return [];
    const first = firstOf(agentText);
    return (e.suspects || []).filter((s) => s.by === "me" && before(first, s) && echo(s.text, agentText.map((x) => x.text)) >= 0.5)
      .map((s) => ({ experiment_id: e.id, title: e.title, text: s.text }));
  });
  const diagnosed = runs.filter((e) => (e.suspects || []).some((s) => s.by === "me")).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  const own = (e) => (e.suspects || []).filter((s) => s.by === "me" && !s.after_agent).length;
  const half = Math.floor(diagnosed.length / 2);
  const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, e) => s + own(e), 0) / xs.length) * 10) / 10 : null);
  const thinFirst = runs.filter((e) => (e.suspects || []).some((s) => s.by === "agent") && scoreLikeOwn(e) <= 1);
  return {
    cases,
    total: cases.length,
    you: n((c) => c.you),
    agent: n((c) => c.agent, asked), asked: asked.length,
    both: n((c) => c.you && c.agent, asked),
    only_agent: n((c) => c.agent && !c.you, asked),
    only_you: n((c) => c.you && !c.agent, asked),
    nobody: n((c) => c.blind || (!c.you && !c.agent && !c.you_after)),
    mean_agent_rank: (() => { const r = asked.filter((c) => c.agent_rank).map((c) => c.agent_rank); return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10 : null; })(),
    blind_spots: cases.filter((c) => c.blind || (!c.you && !c.agent && !c.you_after)),
    signals: {
      echoes, adopted,
      thin_sheets: thin.map((r) => ({ experiment_id: r.id, title: r.title })),
      one_suspect_then_agent: thinFirst.map((e) => ({ experiment_id: e.id, title: e.title })),
      own_per_run: { earlier: avg(diagnosed.slice(0, half)), recent: avg(diagnosed.slice(half)), runs: diagnosed.length },
      unreasoned: weighs ? weighs.moved_unreasoned + weighs.not_unreasoned : 0,
      moved_by_model: weighs && weighs.sources && weighs.sources.model ? weighs.sources.model : null,
    },
  };
}
function scoreLikeOwn(e) {
  const first = firstOf((e.suspects || []).filter((s) => s.by === "agent"));
  return (e.suspects || []).filter((s) => s.by === "me" && (!first || before(s, first))).length;
}

// ---------- ASTRA (Lightcone's Agentic Schema for Transparent Research Analysis) ----------

const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "x";
const yq = (s) => JSON.stringify(String(s ?? ""));
const uniq = (base, taken) => { let id = base, i = 2; while (taken.has(id)) id = `${base}_${i++}`; taken.add(id); return id; };

// Each run sheet variable becomes a decision, each value an option, each run a universe file,
// and each confirmed cause a finding. Written to the format the astra CLI (0.2) validates.
const iso = (t) => { const d = new Date(String(t || "").replace(" ", "T")); return Number.isNaN(+d) ? new Date(0).toISOString().replace(".000", "") : d.toISOString().replace(".000", ""); };
const NOT_RECORDED = "not_recorded";
// The astra-spec version these files are checked against with the astra CLI 0.2.18.
export const ASTRA_SPEC_VERSION = "0.0.14";
const csvCell = (v) => { const t = String(v ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

export function astraFiles({ name, description, runs }) {
  const decisions = new Map();
  const dIds = new Set();
  for (const r of runs) for (const [k, v] of Object.entries(r.context || {})) {
    if (!String(v || "").trim()) continue;
    const ck = canonKey(k);
    if (!decisions.has(ck)) decisions.set(ck, { id: uniq(/^[a-z]/.test(slug(ck)) ? slug(ck) : `d_${slug(ck)}`, dIds), label: ck, options: new Map(), oIds: new Set([NOT_RECORDED]) });
    const d = decisions.get(ck);
    const key = norm(v);
    if (!d.options.has(key)) {
      const sl = slug(v);
      d.options.set(key, { id: uniq(/^[a-z]/.test(sl) ? sl : `${d.id}_${sl}`, d.oIds), label: String(v).trim() });
    }
  }
  const valueOf = (r, d) => { const hit = Object.entries(r.context || {}).find(([k, v]) => canonKey(k) === d.label && String(v || "").trim()); return hit ? d.options.get(norm(hit[1])).id : NOT_RECORDED; };
  const causeOf = new Map(runs.filter((r) => r.cause).map((r) => [r.id, r.cause]));
  // A cause implicates a decision when it names the variable, or that run's value for it.
  const implicates = (r, d) => {
    const cause = ` ${norm(causeOf.get(r.id).text).replace(/[^a-z0-9.%]+/g, " ")} `;
    return Object.entries(r.context || {}).some(([k, v]) => canonKey(k) === d.label
      && (cause.includes(` ${norm(k)} `) || cause.includes(` ${norm(d.label)} `) || (norm(v).length >= 2 && cause.includes(` ${norm(v)} `))));
  };
  const uIds = new Set();
  const uid = new Map(runs.map((r) => [r.id, uniq(/^[a-z]/.test(slug(r.title)) ? slug(r.title) : `run_${slug(r.title)}`, uIds)]));
  const worked = [...runs].reverse().find((r) => (r.outcome || {}).status === "worked");

  const L = [`version: "${ASTRA_SPEC_VERSION}"`, `name: ${yq(name)}`];
  if (description) L.push(`description: ${yq(description)}`);
  L.push("tags:", "  - benchcraft", "  - wet_lab");
  const dlist = [...decisions.values()];
  L.push("", "inputs:", "  - id: run_record", "    type: data", "    source: data/runs.csv",
    `    description: ${yq("One row per run: its run sheet, how it went, and the cause once found, as recorded in Benchcraft.")}`);
  L.push("", "outputs:", "  - id: run_readout", "    type: data", "    format: csv", "    inputs:", "      - run_record",
    `    description: ${yq("What each run read out, as recorded in its Benchcraft entry. Benchcraft records runs; it does not execute them, so there is no recipe.")}`);
  if (dlist.length) { L.push("    decisions:"); for (const d of dlist) L.push(`      - ${d.id}`); }
  if (dlist.length) {
    L.push("", "decisions:");
    for (const d of dlist) {
      const caused = runs.filter((r) => causeOf.has(r.id) && implicates(r, d));
      const missing = runs.some((r) => valueOf(r, d) === NOT_RECORDED);
      const counts = new Map();
      for (const r of runs) { const o = valueOf(r, d); counts.set(o, (counts.get(o) || 0) + 1); }
      const dflt = (worked && valueOf(worked, d) !== NOT_RECORDED && valueOf(worked, d)) || [...counts.entries()].filter(([o]) => o !== NOT_RECORDED).sort((x, y) => y[1] - x[1])[0][0];
      L.push(`  ${d.id}:`, `    label: ${yq(d.label)}`,
        `    rationale: ${yq(caused.length ? `Named in the confirmed cause of ${caused.map((r) => r.title).join(", ")}.` : "Recorded on the run sheet; it can change from run to run.")}`,
        `    default: ${dflt}`, "    options:");
      for (const o of d.options.values()) L.push(`      ${o.id}:`, `        label: ${yq(o.label)}`);
      if (missing) L.push(`      ${NOT_RECORDED}:`, `        label: "not recorded"`, `        description: ${yq("The run sheet left this blank for the run. A blank is worth knowing when a run fails.")}`);
    }
  }
  const causes = runs.filter((r) => causeOf.has(r.id));
  if (causes.length) {
    L.push("", "findings:");
    for (const r of causes) {
      const c = causeOf.get(r.id), u = uid.get(r.id);
      const named = (c.suspect_ids || []).map((id) => (r.suspects || []).find((x) => x.id === id)).filter(Boolean);
      const who = named.length ? `Named beforehand by ${[...new Set(named.map((x) => (x.by === "agent" ? `the agent${x.rank ? ` (number ${x.rank} on its list)` : ""}` : "the researcher")))].join(" and ")}.` : "Nobody suspected it beforehand.";
      L.push(`  cause_${u}:`, `    label: ${yq(`Cause in ${r.title}`)}`,
        `    claim: ${yq(`${r.title} ${(r.outcome || {}).status === "partly" ? "partly worked" : "did not work"} because of: ${c.text}`)}`,
        `    created_at: "${iso(c.created_at)}"`, `    scope: ${yq(r.title)}`,
        `    notes: ${yq([who, c.how ? `Found by: ${c.how}` : ""].filter(Boolean).join(" "))}`,
        "    evidence:", `      - id: ev_${u}`, "        artifact: run_readout");
    }
  }
  const files = { "astra.yaml": L.join("\n") + "\n" };
  const head = ["universe", "run", "date", "outcome", "cause", ...dlist.map((d) => d.label)];
  files["data/runs.csv"] = [head, ...runs.map((r) => [uid.get(r.id), r.title, day(r.created_at), (r.outcome || {}).status || "", causeOf.has(r.id) ? causeOf.get(r.id).text : "",
    ...dlist.map((d) => { const o = valueOf(r, d); return o === NOT_RECORDED ? "" : [...d.options.values()].find((x) => x.id === o).label; })])]
    .map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
  for (const r of runs) {
    const st = (r.outcome || {}).status;
    const desc = [`${r.title}, run ${day(r.created_at)}`, st ? `outcome: ${st}` : "", causeOf.has(r.id) ? `cause: ${causeOf.get(r.id).text}` : ""].filter(Boolean).join("; ");
    const U = [`id: ${uid.get(r.id)}`, `description: ${yq(desc)}`];
    if (dlist.length) { U.push("decisions:"); for (const d of dlist) U.push(`  ${d.id}: ${valueOf(r, d)}`); }
    files[`universes/${uid.get(r.id)}.yaml`] = U.join("\n") + "\n";
  }
  return files;
}
