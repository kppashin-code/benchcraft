// The routes from benchcraft/app.py, answered inside the page against the researcher's own storage.
import { openStore } from "./store.js";
import * as platform from "./platform.js";
import { seal, verify, ledgerOf } from "./chain.js";
import { bundle, stage, experimentText, folderHistory, calibration, graph, judgment, byKind, claimsOf, claimView, standing } from "./cycle.js";
import * as P from "./prompts.js";
import * as calc from "./calc.js";
import { TEMPLATES, byId as templateById } from "./templates.js";
import * as datafiles from "./datafiles.js";
import { suggestQuery } from "./literature.js";
import { findUses } from "./usage.js";
import { weekOf, inWeek, localDay } from "./week.js";

let store = null;
let recs = [];
let meta = {};
let lastId = 0;
const listeners = new Set();

const now = () => new Date().toISOString().slice(0, 19) + "+00:00";
// Numeric ids keep the original interface's +id conversions working.
const nextId = () => { lastId = Math.max(lastId + 1, Date.now() * 1000); return lastId; };

class HttpError extends Error {}
const fail = (msg) => { throw new HttpError(msg); };

const all = (kind) => byKind(recs, kind);
const get = (kind, id) => recs.find((r) => r._t === kind && r.id === Number(id)) || null;
const need = (kind, id, what) => get(kind, id) || fail(`No such ${what || kind}`);

async function ins(kind, fields) {
  const rec = { created_at: now(), ...fields, _t: kind, id: nextId() };
  await store.put(rec);
  return rec;
}
async function insChained(kind, fields) {
  const rec = await seal({ ...fields, _t: kind, id: nextId() }, ledgerOf(recs));
  await store.put(rec);
  return rec;
}
const upd = (rec, fields) => store.patch({ ...rec, ...fields });
const del = (rec) => store.remove(rec);
// Removals leave a line in the entry's history.
const LOGGED = { ink_note: "handwritten note", highlight: "highlight", figure: "figure", dataset: "data file", advice: "advice", step_note: "step annotation", experiment_paper: "attached paper", recording: "voice memo" };
async function delLogged(rec, experimentId, detail) {
  await store.remove(rec);
  if (experimentId) await ins("event", { experiment_id: experimentId, what: `removed ${LOGGED[rec._t] || rec._t}`, detail: String(detail || "").slice(0, 300) });
}
const exp = (id) => bundle(recs, Number(id));

export function onChange(fn) { listeners.add(fn); }
export const status = () => meta;
export const chainCheck = () => verify(recs);

let initP = null;
export function init() {
  return (initP ||= (async () => {
    let ready;
    const isReady = new Promise((r) => { ready = r; });
    store = await openStore((r, m) => {
      recs = r; meta = m;
      if (m.ready) ready();
      for (const fn of listeners) fn(m);
    });
    await Promise.race([isReady, new Promise((r) => setTimeout(r, 8000))]);
  })());
}

// ---------- model calls, through the source chosen under Settings, AI ----------

// Messages name the source that was asked (Claude, ChatGPT or OpenAI), not always Claude.
const SAMPLE_ERRORS = {
  bad_key: () => "That API key was rejected. Check it under Settings, AI, then try again.",
  offline: () => "Could not reach the Benchcraft server. Check it is running, then try again.",
  sampling_disabled: (who) => `${who} is not available for this account.`,
  rate_limited: (who) => `${who} is busy or your usage limit was reached. Wait a moment and try again.`,
  refused: () => "The model declined to answer this request. Nothing was saved. Rephrase and try again.",
  invalid_json: () => "The answer could not be read as structured output. Nothing was saved. Try again.",
  session_expired: (who) => `Sign in to ${who} again under Settings, AI, then retry.`,
  prompt_too_large: () => "This is too much to send at once. Nothing was saved.",
};

async function ask(input, { json = true, check = null } = {}) {
  if (platform.ON_SERVER && !platform.modelLinked()) fail("The model chosen under Settings, AI is unlinked or has no key. Link it again there.");
  const sample = await platform.use("sample");
  if (!sample) fail("This needs Claude or ChatGPT, and no model is set up here. Choose one under Settings, AI; everything else works without one.");
  try {
    if (!json) return (await sample(input, { modelTier: "complex" })).text;
    const out = await sample.json(input, { modelTier: "complex" });
    const bad = check ? check(out) : "";
    if (bad) fail(`The answer came back incomplete (${bad}). Nothing was saved. Try again.`);
    return out;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const known = SAMPLE_ERRORS[e.code];
    fail((known && known(platform.aiLabel())) || e.detail || `The model call failed (${e.code || e.message}). Nothing was saved.`);
  }
}

// ---------- files, kept by the Benchcraft server ----------

async function assetsApi() {
  const a = await platform.use("assets");
  if (!a) fail("Files can only be stored when Benchcraft is running on its server.");
  return a;
}
async function putFile(file) {
  const a = await assetsApi();
  try { return await a.upload(file); } catch (e) { fail(`Could not store that file (${e.code || e.message}).`); }
}
async function dropFile(id) {
  if (!id) return;
  try { const a = await platform.use("assets"); if (a) await a.delete(id); } catch { /* already gone */ }
}
export const figureUrl = (f) => (f && f.asset_id ? "/_blob/" + f.asset_id : "");
export const fileUrl = (rec) => (rec && rec.asset_id ? "/_blob/" + rec.asset_id : "");

export async function download(rec) {
  const d = await platform.use("downloads");
  if (!d) fail("Downloads are not available here.");
  const blob = await (await fetch(fileUrl(rec))).blob();
  await d.save({ filename: rec.filename, data: blob });
}

// ---------- pdf text, through pdf.js loaded by the page ----------

async function pdfText(blob, maxPages = 200) {
  const lib = window.pdfjsLib;
  if (!lib) fail("The PDF reader did not load.");
  const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    pages.push(tc.items.map((it) => it.str).join(" "));
  }
  const info = (await doc.getMetadata().catch(() => ({}))).info || {};
  return { pages, info };
}

const cleanText = (t) => t.replace(/ﬁ/g, "fi").replace(/ﬂ/g, "fl").replace(/[ \t]{2,}/g, " ");

// ---------- shared helpers ported from app.py ----------

function reagentStatus(r) {
  if (r.amount_left != null && r.amount_left <= 0) return "out";
  if (r.amount_left != null && r.low_at != null && r.amount_left <= r.low_at) return "low";
  return "ok";
}

function reagentBundle(id) {
  const r = get("reagent", id);
  if (!r) return null;
  const reagents = new Map(all("reagent").map((x) => [x.id, x]));
  const exps = new Map(all("experiment").map((x) => [x.id, x]));
  return {
    ...r, status: reagentStatus(r),
    components: all("reagent_component").filter((c) => c.reagent_id === r.id).sort((a, b) => a.position - b.position || a.id - b.id)
      .map((c) => ({ ...c, source_name: reagents.get(c.source_reagent_id)?.name ?? null, source_lot: reagents.get(c.source_reagent_id)?.lot ?? null })),
    uses: all("reagent_use").filter((u) => u.reagent_id === r.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .map((u) => ({ ...u, experiment_title: exps.get(u.experiment_id)?.title ?? null })),
    used_in: [...new Map(all("reagent_component").filter((c) => c.source_reagent_id === r.id)
      .map((c) => [c.reagent_id, { reagent_id: c.reagent_id, name: reagents.get(c.reagent_id)?.name }])).values()].filter((x) => x.name),
  };
}

function listReagents(pid, includeArchived = false) {
  return all("reagent").filter((r) => r.project_id === Number(pid) && (includeArchived || !r.archived))
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
    .map((r) => ({
      ...r, status: reagentStatus(r),
      component_count: all("reagent_component").filter((c) => c.reagent_id === r.id).length,
      use_count: all("reagent_use").filter((u) => u.reagent_id === r.id).length,
    }));
}

const listFolders = (pid) => all("folder").filter((f) => f.project_id === Number(pid)).sort((a, b) => a.name.localeCompare(b.name))
  .map((f) => ({ ...f, n: all("experiment").filter((e) => e.folder_id === f.id).length }));

const glossary = (pid) => all("glossary").filter((g) => g.project_id === Number(pid)).sort((a, b) => a.term.localeCompare(b.term));

async function upsertGlossary(pid, term, plain, source, overwrite) {
  const existing = all("glossary").find((g) => g.project_id === Number(pid) && g.term === term);
  if (existing) { if (overwrite) await upd(existing, { plain, ...(source === "curated" ? { source } : {}) }); return; }
  await ins("glossary", { project_id: Number(pid), term, plain, source });
}

function glossaryMatches(pid, eid) {
  const e = exp(eid) || fail("No such experiment");
  const text = experimentText(e).toLowerCase();
  return glossary(pid).filter((g) => {
    const esc = g.term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])`).test(text);
  });
}

function splitAuthors(raw) {
  raw = (raw || "").trim();
  if (!raw) return [];
  for (const sep of [";", " and ", "&"]) if (raw.includes(sep)) return raw.split(sep).map((a) => a.trim()).filter(Boolean).slice(0, 3);
  const parts = raw.split(",").map((a) => a.trim()).filter(Boolean);
  if (parts.some((a) => a.replace(/\./g, "").length <= 2)) return [raw];
  return parts.slice(0, 3);
}

function uploadedItem(key) {
  if (!String(key).startsWith("upload:")) return null;
  const r = get("uploaded_paper", key.split(":")[1]);
  if (!r) return null;
  return {
    key, type: "uploaded", title: r.title, abstract: "", date: r.year, doi: r.doi, url: fileUrl(r),
    journal: r.journal, authors: splitAuthors(r.authors), more_authors: 0, tags: [], notes: [], annotations: [],
    engaged: true, has_pdf: !!r.asset_id, filename: r.filename, source: "upload",
  };
}

const digestKeys = () => new Set(all("paper_digest").map((d) => d.zotero_key));
const notedKeys = () => new Set(all("paper_note").filter((n) => n.body).map((n) => n.zotero_key));

function listUploaded(pid) {
  const dg = digestKeys(), nt = notedKeys();
  return all("uploaded_paper").filter((r) => r.project_id === Number(pid)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((r) => { const it = uploadedItem(`upload:${r.id}`); return { ...it, has_digest: dg.has(it.key), has_my_note: nt.has(it.key) }; });
}

async function getPaper(key) {
  let it = uploadedItem(key);
  if (!it) { it = await zot("zotero_item", { key }); if (!it || !it.key) fail("Not found in your library or uploads"); }
  const d = all("paper_digest").find((x) => x.zotero_key === key) || null;
  const note = all("paper_note").find((x) => x.zotero_key === key);
  return { item: it, digest: d, my_note: note ? note.body : "" };
}

// ---------- routes ----------

const R = [];
const route = (method, pattern, fn) => R.push([method, new RegExp("^" + pattern.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)") + "$"), fn]);

route("GET", "/projects", () => all("project").sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
route("POST", "/projects", (_, b) => ins("project", { name: b.name, description: b.description || "" }));

route("GET", "/projects/{pid}/experiments", ({ pid }) =>
  all("experiment").filter((e) => e.project_id === Number(pid)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((e) => {
    const b = exp(e.id);
    return {
      ...b, commitment_count: b.commitments.length, recording_count: b.recordings.length,
      challenge_count: b.commitments.reduce((s, c) => s + c.challenges.length, 0),
      response_count: b.commitments.reduce((s, c) => s + c.challenges.reduce((t, ch) => t + ch.responses.length, 0), 0),
      stage: stage(b),
    };
  }));

route("POST", "/projects/{pid}/experiments", async ({ pid }, b) => {
  need("project", pid);
  const e = await ins("experiment", {
    project_id: Number(pid), parent_experiment_id: b.parent_experiment_id || null, folder_id: b.folder_id || null,
    title: b.title, mode: ["notebook", "cycle"].includes(b.mode) ? b.mode : "notebook",
    question: b.question || "", context: b.context || {},
  });
  const mine = String(b.template || "").match(/^u(\d+)$/);
  const ut = mine ? get("user_template", mine[1]) : null;
  const tpl = ut ? { protocol: ut.protocol || [], glossary: ut.glossary || [] } : b.template ? templateById(b.template) : null;
  if (tpl) {
    for (const step of tpl.protocol) await ins("note", { experiment_id: e.id, body: step, source: "protocol", recording_id: null });
    for (const [term, plain] of tpl.glossary) await upsertGlossary(pid, term, plain, "curated", false);
  }
  return exp(e.id);
});

route("GET", "/experiments/{id}", ({ id }) => exp(id) || fail("No such experiment"));
route("PUT", "/experiments/{id}/question", async ({ id }, b) => { await upd(need("experiment", id, "experiment"), { question: String(b.question || "").trim() }); return exp(id); });

route("PUT", "/experiments/{id}/mode", async ({ id }, b) => {
  if (!["notebook", "cycle"].includes(b.mode)) fail("mode must be notebook or cycle");
  const e = exp(id) || fail("No such experiment");
  if (b.mode === "notebook" && e.commitments.length) {
    fail("This entry already has a locked commitment. Leaving the cycle would orphan it, and a commitment cannot be recreated. Delete the entry if you really want it gone.");
  }
  await upd(get("experiment", id), { mode: b.mode });
  return exp(id);
});

route("GET", "/projects/{pid}/reagents", ({ pid }, _, q) => listReagents(pid, q.get("include_archived") === "true"));
const reagentFields = (b) => ({
  name: (b.name || "").trim(), kind: b.kind || "reagent", supplier: b.supplier || "", catalogue: b.catalogue || "",
  lot: b.lot || "", concentration: b.concentration || "", unit: b.unit || "", amount_total: b.amount_total ?? null,
  amount_left: b.amount_left ?? null, low_at: b.low_at ?? null, location: b.location || "",
  opened_at: b.opened_at || "", expires_at: b.expires_at || "", notes: b.notes || "",
});
route("POST", "/projects/{pid}/reagents", async ({ pid }, b) => {
  if (!(b.name || "").trim()) fail("A name, at least.");
  const f = reagentFields(b);
  if (f.amount_left == null) f.amount_left = f.amount_total;
  const r = await ins("reagent", { project_id: Number(pid), archived: 0, ...f });
  return reagentBundle(r.id);
});
route("GET", "/reagents/{id}", ({ id }) => reagentBundle(id) || fail("No such reagent"));
route("PUT", "/reagents/{id}", async ({ id }, b) => { await upd(need("reagent", id), reagentFields(b)); return reagentBundle(id); });
route("DELETE", "/reagents/{id}", async ({ id }) => { const r = need("reagent", id); await upd(r, { archived: 1 }); return listReagents(r.project_id); });
route("POST", "/reagents/{id}/components", async ({ id }, b) => {
  need("reagent", id);
  const n = all("reagent_component").filter((c) => c.reagent_id === Number(id)).length;
  await ins("reagent_component", { reagent_id: Number(id), name: (b.name || "").trim(), final_conc: b.final_conc || "", source_reagent_id: b.source_reagent_id || null, position: n });
  return reagentBundle(id);
});
route("DELETE", "/components/{id}", async ({ id }) => { const c = need("reagent_component", id, "component"); await del(c); return reagentBundle(c.reagent_id); });
route("POST", "/reagents/{id}/use", async ({ id }, b) => {
  const r = need("reagent", id);
  await ins("reagent_use", { reagent_id: r.id, experiment_id: b.experiment_id || null, amount: b.amount ?? null, note: b.note || "" });
  if (b.amount && r.amount_left != null) await upd(get("reagent", id), { amount_left: Math.max(0, r.amount_left - b.amount) });
  return reagentBundle(id);
});
route("DELETE", "/uses/{id}", async ({ id }) => {
  const u = need("reagent_use", id, "entry");
  const r = get("reagent", u.reagent_id);
  if (u.amount && r && r.amount_left != null) await upd(r, { amount_left: r.amount_left + u.amount });
  await del(u);
  return reagentBundle(u.reagent_id);
});
route("GET", "/projects/{pid}/restock", ({ pid }) => listReagents(pid).filter((r) => ["low", "out"].includes(r.status)).map((r) => ({
  id: r.id, name: r.name, status: r.status, supplier: r.supplier, catalogue: r.catalogue, lot: r.lot,
  amount_left: r.amount_left, unit: r.unit, location: r.location,
  percent_left: r.amount_total ? Math.round((100 * (r.amount_left || 0)) / r.amount_total) : null,
})));

route("GET", "/experiments/{id}/deletion_preview", ({ id }) => {
  const e = exp(id) || fail("No such experiment");
  return {
    title: e.title, notes: e.notes.length, recordings: e.recordings.length, ink: e.ink.length,
    highlights: e.highlights.length, papers: e.papers.length, commitments: e.commitments.length,
    challenges: e.commitments.reduce((s, c) => s + c.challenges.length, 0),
    resolutions: e.commitments.filter((c) => c.resolution).length,
    children: all("experiment").filter((c) => c.parent_experiment_id === Number(id)).map((c) => c.title),
  };
});
route("DELETE", "/experiments/{id}", async ({ id }) => {
  const e = need("experiment", id, "experiment");
  const eid = e.id;
  for (const c of all("experiment").filter((x) => x.parent_experiment_id === eid)) await upd(c, { parent_experiment_id: null });
  const noteIds = new Set(all("note").filter((n) => n.experiment_id === eid).map((n) => n.id));
  for (const r of all("recording").filter((x) => x.experiment_id === eid)) { await dropFile(r.asset_id); await del(r); }
  for (const kind of ["note", "ink_note", "highlight", "experiment_paper", "connector_call"]) {
    for (const r of all(kind).filter((x) => x.experiment_id === eid)) await del(r);
  }
  for (const s of all("step_note").filter((x) => noteIds.has(x.note_id))) await del(s);
  for (const d of all("dataset").filter((x) => x.experiment_id === eid)) await upd(d, { experiment_id: null });
  for (const u of all("reagent_use").filter((x) => x.experiment_id === eid)) await upd(u, { experiment_id: null });
  for (const c of all("claim").filter((x) => x.experiment_id === eid)) await upd(c, { experiment_id: null, from_entry: e.title });
  // Locked records stay in the chain; without their experiment they drop out of every view.
  await del(e);
  return { deleted: eid, project_id: e.project_id };
});

route("DELETE", "/notes/{id}", async ({ id }) => {
  const n = need("note", id, "note");
  for (const u of all("reagent_use").filter((x) => x.from_note === n.id)) {
    const r = get("reagent", u.reagent_id);
    if (u.amount && r && r.amount_left != null) await upd(r, { amount_left: r.amount_left + u.amount });
    await del(u);
  }
  // The note is kept, marked removed, so the entry's history still shows it.
  await upd(n, { removed_at: now() });
  return exp(n.experiment_id);
});
route("POST", "/experiments/{id}/notes", async ({ id }, b) => {
  const e = need("experiment", id, "experiment");
  const note = await ins("note", { experiment_id: e.id, body: b.body, source: b.source || "typed", recording_id: b.recording_id || null });
  // Amounts written in the note come off the shelf, so nothing is logged twice.
  const used = [];
  for (const u of findUses(b.body || "", listReagents(e.project_id))) {
    const r = get("reagent", u.reagent_id);
    const take = u.amount_in_stock_unit;
    const use = await ins("reagent_use", { reagent_id: r.id, experiment_id: e.id, amount: take, note: u.matched, from_note: note.id });
    if (take && r.amount_left != null) await upd(r, { amount_left: Math.max(0, r.amount_left - take) });
    used.push({ use_id: use.id, reagent_id: r.id, name: r.name, amount: u.amount, unit: u.unit, counted: take != null });
  }
  if (used.length) await upd(get("note", note.id), { used });
  return exp(id);
});
route("POST", "/experiments/{id}/ink", async ({ id }, b) => {
  need("experiment", id, "experiment");
  if (!b.strokes || !b.strokes.length) fail("Nothing written.");
  const strokes = JSON.stringify(b.strokes);
  if (strokes.length > 240000) fail("That page is too dense to save in one go. Save it in two.");
  await ins("ink_note", { experiment_id: Number(id), strokes, width: b.width, height: b.height });
  return exp(id);
});
route("DELETE", "/ink/{id}", async ({ id }) => { const r = need("ink_note", id, "ink note"); await delLogged(r, r.experiment_id, ""); return exp(r.experiment_id); });
route("POST", "/experiments/{id}/highlights", async ({ id }, b) => {
  const text = (b.body || "").trim();
  if (!text) fail("Nothing selected.");
  need("experiment", id, "experiment");
  if (!all("highlight").some((h) => h.experiment_id === Number(id) && h.body === text)) await ins("highlight", { experiment_id: Number(id), body: text });
  return exp(id);
});
route("DELETE", "/highlights/{id}", async ({ id }) => { const h = need("highlight", id); await delLogged(h, h.experiment_id, h.body); return exp(h.experiment_id); });
route("POST", "/notes/{id}/annotations", async ({ id }, b) => {
  const n = need("note", id, "line");
  if (!(b.body || "").trim()) fail("Nothing written.");
  await ins("step_note", { note_id: n.id, body: b.body.trim() });
  return exp(n.experiment_id);
});
route("DELETE", "/annotations/{id}", async ({ id }) => {
  const a = need("step_note", id, "annotation");
  const n = get("note", a.note_id);
  await delLogged(a, n && n.experiment_id, a.body);
  return exp(n.experiment_id);
});

route("GET", "/datasets/{id}", async ({ id }) => {
  const d = need("dataset", id, "dataset");
  let prev = { header: [], rows: [] };
  if ((d.asset_id || d.drive_id) && datafiles.ALLOWED[datafiles.suffixOf(d.filename)] === "table") {
    try { prev = datafiles.preview(d.filename, await datasetText(d)); } catch { /* preview is optional */ }
  }
  return { ...d, exists: !!(d.asset_id || d.drive_id), preview: prev };
});
route("PUT", "/datasets/{id}", async ({ id }, b) => {
  await upd(need("dataset", id, "dataset"), { kind: b.kind, label: b.label, notes: b.notes });
  return R_get(`/datasets/${id}`);
});
route("DELETE", "/datasets/{id}", async ({ id }) => {
  const d = need("dataset", id, "dataset");
  await dropFile(d.asset_id);
  await delLogged(d, d.experiment_id, d.label || d.filename);
  return d.experiment_id ? exp(d.experiment_id) : { deleted: d.id };
});
route("GET", "/projects/{pid}/datasets", ({ pid }) => all("dataset").filter((d) => d.project_id === Number(pid))
  .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((d) => {
    const e = get("experiment", d.experiment_id);
    const f = e && get("folder", e.folder_id);
    return { ...d, experiment_title: e ? e.title : null, folder_name: f ? f.name : null };
  }));

route("GET", "/templates", () => [...TEMPLATES, ...all("user_template").map((t) => ({ id: `u${t.id}`, name: t.name, who: t.who || "", mode: "notebook", context: t.context || {}, protocol: t.protocol || [], glossary: t.glossary || [], caution: t.caution || "", mine: true }))]);
route("POST", "/calc", (_, b) => { try { return calc.run(b.kind, b.args || {}); } catch (e) { fail(e.message); } });

route("GET", "/transcription/status", () => platform.transcription.status());
route("POST", "/transcription/turn-on", () => platform.transcription.turnOn());
route("DELETE", "/recordings/{id}", async ({ id }) => { const r = need("recording", id, "recording"); await dropFile(r.asset_id); await del(r); return exp(r.experiment_id); });
// Word for word, never summarised. Waits for the transcript; the page shows the memo as
// transcribing meanwhile.
route("POST", "/recordings/{id}/transcribe", async ({ id }) => {
  const r = need("recording", id, "recording");
  await upd(r, { transcript_state: "running", transcript_error: "" });
  try {
    const out = await platform.transcription.run(r.asset_id, VOCAB);
    await upd(r, { transcript: out.text, transcript_engine: out.engine, transcript_state: "done", duration_s: r.duration_s ?? out.duration_s ?? null });
  } catch (e) {
    await upd(r, { transcript_state: "failed", transcript_error: e.detail || e.message || "Could not transcribe this memo." });
  }
  return exp(r.experiment_id);
});
route("PUT", "/recordings/{id}/transcript", async ({ id }, b) => {
  const r = need("recording", id, "recording");
  await upd(r, { transcript: b.transcript, transcript_engine: "edited by hand", transcript_state: "done" });
  return exp(r.experiment_id);
});

route("GET", "/settings", () => ({ ai: false, unlinked: [], ...(all("setting")[0] || {}) }));
// Unlinked accounts are a local preference; platform.js and zot() stop using them.
const unlinked = () => (all("setting")[0] || {}).unlinked || [];
platform.setUnlinked(unlinked);
platform.setSourceOf(() => (all("setting")[0] || {}).ai_source || "");
route("PUT", "/settings", async (_, b) => {
  const old = all("setting")[0];
  const f = { updated_at: now() };
  if ("ai" in b) f.ai = !!b.ai;
  if ("profile" in b) f.profile = b.profile;
  if ("onboarded" in b) f.onboarded = !!b.onboarded;
  if ("unlinked" in b) f.unlinked = [...new Set((b.unlinked || []).map(String))];
  if ("ai_source" in b && platform.SOURCES.includes(b.ai_source)) f.ai_source = b.ai_source;
  if (old) await upd(old, f); else await ins("setting", f);
  return all("setting")[0];
});
// A challenge on the record as it stands, asked for before or without a locked view.
// What the model said before on this entry, and how each possibility was weighed.
function earlierOpinions(e) {
  const chs = [...(e.early_challenges || []), ...e.commitments.flatMap((c) => c.challenges)].sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  return chs.map((ch) => ({
    date: ch.created_at.slice(0, 10),
    items: (ch.blind.explanations || []).map((x, i) => {
      const w = [...(ch.weighs || [])].reverse().find((v) => v.index === i);
      return { label: x.label, statement: x.statement, stance: w ? w.stance : "", reason: w ? w.reason : "" };
    }),
  }));
}
route("POST", "/experiments/{id}/challenge", async ({ id }) => {
  const e = exp(id) || fail("No such experiment");
  if (!e.notes.length && !e.question && !Object.keys(e.context).length) fail("Write a note or two first, so there is something to challenge.");
  const last = e.commitments[e.commitments.length - 1];
  const c = { aim: last ? last.aim : "", expected: last ? last.expected : "", observed: last ? last.observed : "(nothing summarised yet; the bench notes are the record)" };
  const f = get("folder", e.folder_id);
  const blind = await ask(P.blindInput(e, c, folderHistory(recs, e.id), f ? f.name : "", earlierOpinions(e)), { check: P.checkBlind });
  await insChained("challenge", { experiment_id: e.id, commitment_id: null, model: platform.aiLabel(), blind, divergence: null, created_at: now() });
  return exp(id);
});
route("POST", "/commitments/{id}/challenge", async ({ id }) => {
  const c = need("commitment", id, "commitment");
  const e = exp(c.experiment_id);
  const f = get("folder", e.folder_id);
  const blind = await ask(P.blindInput(e, c, folderHistory(recs, e.id), f ? f.name : "", earlierOpinions(e)), { check: P.checkBlind });
  const div = await ask(P.divergenceInput(e, c, blind), { check: P.checkDivergence });
  await insChained("challenge", { commitment_id: c.id, model: platform.aiLabel(), blind, divergence: div, created_at: now() });
  return exp(c.experiment_id);
});
route("POST", "/experiments/{id}/commitments", async ({ id }, b) => {
  need("experiment", id, "experiment");
  if (!(b.observed || "").trim() || !(b.interpretation || "").trim()) fail("You need what you saw and what you make of it. Everything else is optional.");
  const c = await insChained("commitment", {
    experiment_id: Number(id), aim: b.aim || "", expected: b.expected || "", observed: b.observed, interpretation: b.interpretation,
    confidence: b.confidence ?? null, disconfirming: b.disconfirming || "", proposed_next: b.proposed_next || "", surprise: b.surprise || "", particular: b.particular || "", locked_at: now(),
  });
  return { commitment_id: c.id, experiment: exp(id) };
});
route("POST", "/challenges/{id}/response", async ({ id }, b) => {
  const ch = need("challenge", id, "challenge");
  if (!["held", "revised", "overturned"].includes(b.stance)) fail("stance must be held, revised or overturned");
  await insChained("response", { challenge_id: ch.id, stance: b.stance, reasoning: b.reasoning || "", confidence_after: b.confidence_after ?? null, chosen_next: b.chosen_next || "", created_at: now() });
  return exp(get("commitment", ch.commitment_id).experiment_id);
});
route("POST", "/commitments/{id}/resolution", async ({ id }, b) => {
  const c = need("commitment", id, "commitment");
  if (!["held", "partly", "overturned", "unresolved"].includes(b.verdict)) fail("bad verdict");
  await insChained("resolution", { commitment_id: c.id, verdict: b.verdict, notes: b.notes || "", created_at: now() });
  return exp(c.experiment_id);
});

route("GET", "/projects/{pid}/glossary", ({ pid }) => glossary(pid));
route("POST", "/projects/{pid}/glossary", async ({ pid }, b) => { await upsertGlossary(pid, b.term.trim(), b.plain.trim(), "curated", true); return glossary(pid); });
route("DELETE", "/glossary/{id}", async ({ id }) => { const g = need("glossary", id, "entry"); await del(g); return glossary(g.project_id); });
route("POST", "/projects/{pid}/glossary/detect", async ({ pid }) => {
  const text = all("experiment").filter((e) => e.project_id === Number(pid)).map((e) => experimentText(exp(e.id))).join("\n");
  if (!text.trim()) return glossary(pid);
  const out = await ask(P.glossaryInput(text, glossary(pid).map((g) => g.term)), { check: P.checkGlossary });
  for (const e of out.entries) await upsertGlossary(pid, e.term.trim(), e.plain.trim(), "ai", false);
  return glossary(pid);
});
route("GET", "/projects/{pid}/glossary/matches/{eid}", ({ pid, eid }) => glossaryMatches(pid, eid));
route("POST", "/projects/{pid}/glossary/define", async ({ pid }, b) => {
  const term = (b.term || "").trim();
  if (!term || term.length > 80) fail("Select a word or short phrase.");
  const found = () => all("glossary").find((g) => g.project_id === Number(pid) && g.term.toLowerCase() === term.toLowerCase());
  if (found()) return found();
  const e = b.experiment_id ? exp(b.experiment_id) : null;
  const out = await ask(P.defineInput(term, e ? experimentText(e) : ""), { check: P.checkGlossary });
  const entry = out.entries.find((x) => x.term.trim().toLowerCase() === term.toLowerCase()) || out.entries[0] || { term, plain: "No confident definition." };
  const name = entry.term.trim() || term;
  await upsertGlossary(pid, name, entry.plain.trim(), "ai", true);
  return all("glossary").find((g) => g.project_id === Number(pid) && g.term.toLowerCase() === name.toLowerCase());
});

route("GET", "/connectors/suggested", () => []);
route("GET", "/projects/{pid}/connectors", ({ pid }) => all("connector").filter((c) => c.project_id === Number(pid)).sort((a, b) => a.name.localeCompare(b.name)));
route("POST", "/projects/{pid}/connectors", async ({ pid }, b) => {
  await ins("connector", { project_id: Number(pid), name: b.name, endpoint: b.endpoint || "", key_env: b.key_env || "", note: b.note || "", enabled: b.enabled ? 1 : 0 });
  return all("connector").filter((c) => c.project_id === Number(pid));
});
route("DELETE", "/connectors/{id}", async ({ id }) => { const c = need("connector", id); await del(c); return all("connector").filter((x) => x.project_id === c.project_id); });
route("POST", "/connectors/{id}/call", () => fail("Calling outside tools from Benchcraft is not set up yet."));

route("GET", "/projects/{pid}/folders", ({ pid }) => listFolders(pid));
route("POST", "/projects/{pid}/folders", async ({ pid }, b) => {
  if (!(b.name || "").trim()) fail("A name, at least.");
  await ins("folder", { project_id: Number(pid), name: b.name.trim() });
  return listFolders(pid);
});
route("DELETE", "/folders/{id}", async ({ id }) => {
  const f = need("folder", id);
  for (const e of all("experiment").filter((x) => x.folder_id === f.id)) await upd(e, { folder_id: null });
  await del(f);
  return listFolders(f.project_id);
});
route("PUT", "/experiments/{id}/folder", async ({ id }, b) => { await upd(need("experiment", id, "experiment"), { folder_id: b.folder_id || null }); return exp(id); });

route("GET", "/projects/{pid}/suggestions", ({ pid }) => {
  const keys = {};
  for (const e of all("experiment").filter((x) => x.project_id === Number(pid))) {
    for (let [k, v] of Object.entries(e.context || {})) {
      k = k.trim(); v = String(v).trim();
      if (!k || !v) continue;
      (keys[k] ||= {})[v] = (keys[k][v] || 0) + 1;
    }
  }
  const total = (k) => Object.values(keys[k]).reduce((a, b) => a + b, 0);
  const context_values = Object.fromEntries(Object.entries(keys).map(([k, vs]) => [k, Object.entries(vs).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v)]));
  return { context_keys: Object.keys(keys).sort((a, b) => total(b) - total(a) || a.localeCompare(b)), context_values, terms: glossary(pid).map((g) => g.term) };
});

route("GET", "/experiments/{id}/literature/suggest", ({ id }) => {
  const e = exp(id) || fail("No such experiment");
  return { query: suggestQuery(e, glossaryMatches(e.project_id, e.id).map((g) => g.term)) };
});
route("POST", "/literature/search", async (_, b) => zot("literature_search", { query: b.query || "", include_preprints: !!b.include_preprints, reviews_only: !!b.reviews_only }));

// Zotero and literature search are not connected in the web app yet; see planning/.
const ZOTERO = "host:benchcraft-local";
async function zot(tool, args = {}) {
  const m = await platform.use("mcp");
  const what = tool.startsWith("github") ? "GitHub" : tool.startsWith("calendar") ? "Your calendar links" : tool.startsWith("literature") ? "Literature search" : "Zotero";
  if (!m) fail(`${what} is only reachable when Benchcraft runs on your computer.`);
  const account = tool.startsWith("github") ? "github" : tool.startsWith("zotero") ? "zotero" : "";
  if (account && platform.isUnlinked(account)) fail(`${what} is unlinked. Link it again under Settings, Connections.`);
  try {
    const r = await m.callTool(ZOTERO, tool, args);
    return r.payload ?? JSON.parse(r.content?.[0]?.text || "null");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e.code === "server_not_connected") fail("Could not reach Benchcraft on this computer. Is it still running?");
    if (e.code === "not_available") fail(`${what} was not found on this computer. ${e.message}`);
    fail(`${what} could not be read: ${e.message}`);
  }
}
const withFlags = (items) => { const dg = digestKeys(), nt = notedKeys(); return items.map((it) => ({ ...it, has_digest: dg.has(it.key), has_my_note: nt.has(it.key) })); };
route("GET", "/zotero/status", async () => {
  if (platform.isUnlinked("zotero")) return { ready: false, unlinked: true, detail: "Zotero is unlinked." };
  try { return await zot("zotero_status"); } catch (e) { return { ready: false, detail: e.message }; }
});
route("GET", "/zotero/collections", async () => (await zot("zotero_collections")).collections || []);
route("GET", "/zotero/items", async (_, __, q) => withFlags((await zot("zotero_items", { collection: q.get("collection") || "", engaged_only: q.get("engaged_only") === "true" })).items || []));

route("POST", "/projects/{pid}/papers/upload", () => fail("Use the upload box."));
route("GET", "/projects/{pid}/papers/uploaded", ({ pid }) => listUploaded(pid));
route("DELETE", "/uploaded_papers/{id}", async ({ id }) => {
  const r = need("uploaded_paper", id, "paper");
  await dropFile(r.asset_id);
  await del(r);
  return listUploaded(r.project_id);
});
route("GET", "/papers/{key}", ({ key }) => getPaper(decodeURIComponent(key)));
route("POST", "/papers/{key}/digest", async ({ key }) => {
  key = decodeURIComponent(key);
  let it = uploadedItem(key), text, source;
  if (it) {
    const r = get("uploaded_paper", key.split(":")[1]);
    if (!r.asset_id) fail("This paper came across without its PDF. Drop the PDF in again to digest it.");
    try {
      const { pages } = await pdfText(await (await fetch(fileUrl(r))).blob());
      text = cleanText(pages.join("\n")).trim().slice(0, 60000);
    } catch (e) { if (e instanceof HttpError) throw e; fail(`Could not read that PDF: ${e.message}`); }
    if (text.length < 400) fail("That PDF has no extractable text. It may be a scan.");
    source = `full text, ${r.filename}`;
  } else {
    it = await zot("zotero_item", { key });
    if (!it || !it.key) fail("Not in your Zotero library");
    ({ text, source } = await zot("zotero_text", { key }));
  }
  const d = await ask(P.digestInput(it.title, text, source), { check: P.checkDigest });
  const old = all("paper_digest").find((x) => x.zotero_key === key);
  const fields = { zotero_key: key, main_claim: d.main_claim, experiments: d.experiments || [], methods: d.methods || [], limitations: d.limitations || [], source, model: platform.aiLabel(), created_at: now() };
  if (old) await upd(old, fields); else await ins("paper_digest", fields);
  return getPaper(key);
});
route("PUT", "/papers/{key}/note", async ({ key }, b) => {
  key = decodeURIComponent(key);
  const old = all("paper_note").find((x) => x.zotero_key === key);
  if (old) await upd(old, { body: b.body, updated_at: now() }); else await ins("paper_note", { zotero_key: key, body: b.body, updated_at: now() });
  return getPaper(key);
});
route("POST", "/experiments/{id}/papers", async ({ id }, b) => {
  need("experiment", id, "experiment");
  if (!all("experiment_paper").some((p) => p.experiment_id === Number(id) && p.zotero_key === b.zotero_key)) {
    await ins("experiment_paper", { experiment_id: Number(id), zotero_key: b.zotero_key });
  }
  return exp(id);
});
route("DELETE", "/experiments/{id}/papers/{key}", async ({ id, key }) => {
  key = decodeURIComponent(key);
  for (const p of all("experiment_paper").filter((x) => x.experiment_id === Number(id) && x.zotero_key === key)) await del(p);
  return exp(id);
});

// The supervisor brief covers this week only: the readings, outcomes and challenges from it,
// the claims that moved in it, and, written from the record, the runs.
route("GET", "/projects/{pid}/brief", async ({ pid }) => {
  const project = need("project", pid, "project");
  const w = weekOf();
  const inW = (t) => inWeek(w, t);
  const movedThisWeek = (c) => inW(c.locked_at) || (c.resolution && inW(c.resolution.created_at))
    || c.challenges.some((ch) => inW(ch.created_at) || ch.responses.some((r) => inW(r.created_at)));
  const exps = all("experiment").filter((e) => e.project_id === project.id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
    .map((e) => exp(e.id)).map((e) => ({ ...e, commitments: e.commitments.filter(movedThisWeek) })).filter((e) => e.commitments.length);
  const claims = claimsOf(recs, (c) => c.project_id === project.id).filter((c) => inW(c.created_at) || c.events.some((e) => inW(e.created_at)));
  const runs = runsSection(weekRecord(project.id, w));
  const input = P.briefInput(project, exps, claims);
  if (!input) return { markdown: `_${w.title}: no readings, outcomes or claims this week, nothing to brief on._${runs}` };
  return { markdown: (await ask(input, { json: false })) + runs + claimsAppendix(claims) };
});
// The entries run this week, from the record, not the model.
function runsSection(wk) {
  if (!wk.entries.length) return "";
  return `\n\n## My runs\n\n${wk.entries.map((e) => `- ${e.title} _(${[...new Set(e.did)].join(", ")})_`).join("\n")}`;
}
// Written from the record, not by the model: each claim, what it rests on, and what is still owed.
function claimsAppendix(cs) {
  if (!cs.length) return "";
  const line = (c) => {
    const src = claimSources(c);
    const rests = (c.rests_on || []).map((r) => (src[`${r.k}:${r.id}`] || r.label || "").slice(0, 120)).filter(Boolean);
    const tags = [c.basis === "relied" ? `relying on ${c.relied_on || "someone else"}` : "", c.basis === "agent" ? "first suggested by AI" : "", c.missing.length ? c.missing.join(", ") : "", c.open ? `${c.open} challenge${c.open > 1 ? "s" : ""} unanswered` : ""].filter(Boolean);
    return `- ${c.text}${tags.length ? ` _(${tags.join("; ")})_` : ""}${rests.length ? "\n" + rests.map((r) => `  - rests on: ${r}`).join("\n") : ""}`;
  };
  const live = cs.filter((c) => c.status !== "withdrawn"), gone = cs.filter((c) => c.status === "withdrawn");
  return `\n\n## Claims and what they rest on\n\n${live.map(line).join("\n") || "_none standing_"}${gone.length ? `\n\n**Withdrawn**\n\n${gone.map((c) => `- ~~${c.text}~~ ${c.withdrawn_reason ? `(${c.withdrawn_reason})` : ""}`).join("\n")}` : ""}`;
}
route("GET", "/projects/{pid}/graph", ({ pid }) => graph(recs, Number(pid)));
route("GET", "/projects/{pid}/calibration", ({ pid }) => calibration(recs, Number(pid)));

const TODO_STATUS = ["general", "progress", "done"];
const listTodos = () => all("todo").sort((a, b) => a.position - b.position || a.id - b.id);
const todoFields = (b) => {
  const f = {};
  for (const k of ["title", "body", "due", "kind_of", "icon"]) if (k in b) f[k] = String(b[k] ?? "");
  if ("status" in b) f.status = TODO_STATUS.includes(b.status) ? b.status : "general";
  if ("position" in b) f.position = Number(b.position) || 0;
  if ("experiment_id" in b) f.experiment_id = b.experiment_id ? Number(b.experiment_id) : null;
  if ("favorite" in b) f.favorite = !!b.favorite;
  if ("trashed" in b) f.trashed_at = b.trashed ? now() : null;
  return f;
};
route("GET", "/todos", () => listTodos());
route("POST", "/todos", async (_, b) => {
  const status = TODO_STATUS.includes(b.status) ? b.status : "general";
  const col = listTodos().filter((t) => t.status === status);
  const position = "position" in b ? Number(b.position) : (col.length ? col[col.length - 1].position : 0) + 1;
  await ins("todo", { title: "", body: "", due: "", icon: "", kind_of: "task", experiment_id: null, favorite: false, trashed_at: null, ...todoFields(b), status, position, updated_at: now() });
  return listTodos();
});
route("PUT", "/todos/{id}", async ({ id }, b) => { await upd(need("todo", id, "task"), { ...todoFields(b), updated_at: now() }); return listTodos(); });
route("DELETE", "/todos/{id}", async ({ id }) => { await del(need("todo", id, "task")); return listTodos(); });
route("GET", "/todo_notes", () => all("todo_notes")[0] || { body: "", updated_at: null });
route("PUT", "/todo_notes", async (_, b) => {
  const old = all("todo_notes")[0];
  if (old) await upd(old, { body: String(b.body ?? ""), updated_at: now() });
  else await ins("todo_notes", { body: String(b.body ?? ""), updated_at: now() });
  return all("todo_notes")[0];
});

// ---------- freezer and cell lines ----------

const vialLabel = (v) => {
  const line = v.cell_line_id ? get("cell_line", v.cell_line_id) : null;
  const reagent = v.reagent_id ? get("reagent", v.reagent_id) : null;
  return line ? `${line.name}${v.passage ? ` P${v.passage}` : ""}` : reagent ? reagent.name : v.contents || "vial";
};
const freezer = (pid) => all("storage").filter((s) => s.project_id === Number(pid)).sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({
  ...s,
  boxes: all("box").filter((b) => b.storage_id === s.id).sort((a, b) => (a.position || "").localeCompare(b.position || "") || a.id - b.id).map((b) => ({
    ...b,
    vials: all("vial").filter((v) => v.box_id === b.id && !v.removed_at).map((v) => ({ ...v, label: vialLabel(v) })),
  })),
}));
const lineBundle = (l) => ({
  ...l,
  parent_name: l.parent_id ? (get("cell_line", l.parent_id) || {}).name || "" : "",
  children: all("cell_line").filter((c) => c.parent_id === l.id).map((c) => ({ id: c.id, name: c.name })),
  vials_left: all("vial").filter((v) => v.cell_line_id === l.id && !v.removed_at).length,
  min_vials: l.min_vials ?? null,
  events: all("line_event").filter((e) => e.cell_line_id === l.id).sort((a, b) => (a.date || a.created_at) < (b.date || b.created_at) ? 1 : -1)
    .map((e) => ({ ...e, experiment_title: e.experiment_id ? (get("experiment", e.experiment_id) || {}).title || "" : "" })),
});
const lines = (pid) => all("cell_line").filter((l) => l.project_id === Number(pid)).sort((a, b) => a.name.localeCompare(b.name)).map(lineBundle);
const str = (v) => String(v ?? "").trim();
const today = () => localDay(new Date());

route("GET", "/projects/{pid}/freezer", ({ pid }) => freezer(pid));
route("POST", "/projects/{pid}/storages", async ({ pid }, b) => {
  if (!str(b.name)) fail("Name the freezer, fridge or tank.");
  await ins("storage", { project_id: Number(pid), name: str(b.name), type: str(b.type) || "-80", location: str(b.location) });
  return freezer(pid);
});
route("PUT", "/storages/{id}", async ({ id }, b) => { const s = need("storage", id); await upd(s, { name: str(b.name) || s.name, type: str(b.type) || s.type, location: str(b.location) }); return freezer(s.project_id); });
route("DELETE", "/storages/{id}", async ({ id }) => {
  const s = need("storage", id);
  if (all("box").some((b) => b.storage_id === s.id)) fail("Move or remove its boxes first.");
  await del(s); return freezer(s.project_id);
});
route("POST", "/storages/{id}/boxes", async ({ id }, b) => {
  const s = need("storage", id);
  const rows = Math.min(12, Math.max(1, Number(b.rows) || 9)), cols = Math.min(12, Math.max(1, Number(b.cols) || 9));
  await ins("box", { storage_id: s.id, label: str(b.label) || "Box", position: str(b.position), rows, cols });
  return freezer(s.project_id);
});
route("PUT", "/boxes/{id}", async ({ id }, b) => {
  const x = need("box", id);
  await upd(x, { label: str(b.label) || x.label, position: str(b.position), ...(b.storage_id ? { storage_id: Number(b.storage_id) } : {}) });
  return freezer(get("storage", x.storage_id).project_id);
});
route("DELETE", "/boxes/{id}", async ({ id }) => {
  const x = need("box", id);
  if (all("vial").some((v) => v.box_id === x.id && !v.removed_at)) fail("Empty the box first.");
  await del(x); return freezer(get("storage", x.storage_id).project_id);
});
route("POST", "/boxes/{id}/vials", async ({ id }, b) => {
  const box = need("box", id);
  const row = Number(b.row), col = Number(b.col);
  if (!(row >= 0 && row < box.rows && col >= 0 && col < box.cols)) fail("That position is outside the box.");
  if (all("vial").some((v) => v.box_id === box.id && !v.removed_at && v.row === row && v.col === col)) fail("That position is taken.");
  const v = await ins("vial", {
    box_id: box.id, row, col, cell_line_id: b.cell_line_id ? Number(b.cell_line_id) : null, reagent_id: b.reagent_id ? Number(b.reagent_id) : null,
    contents: str(b.contents), passage: str(b.passage), frozen_on: str(b.frozen_on) || today(), frozen_by: str(b.frozen_by), notes: str(b.notes), removed_at: null,
  });
  if (v.cell_line_id) await ins("line_event", { cell_line_id: v.cell_line_id, type: "frozen", passage: v.passage, date: v.frozen_on, experiment_id: b.experiment_id ? Number(b.experiment_id) : null, note: `${box.label} ${String.fromCharCode(65 + row)}${col + 1}` });
  return freezer(get("storage", box.storage_id).project_id);
});
route("PUT", "/vials/{id}", async ({ id }, b) => {
  const v = need("vial", id);
  const f = {};
  for (const k of ["contents", "passage", "frozen_on", "frozen_by", "notes"]) if (k in b) f[k] = str(b[k]);
  if ("box_id" in b || "row" in b) {
    const box = need("box", b.box_id ?? v.box_id), row = Number(b.row ?? v.row), col = Number(b.col ?? v.col);
    if (all("vial").some((x) => x.id !== v.id && x.box_id === box.id && !x.removed_at && x.row === row && x.col === col)) fail("That position is taken.");
    Object.assign(f, { box_id: box.id, row, col });
  }
  await upd(v, f);
  return freezer(get("storage", get("box", f.box_id || v.box_id).storage_id).project_id);
});
route("POST", "/vials/{id}/thaw", async ({ id }, b) => {
  const v = need("vial", id);
  if (v.removed_at) fail("This vial is already out.");
  await upd(v, { removed_at: now(), removed_for: b.experiment_id ? Number(b.experiment_id) : null, removed_note: str(b.note) });
  if (v.cell_line_id) await ins("line_event", { cell_line_id: v.cell_line_id, type: "thawed", passage: v.passage, date: today(), experiment_id: b.experiment_id ? Number(b.experiment_id) : null, note: str(b.note) });
  if (v.reagent_id && b.experiment_id) await ins("reagent_use", { reagent_id: v.reagent_id, experiment_id: Number(b.experiment_id), amount: null, note: "one vial from the freezer" });
  return freezer(get("storage", get("box", v.box_id).storage_id).project_id);
});
route("GET", "/projects/{pid}/freezer/find", ({ pid }, _, q) => {
  const term = (q.get("q") || "").toLowerCase();
  if (!term) return [];
  return freezer(pid).flatMap((s) => s.boxes.flatMap((b) => b.vials.filter((v) => `${v.label} ${v.contents} ${v.notes}`.toLowerCase().includes(term))
    .map((v) => ({ ...v, box_label: b.label, storage_name: s.name, where: `${s.name}, ${b.label}, ${String.fromCharCode(65 + v.row)}${v.col + 1}` }))));
});

route("GET", "/projects/{pid}/lines", ({ pid }) => lines(pid));
route("POST", "/projects/{pid}/lines", async ({ pid }, b) => {
  if (!str(b.name)) fail("A name, at least.");
  await ins("cell_line", { project_id: Number(pid), name: str(b.name), species: str(b.species), source: str(b.source), parent_id: b.parent_id ? Number(b.parent_id) : null, myco_tested: str(b.myco_tested), notes: str(b.notes) });
  return lines(pid);
});
route("PUT", "/lines/{id}", async ({ id }, b) => {
  const l = need("cell_line", id, "cell line");
  const f = {};
  for (const k of ["name", "species", "source", "myco_tested", "notes"]) if (k in b) f[k] = str(b[k]);
  if ("parent_id" in b) f.parent_id = b.parent_id && Number(b.parent_id) !== l.id ? Number(b.parent_id) : null;
  await upd(l, f);
  return lines(l.project_id);
});
route("POST", "/lines/{id}/events", async ({ id }, b) => {
  const l = need("cell_line", id, "cell line");
  if (!["passaged", "thawed", "frozen", "split", "tested", "discarded", "note"].includes(b.type)) fail("Pick what happened.");
  await ins("line_event", { cell_line_id: l.id, type: b.type, passage: str(b.passage), date: str(b.date) || today(), experiment_id: b.experiment_id ? Number(b.experiment_id) : null, note: str(b.note) });
  if (b.type === "tested") await upd(get("cell_line", l.id), { myco_tested: str(b.date) || today() });
  return lines(l.project_id);
});
route("DELETE", "/line_events/{id}", async ({ id }) => { const e = need("line_event", id, "entry"); await del(e); return lines(get("cell_line", e.cell_line_id).project_id); });

// ---------- Google Drive, through the connector on the viewer's Claude account ----------

export const DRIVE = "Google Drive";
async function drive(tool, args) {
  const m = await platform.use("mcp");
  if (!m) fail("Google Drive is not connected to Benchcraft yet.");
  try {
    const r = await m.callTool(DRIVE, tool, args);
    return r.payload ?? JSON.parse(r.content?.[0]?.text || "null");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e.code === "server_not_connected") fail("Connect Google Drive in claude.ai Settings, Connectors, then try again.");
    if (e.code === "not_granted") fail("Benchcraft was not allowed to use Google Drive in this view. Allow it from the artifact's permissions menu.");
    fail(`Google Drive said no (${e.code || e.message}).`);
  }
}

// The download tool hands back base64; this finds it whatever the field is called.
function decodeDownload(out) {
  const pick = (o) => {
    if (typeof o === "string") return o;
    if (!o || typeof o !== "object") return "";
    for (const k of ["content", "data", "base64Content", "base64", "fileContent", "text"]) if (typeof o[k] === "string") return o[k];
    for (const v of Object.values(o)) { const s = pick(v); if (s) return s; }
    return "";
  };
  const raw = pick(out);
  if (/^[A-Za-z0-9+/=\s]+$/.test(raw) && raw.length % 4 === 0) {
    try { return new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/\s/g, "")), (c) => c.charCodeAt(0))); } catch { /* not base64 after all */ }
  }
  return raw;
}

const DATA_MIME = ["text/csv", "text/tab-separated-values", "text/plain", "application/vnd.google-apps.spreadsheet"];
const quote = (s) => String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'");

route("GET", "/drive/search", async (_, __, q) => {
  const term = (q.get("q") || "").trim();
  const types = DATA_MIME.map((m) => `mimeType = '${m}'`).join(" or ");
  const query = term ? `title contains '${quote(term)}' and (${types})` : `(${types})`;
  const out = await drive("search_files", { query, pageSize: 15, excludeContentSnippets: true });
  return (out && out.files) || [];
});

route("POST", "/experiments/{id}/datasets/drive", async ({ id }, b) => {
  const e = need("experiment", id, "experiment");
  const sheet = b.mimeType === "application/vnd.google-apps.spreadsheet";
  const text = decodeDownload(await drive("download_file_content", { fileId: b.fileId, exportMimeType: "text/csv" }));
  if (!text.trim()) fail("That file came back empty.");
  const filename = sheet ? `${b.title}.csv` : b.title;
  const prof = datafiles.profile(/\.(csv|tsv|txt)$/i.test(filename) ? filename : filename + ".csv", text);
  const d = await ins("dataset", {
    project_id: e.project_id, experiment_id: e.id, kind: b.kind || "other", label: String(b.title).replace(/\.[^.]+$/, ""),
    filename, asset_id: null, drive_id: b.fileId, drive_url: b.viewUrl || "", size_bytes: new Blob([text]).size,
    n_rows: prof.n_rows, n_cols: prof.n_cols, columns: prof.columns, notes: "",
  });
  return { dataset_id: d.id, experiment: exp(e.id) };
});

route("POST", "/datasets/{id}/to_drive", async ({ id }) => {
  const d = need("dataset", id, "dataset");
  if (d.drive_id) return d;
  if (!d.asset_id) fail("There is no file stored for this dataset.");
  const text = await (await fetch(fileUrl(d))).text();
  const f = await drive("create_file", { title: d.filename, textContent: text, contentMimeType: "text/csv", disableConversionToGoogleType: true });
  await upd(d, { drive_id: f.id, drive_url: f.viewUrl || "" });
  return get("dataset", id);
});

async function datasetText(d) {
  if (d.asset_id) return (await fetch(fileUrl(d))).text();
  if (d.drive_id) return decodeDownload(await drive("download_file_content", { fileId: d.drive_id, exportMimeType: "text/csv" }));
  return "";
}
export async function datasetRows(id) {
  const d = need("dataset", id, "dataset");
  return datafiles.parse(await datasetText(d));
}

route("POST", "/projects/{pid}/brief/to_drive", async ({ pid }, b) => {
  const project = need("project", pid, "project");
  const f = await drive("create_file", { title: `${weekOf().title}, ${project.name}`, textContent: b.markdown || "", contentMimeType: "text/markdown" });
  return { id: f.id, url: f.viewUrl || "" };
});

route("POST", "/projects/{pid}/slides", async ({ pid }, b) => {
  const project = need("project", pid, "project");
  let exps = all("experiment").filter((e) => e.project_id === project.id);
  if (b.experiment_id) exps = exps.filter((e) => e.id === Number(b.experiment_id));
  else if (b.folder_id) exps = exps.filter((e) => e.folder_id === Number(b.folder_id));
  if (!exps.length) fail("Nothing in that scope yet.");
  exps = exps.sort((a, c) => (a.created_at < c.created_at ? -1 : 1)).map((e) => exp(e.id));
  const scope = b.experiment_id ? exps[0].title : b.folder_id ? (get("folder", b.folder_id) || {}).name : project.name;
  const prior = b.deck_id ? get("deck", b.deck_id) : null;
  const ids = new Set(exps.map((e) => e.id));
  const claims = claimsOf(recs, (c) => c.project_id === project.id && (b.experiment_id || b.folder_id ? ids.has(c.experiment_id) : true));
  const deck = await ask(P.slidesInput(scope, exps, prior ? prior.deck : null, claims), { check: P.checkSlides });
  const labels = new Map(exps.flatMap((e) => e.datasets).map((d) => [d.label || d.filename, d]));
  const figs = new Map(exps.flatMap((e) => e.figures || []).map((f) => [f.caption, f]));
  for (const s of deck.slides) {
    const fig = s.figure && figs.get(s.figure);
    s.figure = fig ? { id: fig.id, url: fileUrl(fig), caption: fig.caption, source: `${fig.repo}/${fig.path}` } : null;
    if (s.figure) { s.chart = null; continue; }
    const want = s.chart && s.chart.dataset && labels.get(s.chart.dataset);
    if (!want) { s.chart = null; continue; }
    const cols = (s.chart.columns || []).filter((c) => (want.columns || []).some((x) => x.name === c && x.numeric)).slice(0, 4);
    s.chart = cols.length ? { dataset_id: want.id, dataset: want.label || want.filename, columns: cols, kind: s.chart.kind === "line" ? "line" : "bar" } : null;
  }
  return deck;
});

route("POST", "/slides/to_drive", async (_, b) => {
  const f = await drive("create_file", { title: b.title || "Benchcraft slides", base64Content: b.base64, contentMimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  return { id: f.id, url: f.viewUrl || "" };
});

// ---------- figures from GitHub, fetched by the local helper ----------

route("GET", "/github/repos", async () => (await zot("github_repos")).repos || []);
route("GET", "/github/figures", async (_, __, q) => zot("github_figures", { repo: q.get("repo") || "", under: q.get("under") || "" }));
route("POST", "/experiments/{id}/figures", async ({ id }, b) => {
  const e = need("experiment", id, "experiment");
  const f = await zot("github_figure", { repo: b.repo, path: b.path });
  const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
  const name = b.path.split("/").pop();
  const asset = await putFile(new File([bytes], name, { type: f.mime }));
  await ins("figure", { experiment_id: e.id, asset_id: asset.id, repo: f.repo, path: f.path, sha: f.sha, url: f.url, caption: name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") });
  return exp(e.id);
});
route("PUT", "/figures/{id}", async ({ id }, b) => { const f = need("figure", id); await upd(f, { caption: String(b.caption || "").trim() || f.caption }); return exp(f.experiment_id); });
route("DELETE", "/figures/{id}", async ({ id }) => { const f = need("figure", id); await dropFile(f.asset_id); await delLogged(f, f.experiment_id, f.caption); return exp(f.experiment_id); });

// ---------- weighing a second opinion: what moved you, and why ----------

route("POST", "/challenges/{id}/weigh", async ({ id }, b) => {
  const ch = need("challenge", id, "second opinion");
  if (!["moves", "not", "unsure"].includes(b.stance)) fail("Pick whether it moves you.");
  const index = Number(b.index);
  if (!(index >= 0 && index < ((ch.blind && ch.blind.explanations) || []).length)) fail("No such possibility.");
  await ins("weigh", { challenge_id: ch.id, index, stance: b.stance, reason: String(b.reason || "").trim() });
  const e = ch.experiment_id || get("commitment", ch.commitment_id).experiment_id;
  return exp(e);
});
route("GET", "/projects/{pid}/judgment", ({ pid }) => judgment(recs, Number(pid)));

// ---------- lab admin: one shape of route for each kind of record ----------

const clean = (v) => (typeof v === "string" ? v.trim() : v);
function crud(kind, plural, fields, check) {
  const pick = (b) => Object.fromEntries(fields.filter((f) => f in b).map((f) => [f, clean(b[f])]));
  const list = (pid) => all(kind).filter((r) => r.project_id === Number(pid)).sort((a, c) => (a.created_at < c.created_at ? -1 : 1));
  route("GET", `/projects/{pid}/${plural}`, ({ pid }) => list(pid));
  route("POST", `/projects/{pid}/${plural}`, async ({ pid }, b) => {
    const f = pick(b);
    if (check) check(f, null, Number(pid));
    await ins(kind, { project_id: Number(pid), ...f });
    return list(pid);
  });
  route("PUT", `/${plural}/{id}`, async ({ id }, b) => {
    const r = need(kind, id);
    const f = pick(b);
    if (check) check({ ...r, ...f }, r, r.project_id);
    await upd(r, f);
    return list(r.project_id);
  });
  route("DELETE", `/${plural}/{id}`, async ({ id }) => { const r = need(kind, id); await del(r); return list(r.project_id); });
}
const needName = (key, msg) => (f) => { if (!String(f[key] || "").trim()) fail(msg); };
crud("training", "trainings", ["name", "type", "room", "signed_by", "date", "expires", "status", "notes"], needName("name", "Name the training or induction."));
crud("rota", "rotas", ["task", "who", "due", "done", "repeat"], needName("task", "Name the duty."));
crud("approval", "approvals", ["what", "approver", "requested_on", "status", "notes"], needName("what", "Say what needs approving."));
crud("contact", "contacts", ["role", "name", "email"], (f) => {
  needName("role", "Give the role, like lab manager.")(f);
  if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) fail("That email address does not look right.");
});
crud("checklist", "checklists", ["name", "items", "when"], (f) => {
  needName("name", "Name the checklist.")(f);
  if (f.items && !Array.isArray(f.items)) fail("Items must be a list.");
});
crud("check_log", "check_logs", ["checklist_id", "date", "done", "note"]);
crud("plan", "plans", ["weekday", "start", "end", "type", "label"], (f) => {
  if (!["maker", "manager"].includes(f.type)) fail("A block is maker or manager time.");
  if (!(f.start < f.end)) fail("A block has to end after it starts.");
});
const mins = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
crud("booking", "bookings", ["resource", "start", "end", "buffer_min", "purpose", "experiment_id"], (f, old, pid) => {
  needName("resource", "Say what you are booking.")(f);
  if (!f.start || !f.end || !(f.start < f.end)) fail("A booking needs a start and an end, in that order.");
  const pad = (x) => Number(x.buffer_min || 0) * 60000;
  const clash = all("booking").find((x) => x.project_id === pid && (!old || x.id !== old.id) && x.resource === f.resource
    && Date.parse(x.start) < Date.parse(f.end) + pad(f) && Date.parse(f.start) < Date.parse(x.end) + pad(x));
  if (clash) fail(`That overlaps ${clash.purpose || "another booking"} on ${clash.resource}, counting the cleaning or UV time after it.`);
});
crud("user_template", "templates_mine", ["name", "who", "context", "protocol", "glossary", "caution"], needName("name", "Name the template."));

route("PUT", "/lines/{id}/min", async ({ id }, b) => { const l = need("cell_line", id, "cell line"); await upd(l, { min_vials: b.min_vials === "" || b.min_vials == null ? null : Number(b.min_vials) }); return lines(l.project_id); });

// A draft to the lab manager when a line runs short; it is never sent from here.
route("POST", "/lines/{id}/alert_draft", async ({ id }) => {
  const l = lineBundle(need("cell_line", id, "cell line"));
  const mgr = all("contact").find((c) => c.project_id === l.project_id && /lab manager/i.test(c.role) && c.email);
  if (!mgr) fail("Add the lab manager's email under Lab, Contacts first.");
  const m = await platform.use("mcp");
  if (!m) fail("Gmail is not connected to Benchcraft yet.");
  const where = all("vial").filter((v) => v.cell_line_id === l.id && !v.removed_at).map((v) => {
    const b = get("box", v.box_id), st = b && get("storage", b.storage_id);
    return `${st ? st.name + ", " : ""}${b ? b.label : ""} ${String.fromCharCode(65 + v.row)}${v.col + 1}${v.passage ? ` (P${v.passage})` : ""}`;
  });
  const body = `Hi ${mgr.name || ""},\n\n${l.name} is down to ${l.vials_left} vial${l.vials_left === 1 ? "" : "s"}${l.min_vials ? `, below the ${l.min_vials} we keep` : ""}.\n\n${where.length ? "Where they are:\n" + where.map((w) => "  " + w).join("\n") + "\n\n" : ""}Thanks`;
  try {
    const r = await m.callTool("Gmail", "create_draft", { to: [mgr.email], subject: `${l.name}: ${l.vials_left} vial${l.vials_left === 1 ? "" : "s"} left`, body });
    const d = r.payload ?? JSON.parse(r.content?.[0]?.text || "{}");
    return { url: d.viewUrl || "", to: mgr.email };
  } catch (e) {
    if (e.code === "server_not_connected") fail("Connect Gmail in claude.ai Settings, Connectors, then try again.");
    fail(`Gmail said no (${e.code || e.message}).`);
  }
});

// ---------- today: what needs you, gathered from everything else ----------

route("GET", "/projects/{pid}/today", ({ pid }) => {
  pid = Number(pid);
  const now = new Date(), day = now.toISOString().slice(0, 10), weekday = now.getDay();
  const soon = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const exps = all("experiment").filter((e) => e.project_id === pid).map((e) => exp(e.id));
  const next = [], waiting = [];
  for (const e of exps) {
    const c = e.commitments[e.commitments.length - 1];
    if (!c) continue;
    const r = c.challenges.flatMap((ch) => ch.responses).pop();
    const step = (r && r.chosen_next) || c.proposed_next;
    if (step && !all("experiment").some((x) => x.parent_experiment_id === e.id)) next.push({ experiment_id: e.id, title: e.title, step, since: c.locked_at.slice(0, 10) });
    if ((!c.resolution || c.resolution.verdict === "unresolved") && (Date.now() - Date.parse(c.locked_at)) > 3 * 86400000) {
      waiting.push({ experiment_id: e.id, title: e.title, since: c.locked_at.slice(0, 10), confidence: c.confidence });
    }
  }
  const todos = all("todo").filter((t) => !t.trashed_at && t.kind_of !== "divider");
  const lineList = lines(pid);
  return {
    date: day,
    blocks: all("plan").filter((b) => b.project_id === pid && Number(b.weekday) === weekday).sort((a, b) => mins(a.start) - mins(b.start)),
    allPlans: all("plan").filter((b) => b.project_id === pid).sort((a, b) => Number(a.weekday) - Number(b.weekday) || mins(a.start) - mins(b.start)),
    bookings: all("booking").filter((b) => b.project_id === pid && b.end.slice(0, 10) >= day && b.start.slice(0, 10) <= soon).sort((a, b) => (a.start < b.start ? -1 : 1)),
    in_progress: todos.filter((t) => t.status === "progress").slice(0, 8),
    due: todos.filter((t) => t.status !== "done" && t.due && t.due <= soon).sort((a, b) => (a.due < b.due ? -1 : 1)),
    next, waiting,
    low_reagents: listReagents(pid).filter((r) => r.status !== "ok"),
    short_lines: lineList.filter((l) => l.min_vials != null && l.vials_left < l.min_vials),
    trainings: all("training").filter((t) => t.project_id === pid && (t.status !== "done" || (t.expires && t.expires <= soon))),
    rota: all("rota").filter((r) => r.project_id === pid && !r.done && r.due && r.due <= soon),
    approvals: all("approval").filter((a) => a.project_id === pid && a.status !== "approved" && a.status !== "declined"),
    checklists: all("checklist").filter((c) => c.project_id === pid).map((c) => ({ ...c, done_today: all("check_log").some((l) => l.checklist_id === c.id && l.date === day) })),
    judgment: judgment(recs, pid),
    standing: standing(recs, pid),
    questions: all("question").filter((x) => x.project_id === pid && (!x.status || ["open", "pursuing"].includes(x.status))),
    purpose: purposes(pid)[0] || null,
    profile: (all("setting")[0] || {}).profile || null,
    record: (() => {
      const es = all("experiment").filter((e) => e.project_id === pid).map((e) => exp(e.id));
      const withReading = es.filter((e) => e.commitments.length).length;
      const resolved = es.filter((e) => e.commitments.some((c) => c.resolution && c.resolution.verdict !== "unresolved")).length;
      const flagged = es.flatMap((e) => [...(e.early_challenges || []), ...e.commitments.flatMap((c) => c.challenges)]).reduce((n, ch) => n + ((ch.blind && ch.blind.missing_controls) || []).length, 0);
      return { entries: es.length, with_reading: withReading, resolved, missing_controls_flagged: flagged, with_data: es.filter((e) => e.datasets.length || (e.figures || []).length).length };
    })(),
    calibration: calibration(recs, pid),
  };
});

// ---------- sharing one entry, as a Google Doc in your Drive ----------

function entryMarkdown(e) {
  const out = [`# ${e.title}`, ""];
  if (e.question) out.push(`**Question:** ${e.question}`, "");
  const ctx = Object.entries(e.context || {});
  if (ctx.length) out.push(ctx.map(([k, v]) => `- ${k}: ${v}`).join("\n"), "");
  const steps = e.notes.filter((n) => n.source === "protocol");
  if (steps.length) {
    out.push("## Protocol", "");
    for (const n of steps) { out.push(`- ${n.body}`); for (const a of n.annotations || []) out.push(`  - what I did: ${a.body}`); }
    out.push("");
  }
  const notes = e.notes.filter((n) => n.source !== "protocol");
  if (notes.length) out.push("## Notes", "", ...notes.map((n) => `- ${n.created_at.slice(0, 10)}: ${n.body}`), "");
  if (e.reagents.length) out.push("## Reagents", "", ...e.reagents.map((u) => `- ${u.name}${u.lot ? `, lot ${u.lot}` : ""}${u.amount ? `, ${u.amount} ${u.unit || ""}` : ""}`), "");
  if ((e.cell_events || []).length) out.push("## Cell lines", "", ...e.cell_events.map((c) => `- ${c.line_name} ${c.type}${c.passage ? ` P${c.passage}` : ""}, ${c.date || c.created_at.slice(0, 10)}`), "");
  if (e.datasets.length) out.push("## Data", "", ...e.datasets.map((d) => `- ${d.label || d.filename}${d.drive_url ? ` (${d.drive_url})` : ""}`), "");
  if ((e.figures || []).length) out.push("## Figures", "", ...e.figures.map((f) => `- ${f.caption}${f.url ? ` (${f.url})` : ""}`), "");
  for (const c of e.commitments) {
    out.push(`## My reading, ${c.locked_at.slice(0, 10)}`, "", c.interpretation, "");
    if (c.observed) out.push(`**Observed:** ${c.observed}`, "");
    if (c.confidence != null) out.push(`**Confidence:** ${c.confidence}/100`, "");
    if (c.resolution && c.resolution.verdict !== "unresolved") out.push(`**How it turned out:** ${c.resolution.verdict}${c.resolution.notes ? `, ${c.resolution.notes}` : ""}`, "");
  }
  return out.join("\n");
}
route("POST", "/experiments/{id}/share", async ({ id }) => {
  const e = exp(id) || fail("No such experiment");
  const f = await drive("create_file", { title: `${e.title} (Benchcraft entry)`, textContent: entryMarkdown(e), contentMimeType: "text/markdown" });
  await upd(get("experiment", e.id), { shared_doc: f.viewUrl || "", shared_at: now() });
  return { url: f.viewUrl || "" };
});

// ---------- decks that update instead of starting over ----------

const decks = (pid) => all("deck").filter((d) => d.project_id === Number(pid)).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
route("GET", "/projects/{pid}/decks", ({ pid }) => decks(pid));
route("POST", "/projects/{pid}/decks", async ({ pid }, b) => {
  const old = b.id ? get("deck", b.id) : null;
  const f = { title: b.deck.title, scope: b.scope || {}, deck: b.deck, source_hash: b.source_hash || "", updated_at: now() };
  if (old) await upd(old, f); else await ins("deck", { project_id: Number(pid), drive_id: "", drive_url: "", ...f });
  return decks(pid);
});
async function archiveFolder() {
  const st = all("setting")[0] || {};
  if (st.archive_folder) return st.archive_folder;
  const f = await drive("create_file", { title: "Benchcraft, earlier versions", contentMimeType: "application/vnd.google-apps.folder" });
  if (st.id) await upd(st, { archive_folder: f.id }); else await ins("setting", { ai: false, archive_folder: f.id });
  return f.id;
}
route("POST", "/decks/{id}/to_drive", async ({ id }, b) => {
  const d = need("deck", id, "deck");
  const f = await drive("create_file", { title: d.title, base64Content: b.base64, contentMimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  if (d.drive_id) {
    try { await drive("update_file", { fileId: d.drive_id, parentId: await archiveFolder(), title: `${d.title} (${(d.drive_saved_at || d.updated_at).slice(0, 10)})` }); } catch { /* the old copy stays where it was */ }
  }
  await upd(get("deck", d.id), { drive_id: f.id, drive_url: f.viewUrl || "", drive_saved_at: now() });
  return { id: f.id, url: f.viewUrl || "" };
});

// ---------- Google Calendar (not connected in the web app yet; see planning/) ----------

const CAL = "Google Calendar";
const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T00:00:00`;
// False once this server has said it has no Google Calendar (a 404), so it is not asked again.
let calHere = true;
async function cal(tool, args) {
  const m = calHere && await platform.use("mcp");
  if (!m) fail("not_connected");
  try {
    const r = await m.callTool(CAL, tool, args);
    return r.payload ?? JSON.parse(r.content?.[0]?.text || "null");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e.code === "server_not_connected") fail("not_connected");
    if (e.code === "unknown_tool" || e.code === "http_404") { calHere = false; fail("not_connected"); }
    if (e.code === "not_granted") fail("not_granted");
    fail(`Google Calendar said no (${e.code || e.message}).`);
  }
}
// Every source a viewer has: their Google calendars and any calendar links kept by the helper on their Mac.
route("GET", "/calendar/day", async (_, __, q) => {
  const d = q.get("date") ? new Date(q.get("date") + "T12:00:00") : new Date();
  const next = new Date(d.getTime() + 86400000);
  const hidden = new Set(((all("setting")[0] || {}).hidden_calendars) || []);
  const events = [], sources = [];
  try {
    const cals = (((await cal("list_calendars", { pageSize: 50 })) || {}).calendars || []).slice(0, 15);
    const ids = cals.length ? cals : [{ id: "primary", summary: "Google Calendar" }];
    for (const c of ids) {
      const on = !hidden.has(c.id);
      sources.push({ kind: "google", id: c.id, name: c.summary || c.id, on });
      if (!on) continue;
      try {
        const out = await cal("list_events", { calendarId: c.id, startTime: localIso(d), endTime: localIso(next), orderBy: "startTime", pageSize: 50 });
        for (const e of (out && out.events) || []) if (e.status !== "cancelled") events.push({
          calendar: c.summary || "Google", title: e.summary || "busy", start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date,
          allDay: !e.start?.dateTime, link: e.htmlLink || "",
        });
      } catch { /* one calendar failing does not hide the others */ }
    }
  } catch (e) { sources.push({ kind: "google", error: e.message }); }
  try {
    const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const out = await zot("calendar_feed_events", { date: ymd });
    for (const e of out.events || []) events.push({ ...e, link: "" });
    const names = (await zot("calendar_feeds")).feeds || [];
    for (const f of names) sources.push({ kind: "link", name: f.name, on: true, error: ((out.errors || []).find((x) => x.calendar === f.name) || {}).error || "" });
  } catch (e) { sources.push({ kind: "link", error: e.message }); }
  if (!events.length && sources.every((x) => x.error)) fail(sources.some((x) => /not_connected/.test(x.error || "")) ? "not_connected" : (sources[0] || {}).error || "not_connected");
  events.sort((a, b) => (a.start < b.start ? -1 : 1));
  return { events, sources };
});
route("PUT", "/calendar/hidden", async (_, b) => {
  const st = all("setting")[0];
  const hidden = Array.isArray(b.hidden) ? b.hidden.map(String) : [];
  if (st) await upd(st, { hidden_calendars: hidden }); else await ins("setting", { ai: false, hidden_calendars: hidden });
  return { hidden };
});
route("GET", "/calendar/links", async () => (await zot("calendar_feeds")).feeds || []);
route("POST", "/calendar/links", async (_, b) => {
  if (!String(b.name || "").trim() || !/^(https|webcal):\/\//.test(String(b.url || "").trim())) fail("Give the calendar a name and paste its https or webcal link.");
  return (await zot("calendar_feed_add", { name: String(b.name).trim(), url: String(b.url).trim() })).feeds || [];
});
route("DELETE", "/calendar/links", async (_, b) => (await zot("calendar_feed_remove", { name: String(b.name || "") })).feeds || []);
route("POST", "/calendar/protect", async (_, b) => {
  if (!b.date || !b.start || !b.end) fail("Pick the day and the times.");
  const e = await cal("create_event", {
    summary: b.label || "Bench time", startTime: `${b.date}T${b.start}:00`, endTime: `${b.date}T${b.end}:00`,
    availability: "AVAILABILITY_BUSY", description: "Maker time, protected from Benchcraft.",
  });
  return { link: (e && e.htmlLink) || "" };
});

// ---------- advice from anyone, weighed on its reasons ----------

const SOURCES = ["supervisor", "peer", "paper", "protocol", "model", "other"];
route("POST", "/experiments/{id}/advice", async ({ id }, b) => {
  const e = need("experiment", id, "experiment");
  if (!String(b.said || "").trim()) fail("Write down what the advice was.");
  await ins("advice", { experiment_id: e.id, source_type: SOURCES.includes(b.source_type) ? b.source_type : "other", source_name: String(b.source_name || "").trim(),
    said: String(b.said).trim(), their_reason: String(b.their_reason || "").trim(), stance: null, my_reason: "", weighed_at: null });
  return exp(e.id);
});
route("PUT", "/advice/{id}", async ({ id }, b) => {
  const a = need("advice", id, "advice");
  const f = {};
  if ("stance" in b) { if (b.stance && !["moves", "not", "unsure"].includes(b.stance)) fail("Pick whether it moves you."); f.stance = b.stance || null; f.weighed_at = now(); }
  if ("my_reason" in b) f.my_reason = String(b.my_reason || "").trim();
  if ("outcome" in b) f.outcome = String(b.outcome || "").trim();
  await upd(a, f);
  return exp(a.experiment_id);
});
route("DELETE", "/advice/{id}", async ({ id }) => { const a = need("advice", id, "advice"); await delLogged(a, a.experiment_id, a.said); return exp(a.experiment_id); });

// ---------- what the work is for, kept as versions ----------

const purposes = (pid) => all("purpose").filter((p) => p.project_id === Number(pid)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
route("GET", "/projects/{pid}/purpose", ({ pid }) => ({ current: purposes(pid)[0] || null, history: purposes(pid).slice(1) }));
route("POST", "/projects/{pid}/purpose", async ({ pid }, b) => {
  if (!String(b.text || "").trim()) fail("Write a sentence or two.");
  await ins("purpose", { project_id: Number(pid), text: String(b.text).trim(), why_changed: String(b.why_changed || "").trim() });
  return { current: purposes(pid)[0], history: purposes(pid).slice(1) };
});

// ---------- an entry's full history, oldest first ----------

route("GET", "/experiments/{id}/history", ({ id }) => {
  const e = need("experiment", id, "experiment");
  const eid = e.id, rows = [];
  const push = (at, what, detail, kind) => { if (at) rows.push({ at, what, detail: String(detail || ""), kind }); };
  push(e.created_at, "entry started", e.title, "entry");
  for (const n of all("note").filter((x) => x.experiment_id === eid)) {
    push(n.created_at, n.source === "protocol" ? "protocol step" : "note", n.body, "note");
    if (n.removed_at) push(n.removed_at, "note removed", n.body, "removed");
    for (const a of all("step_note").filter((x) => x.note_id === n.id)) push(a.created_at, "step annotated", a.body, "note");
  }
  const commits = all("commitment").filter((c) => c.experiment_id === eid);
  for (const c of commits) {
    push(c.locked_at, "reading saved", c.interpretation, "reading");
    for (const r of all("resolution").filter((x) => x.commitment_id === c.id)) push(r.created_at, `outcome: ${r.verdict}`, r.notes, "reading");
  }
  const cids = new Set(commits.map((c) => c.id));
  for (const ch of all("challenge").filter((x) => x.experiment_id === eid || cids.has(x.commitment_id))) {
    push(ch.created_at, "second opinion", (ch.blind.explanations || []).map((x) => x.label).join("; "), "opinion");
    for (const w of all("weigh").filter((x) => x.challenge_id === ch.id)) push(w.created_at, `weighed possibility ${w.index + 1}: ${w.stance}`, w.reason, "opinion");
    for (const r of all("response").filter((x) => x.challenge_id === ch.id)) push(r.created_at, `your take: ${r.stance}`, r.reasoning, "opinion");
  }
  for (const a of all("advice").filter((x) => x.experiment_id === eid)) {
    push(a.created_at, `advice from ${a.source_type}${a.source_name ? `, ${a.source_name}` : ""}`, a.said, "advice");
    if (a.weighed_at) push(a.weighed_at, `advice weighed: ${a.stance}`, a.my_reason, "advice");
  }
  for (const u of all("reagent_use").filter((x) => x.experiment_id === eid)) push(u.created_at, `used ${(get("reagent", u.reagent_id) || {}).name || "a reagent"}`, u.amount ? `${u.amount}` : u.note, "stock");
  for (const ev of all("line_event").filter((x) => x.experiment_id === eid)) push(ev.created_at, `${(get("cell_line", ev.cell_line_id) || {}).name || "cell line"} ${ev.type}`, ev.passage ? `P${ev.passage}` : ev.note, "stock");
  for (const d of all("dataset").filter((x) => x.experiment_id === eid)) push(d.created_at, "data attached", d.label || d.filename, "data");
  for (const f of all("figure").filter((x) => x.experiment_id === eid)) push(f.created_at, "figure attached", f.caption, "data");
  for (const k of all("ink_note").filter((x) => x.experiment_id === eid)) push(k.created_at, "handwritten note", "", "note");
  for (const h of all("highlight").filter((x) => x.experiment_id === eid)) push(h.created_at, "highlighted", h.body, "note");
  for (const x of all("event").filter((x) => x.experiment_id === eid)) push(x.created_at, x.what, x.detail, "removed");
  if (e.shared_at) push(e.shared_at, "shared to Drive", e.shared_doc, "entry");
  return rows.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
});

// ---------- search across the whole notebook ----------

route("GET", "/projects/{pid}/search", ({ pid }, _, q) => {
  pid = Number(pid);
  const term = (q.get("q") || "").trim().toLowerCase();
  if (term.length < 2) return [];
  const words = term.split(/\s+/);
  const hit = (...xs) => { const t = xs.filter(Boolean).join(" ").toLowerCase(); return words.every((w) => t.includes(w)); };
  const snip = (t) => { t = String(t || ""); const i = t.toLowerCase().indexOf(words[0]); return (i > 40 ? "…" : "") + t.slice(Math.max(0, i - 40), i + 120); };
  const exps = all("experiment").filter((e) => e.project_id === pid);
  const eids = new Set(exps.map((e) => e.id));
  const title = (id) => (get("experiment", id) || {}).title || "";
  const out = [];
  for (const e of exps) if (hit(e.title, e.question, Object.entries(e.context || {}).flat().join(" "))) out.push({ kind: "entry", title: e.title, snippet: snip(e.question || Object.entries(e.context || {}).map(([k, v]) => `${k}: ${v}`).join(", ")), experiment_id: e.id });
  for (const n of all("note").filter((n) => eids.has(n.experiment_id) && !n.removed_at && hit(n.body))) out.push({ kind: n.source === "protocol" ? "protocol" : "note", title: title(n.experiment_id), snippet: snip(n.body), experiment_id: n.experiment_id });
  for (const c of all("commitment").filter((c) => eids.has(c.experiment_id) && hit(c.interpretation, c.observed, c.expected, c.surprise))) out.push({ kind: "reading", title: title(c.experiment_id), snippet: snip(c.interpretation), experiment_id: c.experiment_id });
  for (const a of all("advice").filter((a) => eids.has(a.experiment_id) && hit(a.said, a.their_reason, a.my_reason, a.source_name))) out.push({ kind: "advice", title: title(a.experiment_id), snippet: snip(a.said), experiment_id: a.experiment_id });
  for (const f of all("figure").filter((f) => eids.has(f.experiment_id) && hit(f.caption, f.path))) out.push({ kind: "figure", title: title(f.experiment_id), snippet: f.caption, experiment_id: f.experiment_id });
  for (const d of all("dataset").filter((d) => d.project_id === pid && hit(d.label, d.filename, (d.columns || []).map((c) => c.name).join(" ")))) out.push({ kind: "data", title: d.label || d.filename, snippet: (d.columns || []).map((c) => c.name).slice(0, 8).join(", "), experiment_id: d.experiment_id });
  for (const r of listReagents(pid).filter((r) => hit(r.name, r.supplier, r.catalogue, r.lot, r.location))) out.push({ kind: "reagent", title: r.name, snippet: [r.lot && `lot ${r.lot}`, r.location].filter(Boolean).join(", "), tool: "bench" });
  for (const l of lines(pid).filter((l) => hit(l.name, l.source, l.notes))) out.push({ kind: "cell line", title: l.name, snippet: `${l.vials_left} vials`, tool: "freezer" });
  for (const t of all("todo").filter((t) => !t.trashed_at && hit(t.title, t.body))) out.push({ kind: "to-do", title: t.title, snippet: snip(t.body), tool: "todo" });
  for (const g of glossary(pid).filter((g) => hit(g.term, g.plain))) out.push({ kind: "term", title: g.term, snippet: g.plain, tool: "glossary" });
  return out.slice(0, 60);
});

// ---------- the week, compiled from the record without a model ----------

// Everything the researcher did in this project in one local Monday-to-Sunday week.
// Records without a project of their own (to-dos, cell-line events) count only through
// an entry or a cell line that belongs to this project.
function weekRecord(pid, w) {
  const inW = (t) => inWeek(w, t);
  const exps = all("experiment").filter((e) => e.project_id === pid);
  const eids = new Set(exps.map((e) => e.id));
  const lineIds = new Set(all("cell_line").filter((l) => l.project_id === pid).map((l) => l.id));
  const touched = new Map();
  const touch = (eid, what) => { if (!eids.has(eid)) return; const t = touched.get(eid) || { experiment_id: eid, title: (get("experiment", eid) || {}).title, did: [] }; t.did.push(what); touched.set(eid, t); };
  for (const e of exps) if (inW(e.created_at)) touch(e.id, "started");
  for (const n of all("note").filter((n) => inW(n.created_at) && !n.removed_at)) touch(n.experiment_id, "note");
  const readings = all("commitment").filter((c) => eids.has(c.experiment_id) && inW(c.locked_at));
  for (const c of readings) touch(c.experiment_id, "reading");
  const outcomes = all("resolution").filter((r) => inW(r.created_at)).map((r) => ({ ...r, c: get("commitment", r.commitment_id) })).filter((r) => r.c && eids.has(r.c.experiment_id));
  for (const r of outcomes) touch(r.c.experiment_id, `outcome ${r.verdict}`);
  const uses = all("reagent_use").filter((u) => inW(u.created_at) && (!u.experiment_id || eids.has(u.experiment_id)));
  const byReagent = {};
  for (const u of uses) { const r = get("reagent", u.reagent_id); if (!r || r.project_id !== pid) continue; const k = r.name; (byReagent[k] ||= { name: k, unit: r.unit || "", amount: 0, n: 0 }); byReagent[k].amount += u.amount || 0; byReagent[k].n += 1; }
  return {
    from: w.from, to: w.to,
    entries: [...touched.values()],
    readings: readings.map((c) => ({ experiment_id: c.experiment_id, title: (get("experiment", c.experiment_id) || {}).title, interpretation: c.interpretation, confidence: c.confidence, surprise: c.surprise || "" })),
    outcomes: outcomes.map((r) => ({ experiment_id: r.c.experiment_id, title: (get("experiment", r.c.experiment_id) || {}).title, verdict: r.verdict, notes: r.notes, confidence: r.c.confidence })),
    advice: all("advice").filter((a) => eids.has(a.experiment_id) && (inW(a.created_at) || inW(a.weighed_at))).map((a) => ({ experiment_id: a.experiment_id, title: (get("experiment", a.experiment_id) || {}).title, source: a.source_type, source_name: a.source_name || "", said: a.said, stance: a.stance, my_reason: a.my_reason })),
    reagents: Object.values(byReagent),
    cells: all("line_event").filter((e) => lineIds.has(e.cell_line_id) && inW(e.date || e.created_at)).map((e) => ({ line: (get("cell_line", e.cell_line_id) || {}).name, type: e.type, passage: e.passage, date: e.date })).filter((x) => x.line),
    done: all("todo").filter((t) => !t.trashed_at && t.status === "done" && eids.has(t.experiment_id) && inW(t.updated_at)).map((t) => t.title),
    next: (() => { const out = []; for (const e of exps) { const b = exp(e.id); const c = b.commitments[b.commitments.length - 1]; if (c && c.proposed_next) out.push({ experiment_id: e.id, title: b.title, step: c.proposed_next }); } return out; })(),
  };
}

route("GET", "/projects/{pid}/week", ({ pid }, _, q) => weekRecord(Number(pid), weekOf(q.get("end") || undefined)));

// ---------- claims: what you stand behind, what it rests on, and every challenge to it ----------

const BASES = ["own", "relied", "agent"];
const BY = ["me", "colleague", "reviewer", "agent"];
const OUTCOMES = ["stands", "revised", "withdrawn"];
const claimOut = (c) => claimView(recs, get("claim", c.id) || c);
const claimFields = (b) => {
  const f = {};
  if ("rests_on" in b) f.rests_on = (Array.isArray(b.rests_on) ? b.rests_on : []).filter((r) => r && r.k && r.id != null).map((r) => ({ k: String(r.k), id: String(r.id), label: String(r.label || "").slice(0, 200) }));
  for (const k of ["my_account", "relied_on", "why_trust"]) if (k in b) f[k] = String(b[k] || "").trim();
  if ("basis" in b) f.basis = BASES.includes(b.basis) ? b.basis : "own";
  if ("question_id" in b) f.question_id = b.question_id ? Number(b.question_id) : null;
  return f;
};
// The text of everything a claim can point at, looked up fresh so edits and removals show.
function claimSources(c) {
  const out = {};
  const e = c.experiment_id ? exp(c.experiment_id) : null;
  if (!e) return out;
  for (const n of e.notes) out[`note:${n.id}`] = n.body;
  for (const d of e.datasets) out[`dataset:${d.id}`] = (d.label || d.filename) + ((d.columns || []).length ? ` (${(d.columns || []).filter((x) => x.numeric).map((x) => `${x.name} mean ${x.mean}, n=${x.n}`).slice(0, 6).join("; ")})` : "");
  for (const f of e.figures || []) out[`figure:${f.id}`] = `figure: ${f.caption}`;
  for (const r of e.commitments) out[`reading:${r.id}`] = `their reading on ${r.locked_at.slice(0, 10)}: ${r.interpretation}. Observed: ${r.observed}`;
  for (const a of e.advice || []) out[`advice:${a.id}`] = `${a.source_type}${a.source_name ? ` ${a.source_name}` : ""} said: ${a.said}${a.their_reason ? `, because ${a.their_reason}` : ""}`;
  for (const p of e.papers) out[`paper:${p.zotero_key}`] = `a paper in their library (${p.zotero_key})`;
  for (const ch of [...(e.early_challenges || []), ...e.commitments.flatMap((x) => x.challenges)]) (ch.blind.explanations || []).forEach((x, i) => { out[`opinion:${ch.id}.${i}`] = `an AI second opinion suggested: ${x.label}. ${x.statement}`; });
  return out;
}
const claimEvent = (c, type, f) => insChained("claim_event", { claim_id: c.id, type, created_at: now(), ...f });

route("GET", "/projects/{pid}/claims", ({ pid }, _, q) => {
  const eid = q.get("experiment_id");
  return claimsOf(recs, (c) => c.project_id === Number(pid) && (!eid || c.experiment_id === Number(eid)))
    .map((c) => ({ ...c, entry_title: c.experiment_id ? (get("experiment", c.experiment_id) || {}).title || "" : "" }));
});
route("POST", "/projects/{pid}/claims", async ({ pid }, b) => {
  const text = String(b.text || "").trim();
  if (!text) fail("Write the claim in a sentence.");
  if (b.experiment_id) need("experiment", b.experiment_id, "experiment");
  const c = await ins("claim", { project_id: Number(pid), experiment_id: b.experiment_id ? Number(b.experiment_id) : null, text, status: "standing", rests_on: [], basis: "own", my_account: "", relied_on: "", why_trust: "", question_id: null, ...claimFields(b), from: b.from || null });
  await claimEvent(c, "asserted", { text, basis: c.basis });
  return claimOut(c);
});
route("PUT", "/claims/{id}", async ({ id }, b) => { const c = need("claim", id); await upd(c, claimFields(b)); return claimOut(c); });
route("DELETE", "/claims/{id}", async ({ id }) => {
  const c = need("claim", id);
  if (claimOut(c).challenges.length) fail("This claim has been challenged, so it stays on the record. Withdraw it instead.");
  await del(c);
  return { deleted: c.id };
});
route("POST", "/claims/{id}/revise", async ({ id }, b) => {
  const c = need("claim", id);
  const text = String(b.text || "").trim();
  if (!text || text === c.text) fail("Write the new wording.");
  await claimEvent(c, "revised", { text: String(b.reason || "").trim(), old_text: c.text, new_text: text });
  await upd(c, { text, status: "standing" });
  return claimOut(c);
});
route("POST", "/claims/{id}/withdraw", async ({ id }, b) => {
  const c = need("claim", id);
  if (!String(b.reason || "").trim()) fail("Say why you are withdrawing it. That is the part worth keeping.");
  await claimEvent(c, "withdrawn", { text: String(b.reason).trim() });
  await upd(c, { status: "withdrawn" });
  return claimOut(c);
});
route("POST", "/claims/{id}/restate", async ({ id }, b) => {
  const c = need("claim", id);
  if (!String(b.reason || "").trim()) fail("Say what changed.");
  await claimEvent(c, "restated", { text: String(b.reason).trim() });
  await upd(c, { status: "standing" });
  return claimOut(c);
});
route("POST", "/claims/{id}/challenges", async ({ id }, b) => {
  const c = need("claim", id);
  const by = BY.includes(b.by_type) && b.by_type !== "agent" ? b.by_type : "me";
  if (!String(b.text || "").trim()) fail("Write the challenge.");
  await claimEvent(c, "challenged", { by_type: by, by_name: String(b.by_name || "").trim(), text: String(b.text).trim() });
  return claimOut(c);
});
// The agent questions the claim, and is shown its own earlier challenges and how they were answered.
route("POST", "/claims/{id}/agent_challenge", async ({ id }) => {
  const c = need("claim", id);
  const v = claimOut(c);
  const earlier = v.challenges.filter((x) => x.by_type === "agent").map((x) => ({
    date: x.created_at.slice(0, 10), asked: x.text,
    answer: x.answer ? x.answer.text : "", outcome: x.answer ? x.answer.outcome : "", new_text: x.answer ? x.answer.new_text || "" : "",
  }));
  const qn = c.question_id ? get("question", c.question_id) : null;
  const e = c.experiment_id ? exp(c.experiment_id) : null;
  const out = await ask(P.claimChallengeInput(c, e, claimSources(c), earlier, qn ? qn.text : ""), { check: P.checkClaimChallenge });
  await claimEvent(c, "challenged", { by_type: "agent", by_name: platform.aiLabel(), text: out.questions.join("\n"), weakest_link: out.weakest_link, would_withdraw_if: out.would_withdraw_if, on_earlier: out.on_earlier });
  return claimOut(c);
});
route("POST", "/claim_events/{id}/answer", async ({ id }, b) => {
  const ev = need("claim_event", id, "challenge");
  if (ev.type !== "challenged") fail("Only a challenge can be answered.");
  const c = need("claim", ev.claim_id);
  if (claimOut(c).challenges.find((x) => x.id === ev.id).answer) fail("You already answered this one. Add a new challenge to reopen it.");
  if (!OUTCOMES.includes(b.outcome)) fail("Say whether the claim stands, is revised or is withdrawn.");
  const reason = String(b.reason || "").trim();
  if (!reason) fail("Answer it in a sentence or two.");
  const newText = String(b.new_text || "").trim();
  if (b.outcome === "revised" && (!newText || newText === c.text)) fail("Write the revised claim.");
  await claimEvent(c, "answered", { answers: ev.id, outcome: b.outcome, text: reason, ...(b.outcome === "revised" ? { old_text: c.text, new_text: newText } : {}) });
  if (b.outcome === "revised") await upd(c, { text: newText, status: "standing" });
  if (b.outcome === "withdrawn") await upd(c, { status: "withdrawn" });
  return claimOut(c);
});
// A draft to a colleague asking them to find the weak point; it is never sent from here.
route("POST", "/claims/{id}/ask", async ({ id }, b) => {
  const c = need("claim", id);
  const contact = b.contact_id ? need("contact", b.contact_id) : null;
  const email = contact ? contact.email : String(b.email || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || "")) fail("Pick a contact with an email, or type an address.");
  const name = contact ? contact.name : String(b.name || "").trim();
  const m = await platform.use("mcp");
  if (!m) fail("Gmail is not connected to Benchcraft yet.");
  const src = claimSources(c);
  const rests = (c.rests_on || []).map((r) => `  - ${src[`${r.k}:${r.id}`] || r.label}`);
  const body = `Hi ${name || ""},\n\nI'm claiming:\n\n  ${c.text}\n\n${rests.length ? "It rests on:\n" + rests.join("\n") + "\n\n" : ""}${c.my_account ? `How I'd defend it: ${c.my_account}\n\n` : ""}Where is it weakest, and what would make you doubt it?\n\nThanks`;
  try {
    const r = await m.callTool("Gmail", "create_draft", { to: [email], subject: `Could you poke holes in this? ${c.text.slice(0, 60)}`, body });
    const d = r.payload ?? JSON.parse(r.content?.[0]?.text || "{}");
    await claimEvent(c, "asked", { by_type: "colleague", by_name: name || email, text: "" });
    return { url: d.viewUrl || "", to: email, claim: claimOut(c) };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if (e.code === "server_not_connected") fail("Connect Gmail in claude.ai Settings, Connectors, then try again.");
    fail(`Gmail said no (${e.code || e.message}).`);
  }
});
route("GET", "/projects/{pid}/standing", ({ pid }) => standing(recs, Number(pid)));

// Questions you chose to pursue, why they matter to you, and what each one gave you.
crud("question", "questions", ["text", "why", "status", "yielded"], needName("text", "Write the question."));

async function R_get(path) { return api(path); }

export async function api(path, method = "GET", body) {
  await init();
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs || "");
  for (const [m, re, fn] of R) {
    if (m !== method) continue;
    const hit = re.exec(p);
    if (hit) {
      const out = await fn(hit.groups || {}, body || {}, q);
      return JSON.parse(JSON.stringify(out ?? null));
    }
  }
  throw new Error(`Not found: ${method} ${p}`);
}

// ---------- uploads, replacing the multipart routes ----------

export async function uploadDataset(eid, file, kind) {
  const e = need("experiment", eid, "experiment");
  datafiles.check(file.name, file.size);
  const isTable = datafiles.ALLOWED[datafiles.suffixOf(file.name)] === "table";
  const prof = isTable ? datafiles.profile(file.name, await file.text()) : { n_rows: null, n_cols: null, columns: [] };
  const asset = await putFile(file);
  const d = await ins("dataset", {
    project_id: e.project_id, experiment_id: e.id, kind: kind || "other", label: file.name.replace(/\.[^.]+$/, ""),
    filename: file.name, asset_id: asset.id, size_bytes: file.size, n_rows: prof.n_rows, n_cols: prof.n_cols,
    columns: prof.columns, notes: "",
  });
  return { dataset_id: d.id, experiment: exp(e.id) };
}

export async function uploadRecording(eid, file, duration_s = null) {
  need("experiment", eid, "experiment");
  if (!/^(audio|video)\//.test(file.type)) fail(`Unsupported file type '${datafiles.suffixOf(file.name)}'`);
  const asset = await putFile(file);
  const r = await ins("recording", {
    experiment_id: Number(eid), filename: file.name, asset_id: asset.id, duration_s,
    transcript: "", transcript_engine: "", transcript_state: "pending", transcript_error: "",
  });
  return { recording_id: r.id, experiment: exp(eid) };
}

// Words the transcriber listens for (see lib/voice.js); the page keeps it current.
let VOCAB = "";
export const setVocabulary = (s) => { VOCAB = String(s || ""); };
// Voice: a clip is stored and transcribed first, then the page decides where it goes.
export async function transcribeClip(file) {
  if (!/^(audio|video)\//.test(file.type)) fail(`Unsupported file type '${datafiles.suffixOf(file.name)}'`);
  const asset = await putFile(file);
  try {
    const out = await platform.transcription.run(asset.id, VOCAB);
    return { asset_id: asset.id, filename: file.name, text: out.text || "", engine: out.engine || "", duration_s: out.duration_s ?? null };
  } catch (e) { await dropFile(asset.id); fail(e.detail || e.message || "Could not transcribe this clip."); }
}
// A transcribed clip kept as a memo in an entry.
export async function attachClip(eid, clip, duration_s = null) {
  need("experiment", eid, "experiment");
  const r = await ins("recording", {
    experiment_id: Number(eid), filename: clip.filename, asset_id: clip.asset_id, duration_s: duration_s ?? clip.duration_s ?? null,
    transcript: clip.text, transcript_engine: clip.engine, transcript_state: "done", transcript_error: "",
  });
  return { recording_id: r.id, experiment: exp(eid) };
}
export const dropClip = (clip) => dropFile(clip && clip.asset_id);
// What the chosen AI makes of one spoken request.
export const askJSON = (input, check) => ask(input, { json: true, check });

export async function uploadPaper(pid, file) {
  need("project", pid, "project");
  if (datafiles.suffixOf(file.name) !== ".pdf") fail("PDF only for now.");
  let title = file.name.replace(/\.pdf$/i, "").replace(/_/g, " ").trim();
  let authors = "", year = "", doi = "";
  try {
    const { pages, info } = await pdfText(file, 1);
    title = (info.Title || "").trim() || title;
    authors = (info.Author || "").trim();
    const first = (pages[0] || "").slice(0, 3000);
    const m = /\b(10\.\d{4,9}\/[^\s"<>]+)/.exec(first);
    if (m) doi = m[1].replace(/[.,;]+$/, "");
    const y = /\b(19|20)\d{2}\b/.exec(first);
    if (y) year = y[0];
  } catch { /* metadata is optional */ }
  const asset = await putFile(file);
  const r = await ins("uploaded_paper", { project_id: Number(pid), title: title || file.name, filename: file.name, asset_id: asset.id, authors, year, doi, journal: "" });
  return getPaper(`upload:${r.id}`);
}

export const recordingUrl = (r) => fileUrl(get("recording", r.id) || r);
export const datasetRecord = (id) => get("dataset", id);

// ---------- bringing in the old notebook, exported by export_notebook.py ----------

export async function importOldNotebook(dump, { example = false } = {}) {
  await init();
  if (!dump || dump.benchcraft_export !== 1) fail("That is not a Benchcraft export file.");
  if (example && all("project").some((p) => p.example)) fail("The example project is already here.");
  if (!example && all("project").some((p) => p.imported)) fail("Your old notebook has already been brought in.");
  const map = {};
  const to = (table, old) => (old == null ? null : (map[table] || {})[old] ?? null);
  const set = (table, old, id) => { (map[table] ||= {})[old] = id; };
  const rows = (t) => dump[t] || [];
  const strip = (r, ...drop) => { const o = { ...r }; for (const k of ["id", ...drop]) delete o[k]; return o; };
  const parse = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };

  // The example is dated relative to `as_of`; move it so that day is today and the week has content.
  if (example && dump.as_of) dump = shiftDates(dump, Math.round((Date.parse(now().slice(0, 10)) - Date.parse(dump.as_of)) / 86400000));
  const empty = all("project").find((p) => ![...all("experiment"), ...all("folder"), ...all("reagent")].some((e) => e.project_id === p.id));
  for (const p of rows("projects")) {
    const mark = example ? { example: true, name: `Example: ${p.name}` } : { imported: true };
    if (empty) { await upd(empty, { name: p.name, description: p.description, ...mark }); set("projects", p.id, empty.id); }
    else { const n = await ins("project", { ...strip(p), ...mark }); set("projects", p.id, n.id); }
  }
  for (const f of rows("folders")) set("folders", f.id, (await ins("folder", { ...strip(f), project_id: to("projects", f.project_id) })).id);
  for (const e of rows("experiments")) {
    const n = await ins("experiment", { ...strip(e, "context_json", "parent_experiment_id"), project_id: to("projects", e.project_id), folder_id: to("folders", e.folder_id), context: parse(e.context_json, {}), parent_experiment_id: null });
    set("experiments", e.id, n.id);
  }
  for (const e of rows("experiments")) {
    if (e.parent_experiment_id) await upd(get("experiment", to("experiments", e.id)), { parent_experiment_id: to("experiments", e.parent_experiment_id) });
  }
  for (const n of rows("notes")) set("notes", n.id, (await ins("note", { ...strip(n), experiment_id: to("experiments", n.experiment_id), recording_id: null })).id);
  for (const a of rows("step_notes")) await ins("step_note", { ...strip(a), note_id: to("notes", a.note_id) });
  for (const h of rows("highlights")) await ins("highlight", { ...strip(h), experiment_id: to("experiments", h.experiment_id) });
  for (const k of rows("ink_notes")) await ins("ink_note", { ...strip(k), experiment_id: to("experiments", k.experiment_id) });
  for (const r of rows("reagents")) set("reagents", r.id, (await ins("reagent", { ...strip(r), project_id: to("projects", r.project_id) })).id);
  for (const c of rows("reagent_components")) await ins("reagent_component", { ...strip(c), reagent_id: to("reagents", c.reagent_id), source_reagent_id: to("reagents", c.source_reagent_id) });
  for (const u of rows("reagent_uses")) await ins("reagent_use", { ...strip(u), reagent_id: to("reagents", u.reagent_id), experiment_id: to("experiments", u.experiment_id) });
  for (const d of rows("datasets")) set("datasets", d.id, (await ins("dataset", { ...strip(d, "stored_path", "columns_json"), project_id: to("projects", d.project_id), experiment_id: to("experiments", d.experiment_id), columns: parse(d.columns_json, []), asset_id: null })).id);
  for (const g of rows("glossary")) await upsertGlossary(to("projects", g.project_id), g.term, g.plain, g.source, false);
  for (const c of rows("connectors")) set("connectors", c.id, (await ins("connector", { ...strip(c), project_id: to("projects", c.project_id) })).id);
  for (const cc of rows("connector_calls")) await ins("connector_call", { ...strip(cc), connector_id: to("connectors", cc.connector_id), experiment_id: to("experiments", cc.experiment_id) });
  for (const p of rows("uploaded_papers")) set("papers", `upload:${p.id}`, `upload:${(await ins("uploaded_paper", { ...strip(p, "stored_path"), project_id: to("projects", p.project_id), asset_id: null })).id}`);
  const key = (k) => (String(k).startsWith("upload:") ? to("papers", k) : k);
  for (const d of rows("paper_digests")) await ins("paper_digest", { ...strip(d), zotero_key: key(d.zotero_key), experiments: parse(d.experiments, []), methods: parse(d.methods, []), limitations: parse(d.limitations, []) });
  for (const n of rows("paper_notes")) await ins("paper_note", { ...strip(n), zotero_key: key(n.zotero_key) });
  for (const x of rows("experiment_papers")) await ins("experiment_paper", { ...strip(x), experiment_id: to("experiments", x.experiment_id), zotero_key: key(x.zotero_key) });

  // Records beyond the notebook: bench, freezer, lab, to-do. Older exports have none of these.
  const pid = (r) => ({ project_id: to("projects", r.project_id) });
  const eid = (r) => ({ experiment_id: to("experiments", r.experiment_id) });
  for (const r of rows("purposes")) await ins("purpose", { ...strip(r), ...pid(r) });
  for (const r of rows("advice")) await ins("advice", { ...strip(r), ...eid(r) });
  for (const r of rows("storages")) set("storages", r.id, (await ins("storage", { ...strip(r), ...pid(r) })).id);
  for (const r of rows("boxes")) set("boxes", r.id, (await ins("box", { ...strip(r), storage_id: to("storages", r.storage_id) })).id);
  for (const r of rows("cell_lines")) set("cell_lines", r.id, (await ins("cell_line", { ...strip(r, "parent_id"), ...pid(r), parent_id: null })).id);
  for (const r of rows("cell_lines")) if (r.parent_id) await upd(get("cell_line", to("cell_lines", r.id)), { parent_id: to("cell_lines", r.parent_id) });
  for (const r of rows("vials")) await ins("vial", { ...strip(r), box_id: to("boxes", r.box_id), cell_line_id: to("cell_lines", r.cell_line_id), reagent_id: to("reagents", r.reagent_id), removed_for: to("experiments", r.removed_for) });
  for (const r of rows("line_events")) await ins("line_event", { ...strip(r), cell_line_id: to("cell_lines", r.cell_line_id), ...eid(r) });
  for (const [t, kind] of [["trainings", "training"], ["rotas", "rota"], ["approvals", "approval"], ["contacts", "contact"], ["plans", "plan"]]) {
    for (const r of rows(t)) await ins(kind, { ...strip(r), ...pid(r) });
  }
  for (const r of rows("bookings")) await ins("booking", { ...strip(r), ...pid(r), ...eid(r) });
  for (const r of rows("checklists")) set("checklists", r.id, (await ins("checklist", { ...strip(r), ...pid(r) })).id);
  for (const r of rows("check_logs")) await ins("check_log", { ...strip(r), checklist_id: to("checklists", r.checklist_id) });
  for (const r of rows("questions")) set("questions", r.id, (await ins("question", { ...strip(r), ...pid(r) })).id);
  for (const r of rows("todos")) await ins("todo", { ...strip(r), ...eid(r) });
  if (rows("todo_notes").length && !all("todo_notes").length) await ins("todo_notes", strip(rows("todo_notes")[0]));
  const REST = { reading: "commitments", dataset: "datasets", note: "notes" };

  // Locked records join the chain in the order they were originally made.
  const chained = [
    ...rows("commitments").map((r) => ["commitment", r.locked_at, r]),
    ...rows("challenges").map((r) => ["challenge", r.created_at, r]),
    ...rows("responses").map((r) => ["response", r.created_at, r]),
    ...rows("resolutions").map((r) => ["resolution", r.created_at, r]),
    ...rows("claim_events").map((r) => ["claim_event", r.created_at, r]),
  ].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  // A claim is made just before its first event, so it can point at readings already in the chain.
  const claimFor = async (old) => {
    if (to("claims", old) != null) return to("claims", old);
    const c = rows("claims").find((x) => x.id === old);
    if (!c) return null;
    const rests_on = (c.rests_on || []).map((x) => ({ ...x, id: String(REST[x.k] ? to(REST[x.k], Number(x.id)) ?? x.id : x.id) }));
    const n = await ins("claim", { ...strip(c), ...pid(c), ...eid(c), question_id: to("questions", c.question_id), rests_on });
    set("claims", c.id, n.id);
    return n.id;
  };
  for (const [kind, , r] of chained) {
    let f;
    if (kind === "commitment") f = { ...strip(r), experiment_id: to("experiments", r.experiment_id) };
    if (kind === "challenge") f = { ...strip(r, "blind_json", "divergence_json"), commitment_id: to("commitments", r.commitment_id), blind: parse(r.blind_json, {}), divergence: parse(r.divergence_json, null) };
    if (kind === "response") f = { ...strip(r), challenge_id: to("challenges", r.challenge_id) };
    if (kind === "resolution") f = { ...strip(r), commitment_id: to("commitments", r.commitment_id) };
    if (kind === "claim_event") f = { ...strip(r), claim_id: await claimFor(r.claim_id), ...(r.answers != null ? { answers: to("claim_events", r.answers) } : {}) };
    const n = await insChained(kind, { ...f, imported: true });
    set(kind + "s", r.id, n.id);
  }
  for (const c of rows("claims")) await claimFor(c.id);
  return { experiments: rows("experiments").length, folders: rows("folders").length, papers_without_files: rows("uploaded_papers").length + rows("datasets").length };
}

// Moves every date in an export by whole days, keeping the time of day.
const DATED = /^\d{4}-\d{2}-\d{2}/;
function shiftDates(dump, days) {
  if (!days) return dump;
  const move = (v) => {
    const d = new Date(Date.parse(v.slice(0, 10) + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
    return d + v.slice(10);
  };
  const out = {};
  for (const [t, v] of Object.entries(dump)) {
    out[t] = !Array.isArray(v) ? v : v.map((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, typeof x === "string" && DATED.test(x) && !k.endsWith("_json") ? move(x) : x])));
  }
  return out;
}

// Test hook: a second opinion stored as if the model had answered.
export async function __insertChallengeForTest(experimentId, blind) {
  await init();
  const c = await insChained("challenge", { experiment_id: Number(experimentId), commitment_id: null, model: "test", blind, divergence: null, created_at: now() });
  return c.id;
}

export async function loadExample() {
  const dump = await (await fetch("lib/example.json")).json();
  return importOldNotebook(dump, { example: true });
}
