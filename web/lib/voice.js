// Voice requests: what was said, turned by the chosen AI into actions the page can run.
// Pure functions only, so they can be tested without a model or a page.

export const KINDS = ["memo", "new_entry", "note", "open_entry", "entry_question", "entry_folder", "new_folder",
  "todo", "todo_status", "todo_edit", "todo_trash", "email", "command", "answer"];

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
- {"type": "email", "to": "address or the name as said", "subject": "...", "body": "..."}: draft an email. It is only sent when the user presses Send. Write the body in the speaker's voice, short and plain, with no sign-off name.
- {"type": "command", "id": "<one id from COMMANDS>"}: open a page or tool, or run one of the app's commands.
- {"type": "answer", "text": "..."}: answer a question from the context given here, in one or two sentences.
Never invent entry, folder, to-do or command ids. Do everything that was asked, in as many actions as it takes. Resolve dates like "Friday" against TODAY. If nothing fits, answer briefly what you can do instead.`;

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
    if (a.type === "email") {
      const body = clip(a.body, 20000);
      if (body) actions.push({ type: "email", to: clip(a.to, 300), subject: clip(a.subject, 300), body });
    }
    if (a.type === "command" && cmds.has(a.id)) actions.push({ type: "command", id: a.id });
    if (a.type === "answer") { const text = clip(a.text, 2000); if (text) actions.push({ type: "answer", text }); }
  }
  return actions;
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
