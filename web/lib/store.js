import { CHAINED } from "./chain.js";
import { ON_SERVER, records } from "./platform.js";

// Every table from the old SQLite schema becomes one collection; `_t` names it on each record.
export const KINDS = [
  "project", "folder", "experiment", "note", "step_note", "recording", "uploaded_paper",
  "reagent", "reagent_component", "reagent_use", "dataset", "ink_note", "highlight",
  "commitment", "challenge", "response", "resolution", "glossary", "connector",
  "connector_call", "paper_digest", "paper_note", "experiment_paper", "todo", "todo_notes", "setting",
  "storage", "box", "vial", "cell_line", "line_event", "figure",
  "training", "booking", "rota", "checklist", "check_log", "approval", "contact", "user_template", "weigh", "deck", "plan", "advice", "purpose", "event",
  "claim", "claim_event", "question",
];

const docId = (rec) => String(rec.id);

export async function openStore(onChange) {
  return ON_SERVER ? serverStore(onChange) : localStore(onChange);
}

function guard(op, rec) {
  if (op !== "put" && CHAINED.includes(rec._t)) throw new Error("Locked records cannot be changed or deleted.");
}

// Records kept by the Benchcraft server (benchcraft/web.py). The page holds a copy and
// writes through; the server refuses to change or remove a locked record.
async function serverStore(onChange) {
  let recs = [];
  const emit = (meta = {}) => onChange(recs, { mode: "server", ready: true, ...meta });
  try { recs = await records.all(); emit(); } catch (e) { setTimeout(() => emit({ error: e.message }), 0); }
  const same = (a, b) => a._t === b._t && docId(a) === docId(b);
  const write = async (req, fn) => {
    const before = recs;
    recs = fn(recs); emit();
    try { await req; } catch (e) { recs = before; emit({ error: e.message }); throw e; }
  };
  return {
    mode: "server",
    all: () => recs,
    async put(rec) {
      if (CHAINED.includes(rec._t) && recs.some((r) => same(r, rec))) throw new Error("Locked records cannot be changed.");
      await write(records.put(rec), (rs) => [...rs.filter((r) => !same(r, rec)), rec]);
    },
    async patch(rec) { guard("patch", rec); await write(records.put(rec), (rs) => rs.map((r) => (same(r, rec) ? rec : r))); },
    async remove(rec) { guard("remove", rec); await write(records.remove(rec), (rs) => rs.filter((r) => !same(r, rec))); },
    stop() {},
  };
}

// Used without a server (the tests); data stays in this browser only.
function localStore(onChange) {
  const KEY = "benchcraft-local-v3";
  let recs = [];
  try { recs = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { recs = []; }
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(recs)); } catch { /* storage blocked */ }
    onChange(recs, { mode: "local", ready: true });
  };
  setTimeout(() => onChange(recs, { mode: "local", ready: true }), 0);
  const same = (a, b) => a._t === b._t && docId(a) === docId(b);
  return {
    mode: "local",
    all: () => recs,
    async put(rec) {
      if (CHAINED.includes(rec._t) && recs.some((r) => same(r, rec))) throw new Error("Locked records cannot be changed.");
      recs = [...recs.filter((r) => !same(r, rec)), rec]; save();
    },
    async patch(rec) { guard("patch", rec); recs = recs.map((r) => (same(r, rec) ? rec : r)); save(); },
    async remove(rec) { guard("remove", rec); recs = recs.filter((r) => !same(r, rec)); save(); },
    stop() {},
  };
}
