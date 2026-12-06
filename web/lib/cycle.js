// Derived views over stored records, in the shapes app.py and db.py returned.
const SCORE = { held: 1.0, partly: 0.5, overturned: 0.0 };

export const byKind = (recs, kind) => recs.filter((r) => r._t === kind);
const byTime = (f) => (a, b) => (a[f] < b[f] ? -1 : a[f] > b[f] ? 1 : a.id - b.id);
const strip = ({ _t, seq, prev, hash, ...rest }) => ({ ...rest, ...(hash ? { seq, hash } : {}) });

export function bundle(recs, expId) {
  const exp = recs.find((r) => r._t === "experiment" && r.id === expId);
  if (!exp) return null;
  const of = (kind, field, id) => byKind(recs, kind).filter((r) => r[field] === id);
  const reagents = new Map(byKind(recs, "reagent").map((r) => [r.id, r]));
  const connectors = new Map(byKind(recs, "connector").map((c) => [c.id, c]));
  const commitments = of("commitment", "experiment_id", expId).sort(byTime("locked_at")).map((c) => ({
    ...strip(c),
    challenges: of("challenge", "commitment_id", c.id).sort(byTime("created_at")).map((ch) => ({
      ...strip(ch),
      responses: of("response", "challenge_id", ch.id).sort(byTime("created_at")).map(strip),
      weighs: of("weigh", "challenge_id", ch.id).sort(byTime("created_at")).map(strip),
    })),
    resolution: (() => { const rs = of("resolution", "commitment_id", c.id).sort(byTime("created_at")); return rs.length ? strip(rs[rs.length - 1]) : null; })(),
  }));
  return {
    ...strip(exp),
    context: exp.context || {},
    notes: of("note", "experiment_id", expId).filter((n) => !n.removed_at).sort(byTime("created_at")).map((n) => ({
      ...strip(n), annotations: of("step_note", "note_id", n.id).sort(byTime("created_at")).map(strip),
    })),
    recordings: of("recording", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    datasets: of("dataset", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    reagents: of("reagent_use", "experiment_id", expId).sort(byTime("created_at")).map((u) => {
      const r = reagents.get(u.reagent_id) || {};
      return { ...strip(u), name: r.name, lot: r.lot, supplier: r.supplier, catalogue: r.catalogue, concentration: r.concentration, unit: r.unit, amount_left: r.amount_left, low_at: r.low_at, location: r.location };
    }).filter((u) => u.name !== undefined),
    ink: of("ink_note", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    highlights: of("highlight", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    papers: of("experiment_paper", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    connector_calls: of("connector_call", "experiment_id", expId).sort(byTime("created_at"))
      .map((cc) => ({ ...strip(cc), connector_name: (connectors.get(cc.connector_id) || {}).name })).filter((cc) => cc.connector_name),
    commitments,
    figures: of("figure", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    advice: of("advice", "experiment_id", expId).sort(byTime("created_at")).map(strip),
    cell_events: of("line_event", "experiment_id", expId).sort(byTime("created_at")).map((ev) => ({
      ...strip(ev), line_name: (recs.find((r) => r._t === "cell_line" && r.id === ev.cell_line_id) || {}).name || "",
    })),
    claims: claimsOf(recs, (c) => c.experiment_id === expId),
    early_challenges: of("challenge", "experiment_id", expId).filter((ch) => !ch.commitment_id).sort(byTime("created_at"))
      .map((ch) => ({ ...strip(ch), weighs: of("weigh", "challenge_id", ch.id).sort(byTime("created_at")).map(strip) })),
  };
}

export function stage(b) {
  if (b.mode !== "cycle") return "entry";
  const c = b.commitments[b.commitments.length - 1];
  if (!c) return "notice";
  const ch = c.challenges[c.challenges.length - 1];
  if (!ch) return "commit";
  return ch.responses.length ? "decide" : "challenge";
}

export function experimentText(exp) {
  const parts = [exp.title, exp.question];
  for (const [k, v] of Object.entries(exp.context || {})) parts.push(`${k} ${v}`);
  for (const n of exp.notes || []) parts.push(n.body);
  for (const r of exp.recordings || []) parts.push(r.transcript);
  for (const c of exp.commitments || []) parts.push(c.expected, c.observed, c.interpretation, c.disconfirming);
  return parts.filter(Boolean).join("\n");
}

export function folderHistory(recs, expId) {
  const exp = recs.find((r) => r._t === "experiment" && r.id === expId);
  if (!exp || !exp.folder_id) return [];
  return byKind(recs, "experiment")
    .filter((e) => e.folder_id === exp.folder_id && e.id !== expId && e.created_at <= exp.created_at)
    .sort(byTime("created_at"))
    .map((e) => {
      const b = bundle(recs, e.id);
      const last = b.commitments[b.commitments.length - 1];
      return {
        title: b.title, created_at: b.created_at, context: b.context,
        notes: b.notes.map((n) => n.body),
        observed: last ? last.observed : "",
        interpretation: last ? last.interpretation : "",
        confidence: last ? last.confidence : null,
        verdict: last && last.resolution ? last.resolution.verdict : "",
      };
    });
}

export function calibration(recs, projectId) {
  const exps = new Set(byKind(recs, "experiment").filter((e) => e.project_id === projectId).map((e) => e.id));
  const commits = byKind(recs, "commitment").filter((c) => exps.has(c.experiment_id));
  const latest = (cid) => byKind(recs, "resolution").filter((r) => r.commitment_id === cid).sort(byTime("created_at")).pop();
  const buckets = {};
  const points = [];
  for (const c of commits.filter((x) => x.confidence != null)) {
    const r = latest(c.id);
    if (!r || !(r.verdict in SCORE)) continue;
    const lo = Math.floor(c.confidence / 20) * 20;
    const b = (buckets[`${lo}-${lo + 19}`] ||= { n: 0, stated: 0, actual: 0 });
    b.n += 1; b.stated += c.confidence; b.actual += SCORE[r.verdict];
    points.push({ confidence: c.confidence, outcome: SCORE[r.verdict] });
  }
  for (const b of Object.values(buckets)) {
    b.mean_stated = Math.round((b.stated / b.n) * 10) / 10;
    b.mean_actual = Math.round((1000 * b.actual) / b.n) / 10;
    b.gap = Math.round((b.mean_stated - b.mean_actual) * 10) / 10;
    delete b.stated; delete b.actual;
  }
  const brier = points.length
    ? Math.round((points.reduce((s, p) => s + (p.confidence / 100 - p.outcome) ** 2, 0) / points.length) * 1e4) / 1e4
    : null;
  const ids = new Set(commits.map((c) => c.id));
  const chIds = new Set(byKind(recs, "challenge").filter((x) => ids.has(x.commitment_id)).map((x) => x.id));
  const stance_counts = {};
  for (const r of byKind(recs, "response")) if (chIds.has(r.challenge_id)) stance_counts[r.stance] = (stance_counts[r.stance] || 0) + 1;
  return { tracked_confidence_n: commits.filter((x) => x.confidence != null).length, resolved_n: points.length, brier_score: brier, buckets, stance_counts };
}

export function graph(recs, projectId) {
  const nodes = byKind(recs, "experiment").filter((e) => e.project_id === projectId).sort(byTime("created_at")).map((e) => {
    const b = bundle(recs, e.id);
    const last = b.commitments[b.commitments.length - 1];
    let stance = null, after = null;
    if (last && last.challenges.length) {
      const resps = last.challenges[last.challenges.length - 1].responses;
      if (resps.length) { stance = resps[resps.length - 1].stance; after = resps[resps.length - 1].confidence_after; }
    }
    return {
      id: e.id, commitment_id: last ? last.id : null, title: e.title, parent: e.parent_experiment_id || null,
      confidence: last ? last.confidence : null, confidence_after: after, stance,
      challenged: !!(last && last.challenges.length), resolution: last ? last.resolution : null,
    };
  });
  return {
    nodes,
    edges: nodes.filter((n) => n.parent).map((n) => ({ from: n.parent, to: n.id })),
    awaiting_verdict: nodes.filter((n) => n.commitment_id && (!n.resolution || n.resolution.verdict === "unresolved"))
      .map((n) => ({ commitment_id: n.commitment_id, title: n.title, confidence: n.confidence })),
  };
}

// How the researcher has weighed second opinions: reasoned or not, moved or not.
export function judgment(recs, projectId) {
  const exps = new Set(byKind(recs, "experiment").filter((e) => e.project_id === projectId).map((e) => e.id));
  const commits = new Set(byKind(recs, "commitment").filter((c) => exps.has(c.experiment_id)).map((c) => c.id));
  const chs = byKind(recs, "challenge").filter((ch) => exps.has(ch.experiment_id) || commits.has(ch.commitment_id));
  const chIds = new Set(chs.map((c) => c.id));
  const latest = new Map();
  for (const w of byKind(recs, "weigh").filter((w) => chIds.has(w.challenge_id)).sort(byTime("created_at"))) latest.set(`${w.challenge_id}:${w.index}`, w);
  const ws = [...latest.values()];
  const reasoned = (w) => (w.reason || "").trim().split(/\s+/).filter(Boolean).length >= 4;
  const count = (f) => ws.filter(f).length;
  const offered = chs.reduce((n, ch) => n + ((ch.blind && ch.blind.explanations) || []).length, 0);
  // Advice from people, papers or protocols is weighed the same way, so sources can be compared.
  const advice = byKind(recs, "advice").filter((a) => exps.has(a.experiment_id));
  const sources = {};
  const tally = (src, stance, why) => {
    const t = (sources[src] ||= { weighed: 0, reasoned: 0, moved: 0, unweighed: 0 });
    if (!stance) { t.unweighed += 1; return; }
    t.weighed += 1;
    if (stance === "moves") t.moved += 1;
    if (stance === "unsure" || reasoned({ reason: why })) t.reasoned += 1;
  };
  for (const w of ws) tally("model", w.stance, w.reason);
  for (const a of advice) tally(a.source_type || "other", a.stance, a.my_reason);
  const surprises = byKind(recs, "commitment").filter((c) => exps.has(c.experiment_id) && (c.surprise || "").trim())
    .sort(byTime("locked_at")).reverse().slice(0, 8)
    .map((c) => ({ experiment_id: c.experiment_id, text: c.surprise, date: c.locked_at.slice(0, 10), title: (recs.find((r) => r._t === "experiment" && r.id === c.experiment_id) || {}).title || "" }));
  const perExp = {};
  for (const c of byKind(recs, "commitment").filter((c) => exps.has(c.experiment_id))) perExp[c.experiment_id] = (perExp[c.experiment_id] || 0) + 1;
  return {
    opinions: chs.length, possibilities: offered, weighed: ws.length,
    moved_reasoned: count((w) => w.stance === "moves" && reasoned(w)),
    moved_unreasoned: count((w) => w.stance === "moves" && !reasoned(w)),
    not_reasoned: count((w) => w.stance === "not" && reasoned(w)),
    not_unreasoned: count((w) => w.stance === "not" && !reasoned(w)),
    unsure: count((w) => w.stance === "unsure"),
    left_unweighed: Math.max(0, offered - ws.length),
    sources, surprises,
    revised_entries: Object.values(perExp).filter((n) => n > 1).length,
  };
}

// A claim with its record: every challenge, whether it was answered, and whether the researcher can answer for it.
export function claimView(recs, c) {
  const evs = byKind(recs, "claim_event").filter((e) => e.claim_id === c.id).sort((a, b) => a.seq - b.seq).map(strip);
  const answers = new Map(evs.filter((e) => e.type === "answered").map((e) => [e.answers, e]));
  const challenges = evs.filter((e) => e.type === "challenged").map((e) => ({ ...e, answer: answers.get(e.id) || null }));
  const words = String(c.my_account || "").trim().split(/\s+/).filter(Boolean).length;
  const missing = [];
  if (!(c.rests_on || []).length) missing.push("nothing linked that it rests on");
  if (words < 8) missing.push("not yet in your own words");
  if (c.basis === "relied" && !String(c.relied_on || "").trim()) missing.push("who you are relying on");
  const withdrawn = [...evs].reverse().find((e) => e.type === "withdrawn" || e.type === "restated" || (e.type === "answered" && e.outcome === "withdrawn"));
  return {
    ...strip(c), events: evs, challenges,
    open: challenges.filter((x) => !x.answer).length,
    answerable: !missing.length, missing,
    withdrawn_reason: c.status === "withdrawn" && withdrawn ? withdrawn.text : "",
  };
}

export function claimsOf(recs, filter) {
  return byKind(recs, "claim").filter(filter).sort(byTime("created_at")).map((c) => claimView(recs, c));
}

// How the researcher stands behind what they claim: answerable, relied on, withdrawn, challenges owed.
export function standing(recs, projectId) {
  const cs = claimsOf(recs, (c) => c.project_id === projectId);
  const live = cs.filter((c) => c.status !== "withdrawn");
  const chs = cs.flatMap((c) => c.challenges);
  const owed = cs.flatMap((c) => c.challenges.filter((x) => !x.answer).map((x) => ({ claim_id: c.id, claim: c.text, experiment_id: c.experiment_id, by: x.by_name || x.by_type, by_type: x.by_type, date: x.created_at.slice(0, 10), text: x.text })));
  return {
    claims: live.length, answerable: live.filter((c) => c.answerable).length,
    relied: live.filter((c) => c.basis === "relied").length,
    agent_unexplained: live.filter((c) => c.basis === "agent" && c.missing.includes("not yet in your own words")).length,
    withdrawn: cs.length - live.length,
    revised: cs.filter((c) => c.events.some((e) => e.type === "revised" || (e.type === "answered" && e.outcome === "revised"))).length,
    challenges: chs.length, answered: chs.filter((x) => x.answer).length,
    from_people: chs.filter((x) => x.by_type === "colleague" || x.by_type === "reviewer").length,
    from_agent: chs.filter((x) => x.by_type === "agent").length,
    owed,
  };
}

// ---------- decision map: runs as a tree, with claims and open questions placed on them ----------

const VERDICTS = new Set(["held", "partly", "overturned"]);

// Which run a rests_on item came from, given the runs as /projects/{pid}/experiments returns them.
function runOfEvidence(experiments, r) {
  const has = (list, f = "id") => (list || []).some((x) => String(x[f]) === String(r.id));
  const hit = (e) => ({
    note: () => has(e.notes), dataset: () => has(e.datasets), figure: () => has(e.figures),
    reading: () => has(e.commitments), advice: () => has(e.advice), paper: () => has(e.papers, "zotero_key"),
  }[r.k] || (() => false))();
  return experiments.filter(hit).map((e) => e.id);
}

// The decision map, built in the page from the existing routes: experiments (with parent links,
// folders and readings), folders, claims and questions. "Ended" is derived: an outcome and no
// child runs. A question no live claim answers sits at the root.
export function decisionMap({ experiments = [], folders = [], claims = [], questions = [] }, hereId = null) {
  const folderName = new Map(folders.map((f) => [f.id, f.name]));
  const ids = new Set(experiments.map((e) => e.id));
  const sorted = [...experiments].sort(byTime("created_at"));
  const kids = new Map(sorted.map((e) => [e.id, []]));
  for (const e of sorted) if (e.parent_experiment_id && ids.has(e.parent_experiment_id)) kids.get(e.parent_experiment_id).push(e.id);
  const latest = (e) => [e.created_at, ...(e.notes || []).map((n) => n.created_at), ...(e.commitments || []).map((c) => c.locked_at)]
    .filter(Boolean).sort().pop() || "";
  const runs = sorted.map((e) => {
    const last = (e.commitments || [])[(e.commitments || []).length - 1];
    const v = last && last.resolution ? last.resolution.verdict : null;
    const verdict = VERDICTS.has(v) ? v : null;
    const children = kids.get(e.id);
    return {
      id: e.id, title: e.title, date: String(e.created_at || "").slice(0, 10), last: latest(e),
      parent: e.parent_experiment_id && ids.has(e.parent_experiment_id) ? e.parent_experiment_id : null,
      folder_id: e.folder_id || null, folder: e.folder_id ? folderName.get(e.folder_id) || "" : "",
      verdict, read: !!last, children, ended: !!verdict && !children.length, claims: [], questions: [],
    };
  });
  const byId = new Map(runs.map((r) => [r.id, r]));

  const live = claims.filter((c) => c.status !== "withdrawn").sort(byTime("created_at"));
  const placed = live.map((c, i) => {
    const on = c.experiment_id && byId.has(c.experiment_id) ? [c.experiment_id]
      : [...new Set((c.rests_on || []).flatMap((r) => runOfEvidence(experiments, r)))];
    return { id: c.id, n: i + 1, text: c.text, basis: ["own", "relied", "agent"].includes(c.basis) ? c.basis : "own", relied_on: c.relied_on || "", question_id: c.question_id || null, runs: on };
  });
  for (const c of placed) for (const r of c.runs) byId.get(r).claims.push(c.n);

  const openQs = questions.filter((q) => ["open", "pursuing"].includes(q.status || "open")).sort(byTime("created_at"));
  const qs = openQs.map((q, i) => {
    const on = [...new Set(placed.filter((c) => c.question_id === q.id).flatMap((c) => c.runs))];
    return { id: q.id, n: i + 1, text: q.text, status: q.status || "open", runs: on, root: !on.length };
  });
  for (const q of qs) for (const r of q.runs) byId.get(r).questions.push(q.n);

  // Folder pieces: runs in one folder that form one connected branch. A folder whose runs are
  // not connected gives one piece per branch, each with the folder's name.
  // A run's piece is its highest ancestor reached through parents in the same folder. Walking up
  // the links keeps this right whatever order the runs were created in.
  const pieceOf = new Map();
  for (const r of runs) {
    let top = r;
    const seen = new Set([r.id]);
    for (let p = top.parent && byId.get(top.parent); p && p.folder_id === r.folder_id && !seen.has(p.id); p = top.parent && byId.get(top.parent)) {
      seen.add(p.id); top = p;
    }
    pieceOf.set(r.id, top.id);
  }
  const pieces = runs.filter((r) => pieceOf.get(r.id) === r.id).map((r) => ({
    id: r.id, folder_id: r.folder_id, name: r.folder_id ? r.folder : "No folder",
    parent: r.parent ? pieceOf.get(r.parent) : null, runs: runs.filter((x) => pieceOf.get(x.id) === r.id).map((x) => x.id),
  }));
  for (const p of pieces) {
    const rs = p.runs.map((id) => byId.get(id));
    p.verdicts = rs.map((x) => x.verdict);
    p.ended = rs.every((x) => x.ended || x.children.some((k) => pieceOf.get(k) !== p.id));
    p.from = rs[0].date; p.to = rs[rs.length - 1].date;
  }

  const here = hereId && byId.has(hereId) ? hereId
    : runs.length ? [...runs].sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : b.id - a.id))[0].id : null;
  return { runs, claims: placed, questions: qs, pieces, piece_of: Object.fromEntries(pieceOf), here };
}

// A tidy tree for a forest of {id, parent}: leaves take the next column in order, a parent sits
// centred over its first and last child. Returns {pos: {id: {x, y}}, width, depth} in grid units.
export function layoutTree(items) {
  const kids = new Map(items.map((i) => [i.id, []]));
  const roots = [];
  for (const i of items) (i.parent != null && kids.has(i.parent) ? kids.get(i.parent) : roots).push(i.id);
  const pos = {};
  let next = 0, depth = 0;
  const place = (id, y) => {
    depth = Math.max(depth, y);
    const ks = kids.get(id);
    if (!ks.length) { pos[id] = { x: next++, y }; return; }
    for (const k of ks) place(k, y + 1);
    pos[id] = { x: (pos[ks[0]].x + pos[ks[ks.length - 1]].x) / 2, y };
  };
  for (const r of roots) place(r, 0);
  return { pos, width: next, depth: items.length ? depth + 1 : 0 };
}
