// The protocols library: each protocol kept once, with its versions, notes on its steps,
// and where runs of it drifted from what is written. Nothing here calls a model.
import { TEMPLATES } from "./templates.js";

// ---------- pure helpers, exported for tests ----------

const clean = (s) => String(s ?? "").trim();
export const norm = (s) => clean(s).toLowerCase().replace(/\s+/g, " ");
const byTime = (a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id - b.id);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayLabel = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : "";
};

// One item per line. Numbering or bullets at the start are dropped; "1.5 mL" is left alone.
const LEAD = /^(?:step\s*\d+\s*[.):-]?\s+|\d+[.)]\s+|[-*•·]\s+)/i;
export function toLines(v) {
  const arr = Array.isArray(v) ? v : String(v ?? "").split(/\r?\n/);
  return arr.map((s) => clean(s).replace(/\s*[\r\n]+\s*/g, " ").replace(LEAD, "").trim()).filter(Boolean).slice(0, 500).map((s) => s.slice(0, 4000));
}

function lcs(a, b, eq) {
  const n = a.length, m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = eq(a[i], b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push(["same", i++, j++]); }
    else if (L[i + 1][j] >= L[i][j + 1]) ops.push(["removed", i++, null]);
    else ops.push(["added", null, j++]);
  }
  while (i < n) ops.push(["removed", i++, null]);
  while (j < m) ops.push(["added", null, j++]);
  return ops;
}

const words = (s) => new Set(norm(s).split(/[^a-z0-9.%µ]+/i).filter(Boolean));
function likeness(x, y) {
  const a = words(x), b = words(y);
  if (!a.size && !b.size) return 1;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return (2 * both) / (a.size + b.size);
}

// Word by word, for a step that was reworded.
export function diffWords(a, b) {
  const ta = String(a).split(/(\s+)/).filter(Boolean), tb = String(b).split(/(\s+)/).filter(Boolean);
  const out = [];
  const push = (type, text) => { const last = out[out.length - 1]; if (last && last[0] === type) last[1] += text; else out.push([type, text]); };
  for (const [type, i, j] of lcs(ta, tb, (x, y) => x === y)) push(type, type === "added" ? tb[j] : ta[i]);
  return out;
}

// Lines that match are the same; a removed line and an added line in the same gap that share
// most of their words are one changed line. Deterministic: the same input always gives the same rows.
export function diffLines(a, b) {
  a = a || []; b = b || [];
  const ops = lcs(a, b, (x, y) => norm(x) === norm(y));
  const rows = [];
  const flush = (gap) => {
    const rem = gap.filter((o) => o[0] === "removed"), add = gap.filter((o) => o[0] === "added");
    const partner = new Map();
    let from = 0;
    for (const r of rem) {
      for (let k = from; k < add.length; k++) {
        if (likeness(a[r[1]], b[add[k][2]]) >= 0.4) { partner.set(r, k); from = k + 1; break; }
      }
    }
    let next = 0;
    for (const r of rem) {
      if (!partner.has(r)) { rows.push({ type: "removed", a: r[1], b: null, old: a[r[1]], new: null }); continue; }
      const k = partner.get(r);
      for (; next < k; next++) rows.push({ type: "added", a: null, b: add[next][2], old: null, new: b[add[next][2]] });
      next = k + 1;
      const o = a[r[1]], n = b[add[k][2]];
      rows.push({ type: "changed", a: r[1], b: add[k][2], old: o, new: n, words: diffWords(o, n) });
    }
    for (; next < add.length; next++) rows.push({ type: "added", a: null, b: add[next][2], old: null, new: b[add[next][2]] });
  };
  let gap = [];
  for (const op of ops) {
    if (op[0] === "same") {
      if (gap.length) { flush(gap); gap = []; }
      rows.push({ type: "same", a: op[1], b: op[2], old: a[op[1]], new: b[op[2]] });
    } else gap.push(op);
  }
  if (gap.length) flush(gap);
  return rows;
}

// Where each line of a lands in b, following reworded lines; null when it was removed.
export function align(a, b) {
  const map = (a || []).map(() => null);
  for (const r of diffLines(a, b)) if (r.a != null && r.b != null) map[r.a] = r.b;
  return map;
}

// The step a piece of text refers to: the hinted position if it still reads the same, else the nearest line that does.
function locate(steps, text, hint) {
  const t = norm(text);
  if (hint != null && hint >= 0 && hint < steps.length && norm(steps[hint]) === t) return hint;
  let best = null;
  steps.forEach((s, i) => { if (norm(s) === t && (best == null || Math.abs(i - (hint ?? 0)) < Math.abs(best - (hint ?? 0)))) best = i; });
  return best;
}

export function toMarkdown(p) {
  const v = (p.versions || []).find((x) => x.version === p.version);
  const out = [`# ${p.name}`, ""];
  if (p.summary) out.push(p.summary, "");
  out.push(`Version ${p.version}${v && v.at ? `, ${dayLabel(v.at)}` : ""}${p.category ? `. Category: ${p.category}` : ""}.`, "");
  if ((p.materials || []).length) out.push("## Materials", "", ...p.materials.map((m) => `- ${m}`), "");
  if (clean(p.safety)) out.push("## Safety and hazards", "", clean(p.safety), "");
  out.push("## Steps", "", ...(p.steps || []).map((s, i) => `${i + 1}. ${s}`), "");
  return out.join("\n");
}

// Reads back what toMarkdown wrote, so a protocol pasted from an email comes in whole.
export function parseText(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = { name: "", summary: "", category: "", materials: [], safety: "", steps: [] };
  let sect = "head";
  const head = [], safety = [];
  for (const raw of lines) {
    const line = raw.trim();
    const h1 = /^#\s+(.+)$/.exec(line), h2 = /^#{2,}\s+(.+)$/.exec(line);
    if (h1 && !out.name) { out.name = h1[1].trim(); continue; }
    if (h2) {
      const t = h2[1].toLowerCase();
      sect = /material|reagent|equipment/.test(t) ? "materials" : /safety|hazard|risk|ppe/.test(t) ? "safety" : /step|method|procedure|protocol/.test(t) ? "steps" : "other";
      continue;
    }
    if (sect === "head") {
      const ver = /^version\s+(\d+)\b.*?(?:category:\s*(.+?))?\.?$/i.exec(line);
      if (ver) { out.version = Number(ver[1]); if (ver[2]) out.category = ver[2].trim(); continue; }
      if (line) head.push(line);
    } else if (sect === "materials") out.materials.push(...toLines(line));
    else if (sect === "safety") safety.push(raw.trimEnd());
    else if (sect === "steps") out.steps.push(...toLines(line));
  }
  if (!out.name && head.length) out.name = head.shift();
  out.summary = head.join(" ");
  out.safety = safety.join("\n").trim();
  return out;
}

// ---------- routes ----------

export function register(h) {
  const { route, all, get, need, ins, upd, del, now, fail } = h;
  const snap = (p, v) => (p.versions || []).find((x) => x.version === Number(v)) || null;
  const stepsAt = (p, v) => (snap(p, v) || p).steps || [];

  // One pass over the notebook: the runs of each protocol, their protocol lines, and what was written on each line.
  function index() {
    const runs = new Map(), notes = new Map(), anns = new Map();
    const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
    for (const e of all("experiment")) if (e.protocol_id != null) push(runs, Number(e.protocol_id), e);
    const runIds = new Set([...runs.values()].flat().map((e) => e.id));
    const noteIds = new Set();
    for (const n of all("note")) if (n.source === "protocol" && !n.removed_at && runIds.has(n.experiment_id)) { push(notes, n.experiment_id, n); noteIds.add(n.id); }
    for (const s of all("step_note")) if (noteIds.has(s.note_id)) push(anns, s.note_id, s);
    for (const m of [runs, notes, anns]) for (const v of m.values()) v.sort(byTime);
    return { runsOf: (id) => runs.get(id) || [], linesOf: (eid) => notes.get(eid) || [], annsOf: (nid) => anns.get(nid) || [] };
  }

  function analyse(p, idx) {
    const cache = new Map();
    const toCur = (v) => {
      if (!cache.has(v)) cache.set(v, snap(p, v) ? align(snap(p, v).steps, p.steps) : p.steps.map((_, i) => i));
      return cache.get(v);
    };
    const info = p.steps.map(() => ({ notes: [], drift: { of: 0, runs: 0, items: [], earlier: [] } }));
    const loose_notes = [], loose_drift = [];

    for (const n of all("protocol_note").filter((x) => x.protocol_id === p.id).sort(byTime)) {
      const i = locate(stepsAt(p, n.version), n.step_text, n.step_index);
      const j = i == null ? null : toCur(n.version)[i];
      const out = { id: n.id, body: n.body, created_at: n.created_at, version: n.version };
      if (j == null) loose_notes.push({ ...out, step_text: n.step_text });
      else info[j].notes.push(norm(p.steps[j]) === norm(n.step_text) ? out : { ...out, was: n.step_text });
    }

    const raw = info.map(() => []);
    const runs = [];
    for (const e of idx.runsOf(p.id)) {
      const v = Number(e.protocol_version) || p.version;
      const steps = stepsAt(p, v), map = toCur(v);
      map.forEach((j, i) => { if (j != null && norm(steps[i]) === norm(p.steps[j])) info[j].drift.of++; });
      let devs = 0;
      idx.linesOf(e.id).forEach((n, k) => {
        const anns = idx.annsOf(n.id);
        if (!anns.length) return;
        const i = locate(steps, n.body, k);
        const j = i == null ? null : map[i];
        for (const a of anns) {
          devs++;
          const item = { body: a.body, at: a.created_at, run: { id: e.id, title: e.title, date: e.created_at } };
          if (j == null) loose_drift.push({ ...item, step_text: n.body });
          else raw[j].push({ ...item, current: norm(n.body) === norm(p.steps[j]) });
        }
      });
      runs.push({ id: e.id, title: e.title, created_at: e.created_at, version: v, folder_id: e.folder_id || null, deviations: devs, older: v < p.version });
    }

    // The same thing done differently in several runs reads as one line: "in 3 runs: did 5 min not 10".
    const group = (items) => {
      const g = new Map();
      for (const it of items) {
        const k = norm(it.body);
        if (!g.has(k)) g.set(k, { body: it.body, runs: [], last: "" });
        const x = g.get(k);
        if (!x.runs.some((r) => r.id === it.run.id)) x.runs.push(it.run);
        if (it.at > x.last) x.last = it.at;
      }
      return [...g.values()].map((x) => ({ body: x.body, count: x.runs.length, runs: x.runs, last: x.last }))
        .sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
    };
    info.forEach((s, j) => {
      const cur = raw[j].filter((x) => x.current), old = raw[j].filter((x) => !x.current);
      s.drift.items = group(cur);
      s.drift.earlier = group(old);
      s.drift.runs = new Set(cur.map((x) => x.run.id)).size;
    });
    return { step_info: info, loose_notes, loose_drift, runs: runs.reverse() };
  }

  function view(p) {
    p = get("protocol", p.id) || p;
    const cur = snap(p, p.version) || {};
    return {
      id: p.id, project_id: p.project_id, name: p.name, summary: p.summary || "", category: p.category || "",
      steps: p.steps || [], materials: p.materials || [], safety: p.safety || "",
      version: p.version, version_note: cur.note || "", version_at: cur.at || p.updated_at || p.created_at,
      created_at: p.created_at, updated_at: p.updated_at || p.created_at, archived: !!p.archived, origin: p.origin || null,
      versions: (p.versions || []).map((v) => ({ version: v.version, note: v.note, at: v.at, step_count: (v.steps || []).length })),
      ...analyse(p, index()),
    };
  }

  function list(pid, withArchived) {
    const idx = index();
    return all("protocol").filter((p) => p.project_id === Number(pid) && (withArchived || !p.archived))
      .sort((a, b) => (a.category || "").localeCompare(b.category || "") || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map((p) => {
        const a = analyse(p, idx);
        return {
          id: p.id, name: p.name, summary: p.summary || "", category: p.category || "", version: p.version,
          updated_at: p.updated_at || p.created_at, archived: !!p.archived, steps: p.steps || [], materials: p.materials || [],
          run_count: a.runs.length, last_run_at: a.runs.length ? a.runs[0].created_at : null,
          drift_steps: a.step_info.filter((s) => s.drift.items.length).length,
          note_count: a.step_info.reduce((n, s) => n + s.notes.length, 0),
        };
      });
  }

  const content = (b, base = {}) => ({
    steps: "steps" in b ? toLines(b.steps) : base.steps || [],
    materials: "materials" in b ? toLines(b.materials) : base.materials || [],
    safety: "safety" in b ? clean(b.safety).slice(0, 8000) : base.safety || "",
  });
  const meta = (b, base = {}) => ({
    name: "name" in b ? clean(b.name).slice(0, 200) : base.name || "",
    summary: "summary" in b ? clean(b.summary).slice(0, 1000) : base.summary || "",
    category: "category" in b ? clean(b.category).slice(0, 80) : base.category || "",
  });
  const sameList = (x, y) => x.length === y.length && x.every((s, i) => s === y[i]);
  const freeName = (pid, name) => {
    const taken = new Set(all("protocol").filter((p) => p.project_id === Number(pid)).map((p) => norm(p.name)));
    if (!taken.has(norm(name))) return name;
    for (let n = 2; ; n++) if (!taken.has(norm(`${name} (${n})`))) return `${name} (${n})`;
  };

  async function create(pid, m, c, { note, origin, versions } = {}) {
    need("project", pid, "project");
    if (!m.name) fail("Name the protocol.");
    const at = now();
    const vs = versions && versions.length ? versions : [{ version: 1, name: m.name, ...c, note: note || "First written down", at }];
    const version = vs[vs.length - 1].version;
    const p = await ins("protocol", { project_id: Number(pid), ...m, ...c, version, versions: vs, archived: false, origin: origin || { kind: "new" }, updated_at: at });
    return view(p);
  }

  route("GET", "/projects/{pid}/protocols", ({ pid }, _, q) => list(pid, q.get("include_archived") === "true"));

  route("POST", "/projects/{pid}/protocols", ({ pid }, b) => create(pid, meta(b), content(b), { note: clean(b.note) }));

  route("GET", "/protocols/{id}", ({ id }) => view(need("protocol", id, "protocol")));

  // Steps, materials and safety are the protocol: changing them makes a new version and says why.
  // The name, summary and category only file it, so they change in place.
  route("PUT", "/protocols/{id}", async ({ id }, b) => {
    const p = need("protocol", id, "protocol");
    const m = meta(b, p), c = content(b, p);
    if (!m.name) fail("Name the protocol.");
    const changed = !sameList(c.steps, p.steps || []) || !sameList(c.materials, p.materials || []) || c.safety !== (p.safety || "");
    const renamed = m.name !== p.name || m.summary !== (p.summary || "") || m.category !== (p.category || "");
    if (!changed && !renamed) fail("Nothing has changed.");
    const at = now();
    if (changed) {
      const note = clean(b.note).slice(0, 300);
      if (!note) fail("Say in a line what changed, so the history makes sense later.");
      const version = p.version + 1;
      await upd(p, { ...m, ...c, version, versions: [...(p.versions || []), { version, name: m.name, ...c, note, at }], updated_at: at });
    } else await upd(p, { ...m, updated_at: at });
    return view(p);
  });

  route("PUT", "/protocols/{id}/archive", async ({ id }, b) => {
    const p = need("protocol", id, "protocol");
    await upd(p, { archived: !!b.archived, updated_at: now() });
    return view(p);
  });

  route("DELETE", "/protocols/{id}", async ({ id }) => {
    const p = need("protocol", id, "protocol");
    if (index().runsOf(p.id).length) fail("Runs were made from this protocol. Archive it instead, so they keep their link.");
    for (const n of all("protocol_note").filter((x) => x.protocol_id === p.id)) await del(n);
    await del(p);
    return list(p.project_id, true);
  });

  route("GET", "/protocols/{id}/diff", ({ id }, _, q) => {
    const p = need("protocol", id, "protocol");
    const to = snap(p, q.get("to") || p.version) || fail("No such version");
    const before = (p.versions || []).filter((v) => v.version < to.version).pop() || to;
    const from = (q.get("from") ? snap(p, q.get("from")) : before) || fail("No such version");
    const steps = diffLines(from.steps, to.steps), materials = diffLines(from.materials || [], to.materials || []);
    const count = (t) => steps.filter((r) => r.type === t).length;
    return {
      from: { version: from.version, note: from.note, at: from.at }, to: { version: to.version, note: to.note, at: to.at },
      steps, materials,
      safety: { changed: clean(from.safety) !== clean(to.safety), old: from.safety || "", new: to.safety || "" },
      name: { changed: (from.name || p.name) !== (to.name || p.name), old: from.name || p.name, new: to.name || p.name },
      counts: { added: count("added"), removed: count("removed"), changed: count("changed") },
    };
  });

  route("POST", "/protocols/{id}/notes", async ({ id }, b) => {
    const p = need("protocol", id, "protocol");
    const i = Number(b.step_index);
    if (!Number.isInteger(i) || i < 0 || i >= p.steps.length) fail("That step is not in the protocol.");
    const body = clean(b.body).slice(0, 4000);
    if (!body) fail("Nothing written.");
    await ins("protocol_note", { protocol_id: p.id, step_index: i, step_text: p.steps[i], version: p.version, body });
    return view(p);
  });

  route("DELETE", "/protocol_notes/{id}", async ({ id }) => {
    const n = need("protocol_note", id, "note");
    await del(n);
    return view(need("protocol", n.protocol_id, "protocol"));
  });

  // A run is a notebook entry made from the current version, filed with earlier runs of the same protocol.
  route("POST", "/protocols/{id}/runs", async ({ id }, b) => {
    const p = need("protocol", id, "protocol");
    if (p.archived) fail("This protocol is archived. Restore it to run it.");
    if (!(p.steps || []).length) fail("Write the steps before starting a run.");
    const pid = p.project_id;
    // With the earlier runs, even after a rename; else the folder named after it.
    const prev = index().runsOf(p.id).filter((e) => e.folder_id && get("folder", e.folder_id)).pop();
    let folder = prev ? get("folder", prev.folder_id) : all("folder").find((f) => f.project_id === pid && norm(f.name) === norm(p.name));
    const made = !folder;
    if (!folder) folder = await ins("folder", { project_id: pid, name: p.name });
    const e = await ins("experiment", {
      project_id: pid, parent_experiment_id: null, folder_id: folder.id,
      title: clean(b.title).slice(0, 300) || `${p.name}, ${dayLabel(now())}`,
      mode: "notebook", question: clean(b.question), context: { protocol: `${p.name}, version ${p.version}` },
      protocol_id: p.id, protocol_version: p.version,
    });
    for (const step of p.steps) await ins("note", { experiment_id: e.id, body: step, source: "protocol", recording_id: null });
    return { experiment_id: e.id, folder_id: folder.id, folder_name: folder.name, folder_created: made, experiment: h.exp(e.id) };
  });

  route("GET", "/protocols/{id}/markdown", ({ id }) => {
    const p = need("protocol", id, "protocol");
    return { markdown: toMarkdown(p), filename: `${slug(p.name)}-v${p.version}.md` };
  });

  route("GET", "/protocols/{id}/export", ({ id }) => {
    const p = need("protocol", id, "protocol");
    return {
      benchcraft_protocol: 1, exported_at: now(), filename: `${slug(p.name)}-v${p.version}.json`,
      name: p.name, summary: p.summary || "", category: p.category || "", version: p.version,
      steps: p.steps, materials: p.materials || [], safety: p.safety || "",
      versions: (p.versions || []).map((v) => ({ version: v.version, name: v.name || p.name, steps: v.steps || [], materials: v.materials || [], safety: v.safety || "", note: v.note || "", at: v.at || "" })),
    };
  });

  // Takes an export, the same thing as text, or the text from Copy as text.
  route("POST", "/projects/{pid}/protocols/import", async ({ pid }, b) => {
    let d = b.data;
    if (typeof d === "string") {
      const t = d.trim();
      if (!t) fail("Paste a protocol or choose a file first.");
      try { d = JSON.parse(t); } catch { d = parseText(t); }
    }
    if (!d || typeof d !== "object" || Array.isArray(d)) fail("That does not look like a protocol.");
    const m = meta(d), c = content(d);
    if (!m.name) fail("That has no name, so it does not look like a protocol.");
    if (!c.steps.length) fail("That protocol has no steps.");
    m.name = freeName(pid, m.name);
    const vs = (Array.isArray(d.versions) ? d.versions : [])
      .filter((v) => v && Number.isInteger(Number(v.version)) && Number(v.version) > 0 && (Array.isArray(v.steps) || typeof v.steps === "string"))
      .map((v) => ({ version: Number(v.version), name: clean(v.name) || m.name, ...content(v), note: clean(v.note).slice(0, 300) || "", at: clean(v.at) || now() }))
      .sort((x, y) => x.version - y.version)
      .filter((v, i, arr) => !i || arr[i - 1].version !== v.version);
    const top = Math.max(Number(d.version) || 1, vs.length ? vs[vs.length - 1].version : 0);
    const last = vs[vs.length - 1];
    if (!last || !sameList(last.steps, c.steps) || !sameList(last.materials, c.materials) || last.safety !== c.safety) {
      vs.push({ version: last ? Math.max(top, last.version + 1) : top, name: m.name, ...c, note: "Imported", at: now() });
    }
    return create(pid, m, c, { origin: { kind: "import", version: Number(d.version) || null, at: now() }, versions: vs });
  });

  // Protocols already written into entries: one per series (folder), from its latest run, so nobody retypes them.
  const fromRuns = (pid) => {
    const exps = all("experiment").filter((e) => e.project_id === Number(pid) && e.protocol_id == null);
    const steps = new Map();
    for (const n of all("note")) if (n.source === "protocol" && !n.removed_at) { if (!steps.has(n.experiment_id)) steps.set(n.experiment_id, []); steps.get(n.experiment_id).push(n); }
    const series = new Map();
    for (const e of exps.filter((x) => steps.has(x.id))) { const k = e.folder_id ? `f${e.folder_id}` : `e${e.id}`; if (!series.has(k)) series.set(k, []); series.get(k).push(e); }
    return [...series.entries()].map(([k, runs]) => {
      runs.sort(byTime);
      const last = runs[runs.length - 1];
      const folder = last.folder_id ? get("folder", last.folder_id) : null;
      return { key: `r:${k}`, name: folder ? folder.name : last.title, who: `From ${runs.length} run${runs.length === 1 ? "" : "s"} in your notebook, as last written in ${last.title}.`,
        steps: steps.get(last.id).sort(byTime).map((n) => n.body), caution: "", runs: runs.map((e) => e.id) };
    });
  };
  const starters = (pid) => [
    ...(pid != null ? fromRuns(pid) : []),
    ...TEMPLATES.filter((t) => (t.protocol || []).length).map((t) => ({ key: `t:${t.id}`, name: t.name, who: t.who || "", steps: t.protocol, caution: t.caution || "" })),
    ...all("user_template").filter((t) => (t.protocol || []).length).map((t) => ({ key: `u:${t.id}`, name: t.name, who: t.who || "", steps: t.protocol, caution: t.caution || "" })),
  ];
  const fromStarter = (pid, key) => all("protocol").find((p) => p.project_id === Number(pid) && p.origin && p.origin.key === key && !p.archived);

  route("GET", "/projects/{pid}/protocols/starters", ({ pid }) => starters(pid).map((s) => ({
    key: s.key, name: s.name, who: s.who, step_count: s.steps.length, in_library: !!fromStarter(pid, s.key), from_runs: !!s.runs,
  })));

  route("POST", "/projects/{pid}/protocols/starters", async ({ pid }, b) => {
    const s = starters(pid).find((x) => x.key === b.key) || fail("No such starter");
    const have = fromStarter(pid, s.key);
    if (have) fail(`Already in your library as ${have.name}.`);
    const out = await create(pid, { name: freeName(pid, s.name), summary: s.runs ? "" : clean(s.who), category: "" }, content({ steps: s.steps, materials: [], safety: s.caution }),
      { note: s.runs ? "Gathered from runs already in the notebook" : "Copied from a starter", origin: { kind: "starter", key: s.key } });
    if (!s.runs) return out;
    // The runs it came from become runs of this protocol, so their deviations show on its steps straight away.
    for (const id of s.runs) { const e = get("experiment", id); if (e && e.protocol_id == null) await upd(e, { protocol_id: out.id, protocol_version: 1 }); }
    return view(need("protocol", out.id, "protocol"));
  });
}

const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "protocol";
