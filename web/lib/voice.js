// Voice requests: what was said, turned by the chosen AI into actions the page can run.
// Pure functions only, so they can be tested without a model or a page.

export const KINDS = ["memo", "new_entry", "note", "open_entry", "entry_question", "entry_folder", "new_folder",
  "todo", "todo_status", "todo_edit", "todo_trash", "save", "email", "command", "answer"];

const SYSTEM = `You turn one spoken request in a lab notebook app into actions. The words were
transcribed from speech, so allow for mis-hearings. Reply with JSON only:
{"actions": [ ... ]}, in the order they should run. Each action is one of:
- {"type": "memo"}: the speaker is dictating an observation or note to keep as it is, not asking for anything. Use this alone, never with other actions.
- {"type": "new_entry", "title": "..."}: start a new notebook entry (an experiment).
- {"type": "note", "entry": "<an entry id from the list, or \\"new\\" for the entry made earlier in this reply>", "text": "..."}: add a line to an entry's bench notes.
- {"type": "open_entry", "entry": "<an entry id>"}: open an entry.
- {"type": "entry_question", "entry": "<an entry id, or \"new\">", "text": "..."}: set the question an entry asks.
- {"type": "new_folder", "name": "..."}: make a folder in the research log.
- {"type": "entry_folder", "entry": "<an entry id, or \"new\">", "folder": "<a folder id from FOLDERS, \"new\" for the folder made earlier in this reply, or \"none\">"}: move an entry into a folder, or out of one.
- {"type": "todo", "title": "...", "due": "YYYY-MM-DD or empty"}: add a to-do.
- {"type": "todo_status", "id": "<a to-do id from TO-DOS>", "status": "done" or "progress" or "general"}: move a to-do to Completed, In progress, or back to not started. Use one action per to-do.
- {"type": "todo_edit", "id": "<a to-do id>", "title": "new title, or omit", "due": "YYYY-MM-DD, \"none\" to clear, or omit"}: rename a to-do or change its due date.
- {"type": "todo_trash", "id": "<a to-do id>"}: delete a to-do (it goes to the trash).
- {"type": "save", "section": "<a section from SECTIONS>", "id": "<the record's id from RECORDS, to change it; omit to add a new one>", "parent": "<for sections that live inside another record: its id from RECORDS>", "fields": {"<field>": "value", ...}}: add or change a record in Bench, Freezer, Cell lines or Lab. Use only the fields listed for that section, and only the ones that were said. One action per record.
- {"type": "email", "to": "address or the name as said", "subject": "...", "body": "..."}: draft an email. It is only sent when the user presses Send. Write the body in the speaker's voice, short and plain, with no sign-off name.
- {"type": "command", "id": "<one id from COMMANDS>"}: open a page or tool, or run one of the app's commands.
- {"type": "answer", "text": "..."}: answer a question from the context given here, in one or two sentences.
Never invent entry, folder, to-do, record or command ids. Do everything that was asked, in as many actions as it takes. Resolve dates like "Friday" against TODAY. If nothing fits, answer briefly what you can do instead.`;

export const TODO_STATUS = ["general", "progress", "done"];
export const STATUS_NAME = { general: "not started", progress: "in progress", done: "done" };

const clip = (s, n) => String(s ?? "").trim().slice(0, n);

export function planInput(said, ctx) {
  const entries = (ctx.entries || []).slice(0, 60).map((e) => `${e.id}: ${clip(e.title, 120)}`).join("\n") || "(none)";
  const commands = (ctx.commands || []).map((c) => `${c.id}: ${clip(c.title, 80)}`).join("\n");
  const folders = (ctx.folders || []).map((f) => `${f.id}: ${clip(f.name, 80)}`).join("\n") || "(none)";
  const todos = (ctx.todos || []).slice(0, 40).map((t) => `${t.id}: ${clip(t.title, 120)} [${STATUS_NAME[t.status] || "not started"}]${t.due ? ` (due ${t.due})` : ""}`).join("\n") || "(none)";
  const events = (ctx.events || []).slice(0, 30).map((e) => `- ${clip(e.title, 120)} ${e.allDay ? "all day" : `${e.start || ""}`}`).join("\n") || "(none)";
  return `${SYSTEM}

TODAY: ${ctx.today}
OPEN ENTRY: ${ctx.open ? `${ctx.open.id}: ${clip(ctx.open.title, 120)}` : "(none)"}
ENTRIES:
${entries}
FOLDERS:
${folders}
COMMANDS:
${commands}
TO-DOS:
${todos}
SECTIONS:
${Object.entries(SECTIONS).map(([k, d]) => sectionLine(k, d)).join("\n")}
RECORDS:
${recordLines(ctx.records)}
TODAY'S CALENDAR:
${events}

SPOKEN REQUEST:
${clip(said, 4000)}`;
}

// Keeps only actions the page can run, with their fields cleaned. Unknown ids are dropped, so a
// model's guess never reaches the notebook.
export function checkPlan(out, ctx) {
  const ids = new Set((ctx.entries || []).map((e) => String(e.id)));
  const todoIds = new Set((ctx.todos || []).map((t) => String(t.id)));
  const cmds = new Set((ctx.commands || []).map((c) => c.id));
  const folderIds = new Set((ctx.folders || []).map((f) => String(f.id)));
  let madeFolder = false;
  const entryOk = (e) => (e === "new" && made) || ids.has(e);
  const dueOf = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? d : "";
  const list = Array.isArray(out?.actions) ? out.actions : [];
  const actions = [];
  let made = false;
  for (const a of list.slice(0, 30)) {
    if (!a || !KINDS.includes(a.type)) continue;
    if (a.type === "memo") return [{ type: "memo" }];
    if (a.type === "new_entry") { const title = clip(a.title, 200); if (title) { actions.push({ type: "new_entry", title }); made = true; } }
    if (a.type === "note") {
      const entry = String(a.entry ?? "");
      const text = clip(a.text, 4000);
      if (text && ((entry === "new" && made) || ids.has(entry))) actions.push({ type: "note", entry, text });
    }
    if (a.type === "todo") {
      const title = clip(a.title, 300);
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(a.due || "")) ? a.due : "";
      if (title) actions.push({ type: "todo", title, due });
    }
    if (a.type === "open_entry" && entryOk(String(a.entry ?? ""))) actions.push({ type: "open_entry", entry: String(a.entry) });
    if (a.type === "entry_question") {
      const entry = String(a.entry ?? ""), text = clip(a.text, 1000);
      if (text && entryOk(entry)) actions.push({ type: "entry_question", entry, text });
    }
    if (a.type === "new_folder") { const name = clip(a.name, 120); if (name) { actions.push({ type: "new_folder", name }); madeFolder = true; } }
    if (a.type === "entry_folder") {
      const entry = String(a.entry ?? ""), folder = String(a.folder ?? "");
      if (entryOk(entry) && (folder === "none" || (folder === "new" && madeFolder) || folderIds.has(folder))) actions.push({ type: "entry_folder", entry, folder });
    }
    if (a.type === "todo_edit" && todoIds.has(String(a.id))) {
      const out = { type: "todo_edit", id: String(a.id) };
      const title = clip(a.title, 300);
      if (title) out.title = title;
      if (a.due === "none") out.due = "";
      else if (dueOf(a.due)) out.due = a.due;
      if ("title" in out || "due" in out) actions.push(out);
    }
    if (a.type === "todo_trash" && todoIds.has(String(a.id))) actions.push({ type: "todo_trash", id: String(a.id) });
    if (a.type === "todo_status" && todoIds.has(String(a.id)) && TODO_STATUS.includes(a.status)) actions.push({ type: "todo_status", id: String(a.id), status: a.status });
    if (a.type === "save") { const c = checkSave(a, ctx); if (c) actions.push(c); }
    if (a.type === "email") {
      const body = clip(a.body, 20000);
      if (body) actions.push({ type: "email", to: clip(a.to, 300), subject: clip(a.subject, 300), body });
    }
    if (a.type === "command" && cmds.has(a.id)) actions.push({ type: "command", id: a.id });
    if (a.type === "answer") { const text = clip(a.text, 2000); if (text) actions.push({ type: "answer", text }); }
  }
  return actions;
}

// ---------- sections: the records voice can add and change, outside the notebook ----------
// Each field is [label, kind]; kind is "text", "num", "date", "datetime", "lines", "pos" (a box
// position like A1) or a list of allowed values. `parent` names the section a record lives in;
// `edit` false means a record is only ever added, like a use or a thaw.
const LINE_EVENTS = ["passaged", "thawed", "frozen", "split", "tested", "discarded", "note"];
export const SECTIONS = {
  reagent: { group: "Bench", what: "reagent", icon: "flask-conical", title: "name", need: "name", fields: {
    name: ["Name", "text"], supplier: ["Supplier", "text"], catalogue: ["Catalogue", "text"], lot: ["Lot", "text"],
    concentration: ["Concentration", "text"], amount_total: ["Total", "num"], amount_left: ["Left", "num"], unit: ["Unit", "text"],
    low_at: ["Warn at", "num"], location: ["Location", "text"], opened_at: ["Opened", "date"], expires_at: ["Expires", "date"], notes: ["Notes", "text"] } },
  reagent_use: { group: "Bench", what: "use", icon: "pipette", parent: "reagent", edit: false, fields: { amount: ["Amount", "num"], note: ["Note", "text"] } },
  storage: { group: "Freezer", what: "freezer", icon: "snowflake", title: "name", need: "name", fields: {
    name: ["Name", "text"], type: ["Kind", ["-80", "-20", "4", "LN2", "room"]], location: ["Location", "text"] } },
  box: { group: "Freezer", what: "box", icon: "box", title: "label", parent: "storage", need: "label", fields: {
    label: ["Label", "text"], position: ["Shelf or rack", "text"], rows: ["Rows", "num"], cols: ["Columns", "num"] } },
  vial: { group: "Freezer", what: "vial", icon: "test-tube", title: "contents", parent: "box", need: "position", fields: {
    position: ["Position", "pos"], contents: ["Contents", "text"], line: ["Cell line", "ref:line"], passage: ["Passage", "text"],
    frozen_on: ["Frozen on", "date"], frozen_by: ["Frozen by", "text"], notes: ["Notes", "text"] } },
  vial_thaw: { group: "Freezer", what: "thaw", icon: "thermometer-sun", parent: "vial", edit: false, fields: { note: ["Note", "text"] } },
  line: { group: "Cell lines", what: "cell line", icon: "dna", title: "name", need: "name", fields: {
    name: ["Name", "text"], species: ["Species", "text"], source: ["Source", "text"], myco_tested: ["Mycoplasma tested", "date"], notes: ["Notes", "text"] } },
  line_event: { group: "Cell lines", what: "event", icon: "activity", parent: "line", edit: false, need: "type", fields: {
    type: ["What happened", LINE_EVENTS], passage: ["Passage", "text"], date: ["Date", "date"], note: ["Note", "text"] } },
  training: { group: "Lab", what: "training", icon: "graduation-cap", title: "name", need: "name", plural: "trainings", fields: {
    name: ["What", "text"], type: ["Kind", ["induction", "training", "sign-off", "access"]], room: ["Room or instrument", "text"],
    status: ["Status", ["to do", "booked", "done"]], signed_by: ["Signed off by", "text"], date: ["Done on", "date"], expires: ["Renew by", "date"], notes: ["Notes", "text"] } },
  booking: { group: "Lab", what: "booking", icon: "calendar-clock", title: "resource", need: "resource", plural: "bookings", fields: {
    resource: ["What", "text"], start: ["From", "datetime"], end: ["To", "datetime"], buffer_min: ["Then hold for (min)", "num"], purpose: ["For", "text"] } },
  rota: { group: "Lab", what: "duty", icon: "repeat", title: "task", need: "task", plural: "rotas", fields: {
    task: ["Duty", "text"], who: ["Who", "text"], due: ["When", "date"], repeat: ["Repeats", ["", "weekly", "fortnightly", "monthly"]] } },
  approval: { group: "Lab", what: "approval", icon: "stamp", title: "what", need: "what", plural: "approvals", fields: {
    what: ["What", "text"], approver: ["Who approves", "text"], requested_on: ["Asked on", "date"], status: ["Status", ["pending", "approved", "declined"]], notes: ["Notes", "text"] } },
  contact: { group: "Lab", what: "contact", icon: "contact", title: "role", need: "role", plural: "contacts", fields: {
    role: ["Role", "text"], name: ["Name", "text"], email: ["Email", "text"] } },
  checklist: { group: "Lab", what: "checklist", icon: "list-checks", title: "name", need: "name", plural: "checklists", fields: {
    name: ["Checklist", "text"], when: ["When", "text"], items: ["Items", "lines"] } },
};

const sectionLine = (k, d) => `${k} (${d.group}, ${d.what}${d.parent ? `, inside a ${SECTIONS[d.parent].what}: give "parent"` : ""}${d.edit === false ? ", add only" : ""}): ${
  Object.entries(d.fields).map(([f, [, kind]]) => `${f}${Array.isArray(kind) ? ` (${kind.filter(Boolean).join("|")})` : kind === "pos" ? " (like A1)" : kind === "date" ? " (YYYY-MM-DD)" : kind === "datetime" ? " (YYYY-MM-DDTHH:MM)" : kind === "num" ? " (number)" : kind === "lines" ? " (a list)" : kind.startsWith("ref:") ? ` (a ${SECTIONS[kind.slice(4)].what} id)` : ""}`).join(", ")}`;

// What is already here, one line per record, so the model can refer to it by id.
function recordLines(records) {
  const out = [];
  for (const [k, list] of Object.entries(records || {})) {
    for (const r of (list || []).slice(0, 60)) out.push(`${k} ${r.id}: ${clip(r.label, 140)}`);
  }
  return out.join("\n") || "(none)";
}

const DATE = /^\d{4}-\d{2}-\d{2}$/, DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const POS = /^([A-La-l])\s*(1[0-2]|[1-9])$/;
export const parsePos = (p) => { const m = POS.exec(String(p || "").trim()); return m ? { row: m[1].toUpperCase().charCodeAt(0) - 65, col: +m[2] - 1 } : null; };
export const posName = (row, col) => `${String.fromCharCode(65 + row)}${col + 1}`;

// One field's value, cleaned, or undefined when it can't be used.
function fieldValue(kind, v, records) {
  if (v === null || v === undefined) return undefined;
  if (Array.isArray(kind)) return kind.includes(String(v)) ? String(v) : undefined;
  if (kind === "num") { const n = Number(v); return v !== "" && Number.isFinite(n) && n >= 0 ? n : undefined; }
  if (kind === "date") return DATE.test(String(v)) ? String(v) : undefined;
  if (kind === "datetime") return DATETIME.test(String(v)) ? String(v) : undefined;
  if (kind === "pos") return parsePos(v) ? String(v).trim().toUpperCase().replace(/\s+/g, "") : undefined;
  if (kind === "lines") { const l = (Array.isArray(v) ? v : String(v).split("\n")).map((x) => clip(x, 200)).filter(Boolean).slice(0, 40); return l.length ? l : undefined; }
  if (kind.startsWith("ref:")) return (records[kind.slice(4)] || []).some((r) => String(r.id) === String(v)) ? String(v) : undefined;
  const t = clip(v, 2000); return t || undefined;
}

export function checkSave(a, ctx) {
  const d = SECTIONS[a?.section];
  if (!d) return null;
  const records = ctx.records || {};
  const has = (sec, id) => (records[sec] || []).find((r) => String(r.id) === String(id));
  const id = a.id === undefined || a.id === null || a.id === "" ? null : String(a.id);
  const old = id ? has(a.section, id) : null;
  if (id && (!old || d.edit === false)) return null;
  const fields = {};
  for (const [f, v] of Object.entries(a.fields && typeof a.fields === "object" ? a.fields : {})) {
    const spec = d.fields[f];
    if (!spec) continue;
    const val = fieldValue(spec[1], v, records);
    if (val !== undefined) fields[f] = val;
  }
  const out = { type: "save", section: a.section, fields };
  if (old) out.id = id;
  else {
    if (d.need && fields[d.need] === undefined) return null;
    if (d.parent) {
      const parent = has(d.parent, a.parent);
      if (!parent) return null;
      out.parent = String(a.parent);
      if (a.section === "vial") {
        const p = parsePos(fields.position);
        if (!p || p.row >= (parent.rows || 0) || p.col >= (parent.cols || 0) || (parent.taken || []).includes(fields.position)) return null;
      }
    }
  }
  if (old && a.section === "vial") delete fields.line; // a vial's line is set when it goes in
  if (old && a.section === "vial" && fields.position) {
    const box = has("box", old.box_id), p = parsePos(fields.position);
    if (!box || p.row >= box.rows || p.col >= box.cols || (box.taken || []).includes(fields.position)) delete fields.position;
  }
  if (!Object.keys(fields).length && d.edit !== false) return null;
  return out;
}

// What a checked save looks like in the confirm dialog: a heading and field rows.
export function describeSave(a, ctx) {
  const d = SECTIONS[a.section], records = ctx.records || {};
  const find = (sec, id) => (records[sec] || []).find((r) => String(r.id) === String(id));
  const old = a.id ? find(a.section, a.id) : null;
  const parent = a.parent ? find(d.parent, a.parent) : null;
  const nameOf = (r) => clip(r.name || r.label, 60);
  const head = old ? `${d.group} · ${nameOf(old)}` : `${d.group} · new ${d.what}${parent ? ` in ${nameOf(parent)}` : ""}`;
  const unit = a.section === "reagent" ? a.fields.unit || old?.raw?.unit || "" : "";
  const rows = Object.entries(a.fields).filter(([f]) => !(unit && f === "unit")).map(([f, v]) => {
    const [label, kind] = d.fields[f];
    if (unit && ["amount_total", "amount_left", "low_at"].includes(f)) return [label, `${v} ${unit}`];
    const ref = String(kind).startsWith("ref:") ? find(kind.slice(4), v) : null;
    const shown = Array.isArray(v) ? v.join(", ") : ref ? ref.name || ref.label : kind === "datetime" ? String(v).replace("T", " ") : String(v);
    return [label, shown];
  });
  return { icon: d.icon, head, rows };
}

// A spoken reply to "Save these?": yes, no, a correction, or nothing worth acting on (silence
// often comes back from the transcriber as "Thank you." or "you").
const YES = /^(yes|yeah|yep|yup|sure|ok|okay|save|save it|save them|save that|confirm|confirmed|do it|go ahead|correct|that's right|that is right|looks good|sounds good|perfect)( please| thanks| thank you)?$/;
const NO = /^(no|nope|cancel|cancel it|cancel that|stop|don't|do not|discard|discard it|never mind|nevermind|forget it|no thanks|no thank you)$/;
const NOISE = /^(you|thank you|thanks|thanks for watching|bye|uh|um|hmm|mm)?$/;
export function replyKind(text) {
  const t = String(text || "").toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();
  if (NOISE.test(t)) return "none";
  if (YES.test(t)) return "yes";
  if (NO.test(t)) return "no";
  return t.split(" ").length >= 2 ? "fix" : "none";
}

export const looksLikeAddress = (to) => String(to || "").split(/[,;]/).map((s) => s.trim()).filter(Boolean)
  .every((a) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) && !!String(to || "").trim();

// ---------- vocabulary: words the transcriber should expect ----------
// The chosen AI reads the notebook's names and picks what a speech recogniser is likely to mishear.

export function vocabularyInput(material) {
  return `From this lab notebook, list the words and short phrases its owner is likely to say aloud that a
speech recogniser could mishear: gene and protein names, antibodies, cell lines, reagents, kits,
instruments, techniques, abbreviations, people and places. Spell each exactly as it should be written
(for example "p53", "anti-p53", "HEK293T", "DMEM"). Skip everyday words. At most 80, most likely first.
Reply with JSON only: {"terms": ["...", "..."]}

NOTEBOOK:
${String(material || "").slice(0, 30000)}`;
}

export function checkTerms(out) {
  const seen = new Set(), terms = [];
  for (const t of Array.isArray(out?.terms) ? out.terms : []) {
    const s = String(t ?? "").replace(/\s+/g, " ").trim();
    if (!s || s.length > 60 || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase()); terms.push(s);
    if (terms.length >= 80) break;
  }
  return terms;
}

// One line for the transcriber, the AI's picks first, kept short (Whisper reads ~224 tokens).
export function vocabularyLine(picked, plain, max = 800) {
  const seen = new Set(), out = [];
  let len = 0;
  for (const t of [...(picked || []), ...(plain || [])]) {
    const s = String(t ?? "").replace(/\s+/g, " ").trim();
    if (!s || s.length > 60 || seen.has(s.toLowerCase())) continue;
    if (len + s.length + 2 > max) break;
    seen.add(s.toLowerCase()); out.push(s); len += s.length + 2;
  }
  return out.join(", ");
}

// A short fingerprint of the material, so the AI is asked again only when the notebook changed.
export function signature(text) {
  let h = 0;
  for (const c of String(text || "")) h = (h * 31 + c.charCodeAt(0)) | 0;
  return String(h);
}
